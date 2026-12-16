import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import type { InventoryMovementType, InventoryReferenceType } from '@ecomaster/shared'
import { inventoryMovements, inventoryStock, productComponents, products, warehouses } from '../db/schema'
import type { AppEnv } from '../env'
import { AppError, badRequest, conflict } from './errors'
import { newId } from './ids'

type Db = AppEnv['Variables']['db']

export type InventoryProduct = {
  id: string
  sku: string
  name: string
  type: 'article' | 'service' | 'promotion'
  trackInventory: boolean
}

export type InventoryConsumption = {
  productId: string
  sku: string
  name: string
  quantity: number
}

export type StockBalance = {
  quantity: number
  minQuantity: number
}

export type MovementDraft = {
  warehouseId: string
  productId: string
  type: InventoryMovementType
  /** Firmado: positivo entra, negativo sale. */
  quantity: number
  balanceAfter: number
  referenceType: InventoryReferenceType
  referenceId?: string | null
  partnerId?: string | null
  partnerName?: string | null
  note?: string | null
  createdBy?: string | null
  createdByName: string
}

export type WarehouseRow = typeof warehouses.$inferSelect

export async function findWarehouse(db: Db, id: string) {
  const [row] = await db.select().from(warehouses).where(eq(warehouses.id, id)).limit(1)
  return row ?? null
}

export async function resolveWarehouse(db: Db, preferredId?: string | null) {
  if (preferredId) {
    const warehouse = await findWarehouse(db, preferredId)
    if (!warehouse) throw badRequest('El almacén seleccionado no existe.')
    if (warehouse.status !== 'active') {
      throw badRequest('El almacén seleccionado está inactivo.')
    }
    return warehouse
  }

  const [fallback] = await db
    .select()
    .from(warehouses)
    .where(eq(warehouses.status, 'active'))
    .orderBy(desc(warehouses.isDefault), asc(warehouses.name))
    .limit(1)

  if (!fallback) {
    throw conflict('No hay un almacén activo. Crea un almacén antes de vender o mover inventario.')
  }

  return fallback
}

/**
 * Expande las líneas vendidas a los productos que realmente descuentan stock.
 * Las promociones no descuentan su propio SKU: descuentan sus componentes.
 */
export async function buildSaleConsumption(
  db: Db,
  productRows: InventoryProduct[],
  quantities: Map<string, number>,
): Promise<InventoryConsumption[]> {
  const productById = new Map(productRows.map((product) => [product.id, product]))
  const promotionIds = productRows
    .filter((product) => product.type === 'promotion')
    .map((product) => product.id)

  const componentsByPromotion = new Map<
    string,
    Array<{
      componentProductId: string
      componentSku: string
      componentName: string
      componentType: 'article' | 'service' | 'promotion'
      componentTrackInventory: boolean
      quantity: number
    }>
  >()

  if (promotionIds.length > 0) {
    const rows = await db
      .select({
        productId: productComponents.productId,
        componentProductId: productComponents.componentProductId,
        componentSku: products.sku,
        componentName: products.name,
        componentType: products.type,
        componentTrackInventory: products.trackInventory,
        quantity: productComponents.quantity,
      })
      .from(productComponents)
      .innerJoin(products, eq(products.id, productComponents.componentProductId))
      .where(inArray(productComponents.productId, promotionIds))

    for (const row of rows) {
      const list = componentsByPromotion.get(row.productId) ?? []
      list.push(row)
      componentsByPromotion.set(row.productId, list)
    }
  }

  const consumption = new Map<string, InventoryConsumption>()

  const add = (productId: string, sku: string, name: string, quantity: number) => {
    const current = consumption.get(productId)
    if (current) current.quantity += quantity
    else consumption.set(productId, { productId, sku, name, quantity })
  }

  for (const [productId, quantity] of quantities) {
    const product = productById.get(productId)
    if (!product) continue

    if (product.type === 'promotion') {
      const components = componentsByPromotion.get(productId) ?? []
      for (const component of components) {
        if (component.componentType !== 'article' || !component.componentTrackInventory) continue
        add(
          component.componentProductId,
          component.componentSku,
          component.componentName,
          quantity * component.quantity,
        )
      }
      continue
    }

    if (product.type === 'article' && product.trackInventory) {
      add(product.id, product.sku, product.name, quantity)
    }
  }

  return [...consumption.values()].filter((item) => item.quantity > 0)
}

export async function readStock(
  db: Db,
  warehouseId: string,
  productIds: string[],
): Promise<Map<string, StockBalance>> {
  const result = new Map<string, StockBalance>()
  if (productIds.length === 0) return result

  const rows = await db
    .select({
      productId: inventoryStock.productId,
      quantity: inventoryStock.quantity,
      minQuantity: inventoryStock.minQuantity,
    })
    .from(inventoryStock)
    .where(
      and(
        eq(inventoryStock.warehouseId, warehouseId),
        inArray(inventoryStock.productId, productIds),
      ),
    )

  for (const row of rows) {
    result.set(row.productId, {
      quantity: Number(row.quantity),
      minQuantity: Number(row.minQuantity),
    })
  }

  return result
}

export function assertSufficientStock(
  required: InventoryConsumption[],
  stock: Map<string, StockBalance>,
) {
  const missing = required
    .map((item) => {
      const available = stock.get(item.productId)?.quantity ?? 0
      return {
        productId: item.productId,
        sku: item.sku,
        name: item.name,
        required: item.quantity,
        available,
        missing: item.quantity - available,
      }
    })
    .filter((item) => item.missing > 0)

  if (missing.length === 0) return

  const first = missing[0]!
  throw new AppError(
    409,
    'INSUFFICIENT_STOCK',
    missing.length === 1
      ? `No hay stock suficiente de ${first.name}: necesitas ${first.required} y hay ${first.available}.`
      : `No hay stock suficiente de ${missing.length} productos. Revisa las cantidades.`,
    { items: missing },
  )
}

/**
 * Construye las sentencias que actualizan el saldo y registran el kardex.
 * Los movimientos ya deben venir validados contra el stock disponible.
 */
export function buildStockStatements(db: Db, movements: MovementDraft[]) {
  if (movements.length === 0) return [] as unknown[]

  const deltas = new Map<
    string,
    { warehouseId: string; productId: string; quantity: number }
  >()

  for (const movement of movements) {
    const key = `${movement.warehouseId}:${movement.productId}`
    const current = deltas.get(key)
    if (current) current.quantity += movement.quantity
    else {
      deltas.set(key, {
        warehouseId: movement.warehouseId,
        productId: movement.productId,
        quantity: movement.quantity,
      })
    }
  }

  const statements: unknown[] = []

  // El UPSERT cubre entradas y salidas. Los almacenes con
  // `allowNegativeStock` pueden crear un saldo negativo cuando aún no hay
  // inventario cargado; el resto se valida antes de llegar aquí.
  statements.push(
    db
      .insert(inventoryStock)
      .values(
        [...deltas.values()].map((delta) => ({
          id: newId(),
          warehouseId: delta.warehouseId,
          productId: delta.productId,
          quantity: delta.quantity,
          minQuantity: 0,
        })),
      )
      .onConflictDoUpdate({
        target: [inventoryStock.warehouseId, inventoryStock.productId],
        set: {
          quantity: sql`${inventoryStock.quantity} + excluded.quantity`,
          updatedAt: new Date(),
        },
      }),
  )

  statements.push(
    db.insert(inventoryMovements).values(
      movements.map((movement) => ({
        id: newId(),
        warehouseId: movement.warehouseId,
        productId: movement.productId,
        type: movement.type,
        quantity: movement.quantity,
        balanceAfter: movement.balanceAfter,
        referenceType: movement.referenceType,
        referenceId: movement.referenceId ?? null,
        partnerId: movement.partnerId ?? null,
        partnerName: movement.partnerName ?? null,
        note: movement.note ?? null,
        createdBy: movement.createdBy ?? null,
        createdByName: movement.createdByName,
      })),
    ),
  )

  return statements
}
