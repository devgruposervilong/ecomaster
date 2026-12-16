import { and, asc, count, desc, eq, gte, inArray, like, lt, or, sql, sum, type SQL } from 'drizzle-orm'
import { Hono, type Context } from 'hono'
import {
  createStockAdjustmentSchema,
  createStockEntrySchema,
  createStockExitSchema,
  createStockTransferSchema,
  createWarehouseSchema,
  isGlobalRole,
  listInventoryMovementsQuerySchema,
  listStockQuerySchema,
  listWarehousesQuerySchema,
  updateWarehouseSchema,
  type InventoryMovement,
  type InventoryStockRow,
  type StockStatus,
  type Warehouse,
} from '@ecomaster/shared'
import {
  inventoryMovements,
  inventoryStock,
  partners,
  products,
  sales,
  warehouses,
} from '../db/schema'
import type { AppEnv } from '../env'
import { writeAudit } from '../lib/audit'
import { badRequest, conflict, forbidden, notFound } from '../lib/errors'
import { newId } from '../lib/ids'
import {
  assertSufficientStock,
  buildStockStatements,
  findWarehouse,
  readStock,
  resolveWarehouse,
  type InventoryConsumption,
  type MovementDraft,
} from '../lib/inventory'
import { jsonBody, queryParams } from '../lib/validation'

export const inventoryRoutes = new Hono<AppEnv>()

type Db = AppEnv['Variables']['db']
type Session = NonNullable<AppEnv['Variables']['session']>

function nullable(value: string | undefined | null) {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

function isAdminSession(session: Session) {
  return session.user.role === 'admin'
}

function requireWarehouseAdmin(c: Context<AppEnv>) {
  const session = c.get('session')

  if (!session || !isAdminSession(session)) {
    throw forbidden('Solo un administrador puede administrar los almacenes.')
  }

  return session
}

function requireInventoryWriter(c: Context<AppEnv>) {
  const session = c.get('session')

  if (!session || !isGlobalRole(session.user.role)) {
    throw forbidden('Solo el equipo interno puede modificar el inventario.')
  }

  return session
}

function caracasStart(day: string) {
  return new Date(`${day}T00:00:00-04:00`)
}

function caracasNextDay(day: string) {
  return new Date(caracasStart(day).getTime() + 24 * 60 * 60 * 1000)
}

function stockStatus(quantity: number, minQuantity: number): StockStatus {
  if (quantity <= 0) return 'out'
  if (minQuantity > 0 && quantity <= minQuantity) return 'low'
  return 'ok'
}

function serializeWarehouse(row: {
  id: string
  name: string
  code: string | null
  description: string | null
  status: Warehouse['status']
  isDefault: boolean
  allowNegativeStock: boolean
  productCount: number | null
  unitCount: number | string | null
  createdAt: Date
  updatedAt: Date
}): Warehouse {
  return {
    ...row,
    productCount: Number(row.productCount ?? 0),
    unitCount: Number(row.unitCount ?? 0),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

async function loadMovableProducts(db: Db, productIds: string[]) {
  if (productIds.length === 0) return new Map<string, { id: string; sku: string; name: string }>()

  const rows = await db
    .select({
      id: products.id,
      sku: products.sku,
      name: products.name,
      type: products.type,
      trackInventory: products.trackInventory,
      status: products.status,
    })
    .from(products)
    .where(inArray(products.id, productIds))

  const byId = new Map(rows.map((row) => [row.id, row]))

  for (const productId of productIds) {
    const product = byId.get(productId)
    if (!product) throw badRequest('Uno de los productos seleccionados no existe.')
    if (product.type !== 'article' || !product.trackInventory) {
      throw badRequest(`El producto ${product.name} no maneja inventario.`)
    }
  }

  return new Map(rows.map((row) => [row.id, { id: row.id, sku: row.sku, name: row.name }]))
}

function aggregateLines(items: Array<{ productId: string; quantity: number }>) {
  const result = new Map<string, number>()
  for (const item of items) {
    result.set(item.productId, (result.get(item.productId) ?? 0) + item.quantity)
  }
  return result
}

async function assertUniqueWarehouse(
  db: Db,
  input: { name?: string; code?: string | null; excludeId?: string },
) {
  if (input.name) {
    const [row] = await db
      .select({ id: warehouses.id })
      .from(warehouses)
      .where(sql`lower(${warehouses.name}) = ${input.name.toLowerCase()}`)
      .limit(1)

    if (row && row.id !== input.excludeId) {
      throw conflict(`Ya existe un almacén con el nombre ${input.name}.`)
    }
  }

  if (input.code) {
    const [row] = await db
      .select({ id: warehouses.id })
      .from(warehouses)
      .where(eq(warehouses.code, input.code))
      .limit(1)

    if (row && row.id !== input.excludeId) {
      throw conflict(`Ya existe un almacén con el código ${input.code}.`)
    }
  }
}

inventoryRoutes.get('/products/options', async (c) => {
  const search = c.req.query('search')?.trim()
  const conditions: SQL[] = [
    eq(products.trackInventory, true),
    eq(products.type, 'article'),
    eq(products.status, 'active'),
  ]

  if (search) {
    const term = `%${search}%`
    conditions.push(
      or(like(products.name, term), like(products.sku, term), like(products.barcode, term)) as SQL,
    )
  }

  const rows = await c
    .get('db')
    .select({
      id: products.id,
      sku: products.sku,
      name: products.name,
      barcode: products.barcode,
    })
    .from(products)
    .where(and(...conditions))
    .orderBy(asc(products.name))
    .limit(500)

  return c.json({ data: rows })
})

inventoryRoutes.get('/warehouses/options', async (c) => {
  const rows = await c
    .get('db')
    .select({
      id: warehouses.id,
      name: warehouses.name,
      code: warehouses.code,
      status: warehouses.status,
      isDefault: warehouses.isDefault,
      allowNegativeStock: warehouses.allowNegativeStock,
    })
    .from(warehouses)
    .where(eq(warehouses.status, 'active'))
    .orderBy(desc(warehouses.isDefault), asc(warehouses.name))

  return c.json({ data: rows })
})

inventoryRoutes.get('/warehouses', queryParams(listWarehousesQuerySchema), async (c) => {
  const { search, status, page, pageSize } = c.req.valid('query')
  const db = c.get('db')
  const conditions: SQL[] = []

  if (search) {
    const term = `%${search}%`
    conditions.push(or(like(warehouses.name, term), like(warehouses.code, term)) as SQL)
  }
  if (status) conditions.push(eq(warehouses.status, status))

  const where = conditions.length > 0 ? and(...conditions) : undefined
  const [totalRow] = await db.select({ total: count() }).from(warehouses).where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select({
      id: warehouses.id,
      name: warehouses.name,
      code: warehouses.code,
      description: warehouses.description,
      status: warehouses.status,
      isDefault: warehouses.isDefault,
      allowNegativeStock: warehouses.allowNegativeStock,
      productCount: count(inventoryStock.id),
      unitCount: sum(inventoryStock.quantity),
      createdAt: warehouses.createdAt,
      updatedAt: warehouses.updatedAt,
    })
    .from(warehouses)
    .leftJoin(inventoryStock, eq(inventoryStock.warehouseId, warehouses.id))
    .where(where)
    .groupBy(warehouses.id)
    .orderBy(desc(warehouses.isDefault), asc(warehouses.name))
    .limit(pageSize)
    .offset((page - 1) * pageSize)

  return c.json({
    data: rows.map(serializeWarehouse),
    meta: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  })
})

inventoryRoutes.post('/warehouses', jsonBody(createWarehouseSchema), async (c) => {
  const session = requireWarehouseAdmin(c)
  const body = c.req.valid('json')
  const db = c.get('db')
  const name = body.name.trim()
  const code = nullable(body.code)

  await assertUniqueWarehouse(db, { name, code })

  if (body.isDefault && body.status === 'inactive') {
    throw badRequest('El almacén predeterminado debe estar activo.')
  }

  const [existingDefault] = await db
    .select({ id: warehouses.id })
    .from(warehouses)
    .where(eq(warehouses.isDefault, true))
    .limit(1)

  const isDefault = body.isDefault || !existingDefault
  const id = newId()
  const statements: unknown[] = []

  if (isDefault) {
    statements.push(
      db
        .update(warehouses)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(warehouses.isDefault, true)),
    )
  }

  statements.push(
    db.insert(warehouses).values({
      id,
      name,
      code,
      description: nullable(body.description),
      status: body.status,
      isDefault,
      allowNegativeStock: body.allowNegativeStock,
    }),
  )

  await db.batch(statements as never)

  await writeAudit(c, {
    action: 'inventory.warehouse.create',
    entityType: 'warehouse',
    entityId: id,
    partnerId: null,
    description: `Creó el almacén ${name}.`,
    metadata: {
      code,
      isDefault,
      status: body.status,
      allowNegativeStock: body.allowNegativeStock,
    },
  })

  const [row] = await db.select().from(warehouses).where(eq(warehouses.id, id)).limit(1)
  if (!row) throw notFound('No encontramos el almacén creado.')

  return c.json({ data: serializeWarehouse({ ...row, productCount: 0, unitCount: 0 }) }, 201)
})

inventoryRoutes.patch('/warehouses/:id', jsonBody(updateWarehouseSchema), async (c) => {
  const session = requireWarehouseAdmin(c)
  const id = c.req.param('id')
  const body = c.req.valid('json')
  const db = c.get('db')
  const existing = await findWarehouse(db, id)

  if (!existing) throw notFound('No encontramos este almacén.')

  const nextName = body.name !== undefined ? body.name.trim() : existing.name
  const nextCode = body.code !== undefined ? nullable(body.code) : existing.code
  await assertUniqueWarehouse(db, { name: nextName, code: nextCode, excludeId: id })

  if (body.status === 'inactive' && existing.isDefault) {
    throw conflict('No puedes desactivar el almacén predeterminado. Elige otro predeterminado primero.')
  }

  const nextStatus = body.status ?? existing.status
  const nextIsDefault = body.isDefault ?? existing.isDefault
  if (nextIsDefault && nextStatus === 'inactive') {
    throw badRequest('El almacén predeterminado debe estar activo.')
  }

  if (body.status === 'inactive' && existing.status === 'active') {
    const [assigned] = await db
      .select({ total: count() })
      .from(partners)
      .where(and(eq(partners.defaultWarehouseId, id), eq(partners.status, 'active')))

    if (Number(assigned?.total ?? 0) > 0) {
      throw conflict(
        'El almacén es el predeterminado de uno o más clientes activos. Asígnales otro almacén antes de desactivarlo.',
      )
    }
  }

  if (body.isDefault === false && existing.isDefault) {
    const [other] = await db
      .select({ id: warehouses.id })
      .from(warehouses)
      .where(and(eq(warehouses.isDefault, true), sql`${warehouses.id} <> ${id}`))
      .limit(1)

    if (!other) throw conflict('Debe existir al menos un almacén predeterminado.')
  }

  const patch: Partial<typeof warehouses.$inferInsert> = { updatedAt: new Date() }
  if (body.name !== undefined) patch.name = nextName
  if (body.code !== undefined) patch.code = nextCode
  if (body.description !== undefined) patch.description = nullable(body.description)
  if (body.status !== undefined) patch.status = body.status
  if (body.isDefault !== undefined) patch.isDefault = body.isDefault
  if (body.allowNegativeStock !== undefined) {
    patch.allowNegativeStock = body.allowNegativeStock
  }

  const statements: unknown[] = []

  if (body.isDefault === true) {
    statements.push(
      db
        .update(warehouses)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(warehouses.isDefault, true)),
    )
  }

  statements.push(db.update(warehouses).set(patch).where(eq(warehouses.id, id)))

  await db.batch(statements as never)

  await writeAudit(c, {
    action: 'inventory.warehouse.update',
    entityType: 'warehouse',
    entityId: id,
    partnerId: null,
    description: `Actualizó el almacén ${nextName}.`,
    metadata: body,
  })

  return c.json({ data: { ok: true } })
})

inventoryRoutes.delete('/warehouses/:id', async (c) => {
  const session = requireWarehouseAdmin(c)
  const id = c.req.param('id')
  const db = c.get('db')
  const existing = await findWarehouse(db, id)

  if (!existing) throw notFound('No encontramos este almacén.')
  if (existing.isDefault) throw conflict('No puedes eliminar el almacén predeterminado.')

  const [stock] = await db
    .select({ total: count() })
    .from(inventoryStock)
    .where(eq(inventoryStock.warehouseId, id))
  const [movements] = await db
    .select({ total: count() })
    .from(inventoryMovements)
    .where(eq(inventoryMovements.warehouseId, id))
  const [linkedSales] = await db
    .select({ total: count() })
    .from(sales)
    .where(eq(sales.warehouseId, id))
  const [linkedPartners] = await db
    .select({ total: count() })
    .from(partners)
    .where(eq(partners.defaultWarehouseId, id))

  if (
    Number(stock?.total ?? 0) > 0 ||
    Number(movements?.total ?? 0) > 0 ||
    Number(linkedSales?.total ?? 0) > 0 ||
    Number(linkedPartners?.total ?? 0) > 0
  ) {
    throw conflict(
      'El almacén tiene stock, movimientos, ventas o clientes asignados. Desactívalo en lugar de eliminarlo.',
    )
  }

  await db.delete(warehouses).where(eq(warehouses.id, id))

  await writeAudit(c, {
    action: 'inventory.warehouse.delete',
    entityType: 'warehouse',
    entityId: id,
    partnerId: null,
    description: `Eliminó el almacén ${existing.name}.`,
  })

  return c.json({ data: { ok: true } })
})

inventoryRoutes.get('/stock', queryParams(listStockQuerySchema), async (c) => {
  const { warehouseId, search, status, page, pageSize } = c.req.valid('query')
  const db = c.get('db')
  const warehouse = await resolveWarehouse(db, warehouseId)
  const conditions: SQL[] = [
    eq(products.trackInventory, true),
    eq(products.type, 'article'),
  ]

  if (search) {
    const term = `%${search}%`
    conditions.push(
      or(
        like(products.name, term),
        like(products.sku, term),
        like(products.barcode, term),
      ) as SQL,
    )
  }

  if (status === 'out') {
    conditions.push(sql`coalesce(${inventoryStock.quantity}, 0) <= 0`)
  } else if (status === 'low') {
    conditions.push(
      sql`coalesce(${inventoryStock.quantity}, 0) > 0
        and coalesce(${inventoryStock.minQuantity}, 0) > 0
        and coalesce(${inventoryStock.quantity}, 0) <= coalesce(${inventoryStock.minQuantity}, 0)`,
    )
  } else if (status === 'ok') {
    conditions.push(
      sql`coalesce(${inventoryStock.quantity}, 0) > coalesce(${inventoryStock.minQuantity}, 0)`,
    )
  }

  const where = and(...conditions)
  const stockJoin = and(
    eq(inventoryStock.warehouseId, warehouse.id),
    eq(inventoryStock.productId, products.id),
  )

  const [totalRow] = await db
    .select({ total: count() })
    .from(products)
    .leftJoin(inventoryStock, stockJoin)
    .where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select({
      productId: products.id,
      sku: products.sku,
      barcode: products.barcode,
      productName: products.name,
      productType: products.type,
      trackInventory: products.trackInventory,
      quantity: inventoryStock.quantity,
      minQuantity: inventoryStock.minQuantity,
      updatedAt: inventoryStock.updatedAt,
    })
    .from(products)
    .leftJoin(inventoryStock, stockJoin)
    .where(where)
    .orderBy(asc(products.name))
    .limit(pageSize)
    .offset((page - 1) * pageSize)

  const data: InventoryStockRow[] = rows.map((row) => {
    const quantity = Number(row.quantity ?? 0)
    const minQuantity = Number(row.minQuantity ?? 0)

    return {
      ...row,
      quantity,
      minQuantity,
      warehouseId: warehouse.id,
      warehouseName: warehouse.name,
      status: stockStatus(quantity, minQuantity),
      updatedAt: row.updatedAt?.toISOString() ?? null,
    }
  })

  return c.json({
    data,
    meta: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
    warehouse: { id: warehouse.id, name: warehouse.name },
  })
})

inventoryRoutes.get('/movements', queryParams(listInventoryMovementsQuerySchema), async (c) => {
  const { warehouseId, productId, type, search, from, to, page, pageSize } = c.req.valid('query')
  const db = c.get('db')
  const session = c.get('session')!
  const conditions: SQL[] = []

  if (!isGlobalRole(session.user.role)) {
    conditions.push(eq(inventoryMovements.partnerId, session.user.partnerId ?? ''))
  }
  if (warehouseId) conditions.push(eq(inventoryMovements.warehouseId, warehouseId))
  if (productId) conditions.push(eq(inventoryMovements.productId, productId))
  if (type) conditions.push(eq(inventoryMovements.type, type))
  if (from) conditions.push(gte(inventoryMovements.createdAt, caracasStart(from)))
  if (to) conditions.push(lt(inventoryMovements.createdAt, caracasNextDay(to)))
  if (search) {
    const term = `%${search}%`
    conditions.push(
      or(
        like(products.name, term),
        like(products.sku, term),
        like(inventoryMovements.referenceId, term),
        like(inventoryMovements.partnerName, term),
      ) as SQL,
    )
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined
  const [totalRow] = await db
    .select({ total: count() })
    .from(inventoryMovements)
    .innerJoin(products, eq(products.id, inventoryMovements.productId))
    .where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select({
      id: inventoryMovements.id,
      warehouseId: inventoryMovements.warehouseId,
      warehouseName: warehouses.name,
      productId: inventoryMovements.productId,
      sku: products.sku,
      productName: products.name,
      type: inventoryMovements.type,
      quantity: inventoryMovements.quantity,
      balanceAfter: inventoryMovements.balanceAfter,
      referenceType: inventoryMovements.referenceType,
      referenceId: inventoryMovements.referenceId,
      partnerId: inventoryMovements.partnerId,
      partnerName: inventoryMovements.partnerName,
      note: inventoryMovements.note,
      createdBy: inventoryMovements.createdBy,
      createdByName: inventoryMovements.createdByName,
      createdAt: inventoryMovements.createdAt,
    })
    .from(inventoryMovements)
    .innerJoin(products, eq(products.id, inventoryMovements.productId))
    .innerJoin(warehouses, eq(warehouses.id, inventoryMovements.warehouseId))
    .where(where)
    .orderBy(desc(inventoryMovements.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize)

  const data: InventoryMovement[] = rows.map((row) => ({
    ...row,
    quantity: Number(row.quantity),
    balanceAfter: Number(row.balanceAfter),
    createdAt: row.createdAt.toISOString(),
  }))

  return c.json({
    data,
    meta: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  })
})

inventoryRoutes.post('/entries', jsonBody(createStockEntrySchema), async (c) => {
  const session = requireInventoryWriter(c)
  const body = c.req.valid('json')
  const db = c.get('db')
  const warehouse = await resolveWarehouse(db, body.warehouseId)
  const quantities = aggregateLines(body.items)
  const productIds = [...quantities.keys()]
  const productById = await loadMovableProducts(db, productIds)
  const stock = await readStock(db, warehouse.id, productIds)

  const movements: MovementDraft[] = productIds.map((productId) => {
    const quantity = quantities.get(productId)!
    const available = stock.get(productId)?.quantity ?? 0
    return {
      warehouseId: warehouse.id,
      productId,
      type: 'entry',
      quantity,
      balanceAfter: available + quantity,
      referenceType: 'manual',
      referenceId: nullable(body.reference),
      note: nullable(body.note),
      createdBy: session.user.id,
      createdByName: session.user.name,
    }
  })

  await db.batch(buildStockStatements(db, movements) as never)

  await writeAudit(c, {
    action: 'inventory.entry',
    entityType: 'warehouse',
    entityId: warehouse.id,
    partnerId: null,
    description: `Registró una entrada de ${movements.length} producto(s) en ${warehouse.name}.`,
    metadata: {
      items: productIds.map((productId) => ({
        productId,
        sku: productById.get(productId)?.sku,
        quantity: quantities.get(productId),
      })),
      reference: nullable(body.reference),
    },
  })

  return c.json({ data: { ok: true, count: movements.length } }, 201)
})

inventoryRoutes.post('/exits', jsonBody(createStockExitSchema), async (c) => {
  const session = requireInventoryWriter(c)
  const body = c.req.valid('json')
  const db = c.get('db')
  const warehouse = await resolveWarehouse(db, body.warehouseId)
  const quantities = aggregateLines(body.items)
  const productIds = [...quantities.keys()]
  const productById = await loadMovableProducts(db, productIds)
  const stock = await readStock(db, warehouse.id, productIds)

  const required: InventoryConsumption[] = productIds.map((productId) => ({
    productId,
    sku: productById.get(productId)?.sku ?? '',
    name: productById.get(productId)?.name ?? '',
    quantity: quantities.get(productId)!,
  }))
  if (!warehouse.allowNegativeStock) assertSufficientStock(required, stock)

  const movements: MovementDraft[] = required.map((item) => ({
    warehouseId: warehouse.id,
    productId: item.productId,
    type: 'exit',
    quantity: -item.quantity,
    balanceAfter: (stock.get(item.productId)?.quantity ?? 0) - item.quantity,
    referenceType: 'manual',
    note: nullable(body.note),
    createdBy: session.user.id,
    createdByName: session.user.name,
  }))

  await db.batch(buildStockStatements(db, movements) as never)

  await writeAudit(c, {
    action: 'inventory.exit',
    entityType: 'warehouse',
    entityId: warehouse.id,
    partnerId: null,
    description: `Registró una salida de ${movements.length} producto(s) en ${warehouse.name}.`,
    metadata: { items: required },
  })

  return c.json({ data: { ok: true, count: movements.length } }, 201)
})

inventoryRoutes.post('/adjustments', jsonBody(createStockAdjustmentSchema), async (c) => {
  const session = requireInventoryWriter(c)
  const body = c.req.valid('json')
  const db = c.get('db')
  const warehouse = await resolveWarehouse(db, body.warehouseId)
  const productById = await loadMovableProducts(db, [body.productId])
  const stock = await readStock(db, warehouse.id, [body.productId])
  const current = stock.get(body.productId)?.quantity ?? 0
  const currentMin = stock.get(body.productId)?.minQuantity ?? 0

  if (body.quantity === undefined && body.minQuantity === undefined) {
    throw badRequest('Indica el nuevo stock o el stock mínimo.')
  }

  const statements: unknown[] = []

  if (body.quantity !== undefined && body.quantity !== current) {
    statements.push(
      ...buildStockStatements(db, [
        {
          warehouseId: warehouse.id,
          productId: body.productId,
          type: 'adjustment',
          quantity: body.quantity - current,
          balanceAfter: body.quantity,
          referenceType: 'manual',
          note: nullable(body.note),
          createdBy: session.user.id,
          createdByName: session.user.name,
        },
      ]),
    )
  }

  if (body.minQuantity !== undefined) {
    statements.push(
      db
        .insert(inventoryStock)
        .values({
          id: newId(),
          warehouseId: warehouse.id,
          productId: body.productId,
          quantity: current,
          minQuantity: body.minQuantity,
        })
        .onConflictDoUpdate({
          target: [inventoryStock.warehouseId, inventoryStock.productId],
          set: { minQuantity: body.minQuantity, updatedAt: new Date() },
        }),
    )
  }

  if (statements.length > 0) {
    await db.batch(statements as never)
  }

  await writeAudit(c, {
    action: 'inventory.adjustment',
    entityType: 'warehouse',
    entityId: warehouse.id,
    partnerId: null,
    description: `Ajustó el inventario de ${productById.get(body.productId)?.name ?? body.productId} en ${warehouse.name}.`,
    metadata: {
      productId: body.productId,
      previousQuantity: current,
      quantity: body.quantity ?? current,
      previousMinQuantity: currentMin,
      minQuantity: body.minQuantity ?? currentMin,
      note: nullable(body.note),
    },
  })

  return c.json({ data: { ok: true } }, 201)
})

inventoryRoutes.post('/transfers', jsonBody(createStockTransferSchema), async (c) => {
  const session = requireInventoryWriter(c)
  const body = c.req.valid('json')
  const db = c.get('db')

  if (body.fromWarehouseId === body.toWarehouseId) {
    throw badRequest('El almacén de origen y destino deben ser distintos.')
  }

  const from = await resolveWarehouse(db, body.fromWarehouseId)
  const to = await resolveWarehouse(db, body.toWarehouseId)
  const quantities = aggregateLines(body.items)
  const productIds = [...quantities.keys()]
  const productById = await loadMovableProducts(db, productIds)
  const fromStock = await readStock(db, from.id, productIds)
  const toStock = await readStock(db, to.id, productIds)

  const required: InventoryConsumption[] = productIds.map((productId) => ({
    productId,
    sku: productById.get(productId)?.sku ?? '',
    name: productById.get(productId)?.name ?? '',
    quantity: quantities.get(productId)!,
  }))
  if (!from.allowNegativeStock) assertSufficientStock(required, fromStock)

  const referenceId = newId()
  const movements: MovementDraft[] = []

  for (const item of required) {
    movements.push(
      {
        warehouseId: from.id,
        productId: item.productId,
        type: 'transfer_out',
        quantity: -item.quantity,
        balanceAfter: (fromStock.get(item.productId)?.quantity ?? 0) - item.quantity,
        referenceType: 'transfer',
        referenceId,
        note: nullable(body.note),
        createdBy: session.user.id,
        createdByName: session.user.name,
      },
      {
        warehouseId: to.id,
        productId: item.productId,
        type: 'transfer_in',
        quantity: item.quantity,
        balanceAfter: (toStock.get(item.productId)?.quantity ?? 0) + item.quantity,
        referenceType: 'transfer',
        referenceId,
        note: nullable(body.note),
        createdBy: session.user.id,
        createdByName: session.user.name,
      },
    )
  }

  await db.batch(buildStockStatements(db, movements) as never)

  await writeAudit(c, {
    action: 'inventory.transfer',
    entityType: 'warehouse',
    entityId: from.id,
    partnerId: null,
    description: `Transfirió ${movements.length / 2} producto(s) de ${from.name} a ${to.name}.`,
    metadata: { fromWarehouseId: from.id, toWarehouseId: to.id, referenceId, items: required },
  })

  return c.json({ data: { ok: true, count: required.length, referenceId } }, 201)
})
