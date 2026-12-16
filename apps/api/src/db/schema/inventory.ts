import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'
import { newId } from '../../lib/ids'
import { user } from './auth.generated'
import { partners } from './partners'
import { products } from './products'
import { warehouses } from './warehouses'

export const INVENTORY_MOVEMENT_TYPES = [
  'entry',
  'exit',
  'adjustment',
  'sale',
  'sale_cancel',
  'transfer_in',
  'transfer_out',
] as const
export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number]

export const INVENTORY_REFERENCE_TYPES = ['manual', 'sale', 'transfer'] as const
export type InventoryReferenceType = (typeof INVENTORY_REFERENCE_TYPES)[number]

/**
 * Saldo actual de un producto en un almacén. La fila se crea la primera vez
 * que entra mercancía o cuando se ajusta el stock. Si no existe, el saldo es 0.
 */
export const inventoryStock = sqliteTable(
  'inventory_stock',
  {
    id: text('id').primaryKey().$defaultFn(newId),
    warehouseId: text('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'restrict' }),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull().default(0),
    minQuantity: integer('min_quantity').notNull().default(0),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('inventory_stock_warehouse_product_uq').on(table.warehouseId, table.productId),
    index('inventory_stock_warehouse_idx').on(table.warehouseId),
    index('inventory_stock_product_idx').on(table.productId),
    // El saldo puede ser negativo solo en almacenes con `allowNegativeStock`.
    // La validación por almacén se hace en la API antes de mover stock.
    check('inventory_stock_min_non_negative', sql`${table.minQuantity} >= 0`),
  ],
)

/**
 * Kardex de inventario. `quantity` es firmado: positivo cuando entra
 * mercancía y negativo cuando sale. Cada venta y cada anulación generan sus
 * movimientos, incluyendo los componentes de las promociones.
 */
export const inventoryMovements = sqliteTable(
  'inventory_movements',
  {
    id: text('id').primaryKey().$defaultFn(newId),
    warehouseId: text('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'restrict' }),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    type: text('type', { enum: INVENTORY_MOVEMENT_TYPES }).notNull(),
    quantity: integer('quantity').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    referenceType: text('reference_type', { enum: INVENTORY_REFERENCE_TYPES })
      .notNull()
      .default('manual'),
    referenceId: text('reference_id'),
    /** Aliado relacionado con el movimiento (solo ventas y anulaciones). */
    partnerId: text('partner_id').references(() => partners.id, { onDelete: 'set null' }),
    partnerName: text('partner_name'),
    note: text('note'),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdByName: text('created_by_name').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    index('inventory_movements_warehouse_created_idx').on(table.warehouseId, table.createdAt),
    index('inventory_movements_product_created_idx').on(table.productId, table.createdAt),
    index('inventory_movements_reference_idx').on(table.referenceId),
    index('inventory_movements_partner_idx').on(table.partnerId, table.createdAt),
    index('inventory_movements_type_idx').on(table.type),
    check('inventory_movements_quantity_not_zero', sql`${table.quantity} <> 0`),
  ],
)

export type InventoryStockRecord = typeof inventoryStock.$inferSelect
export type NewInventoryStockRecord = typeof inventoryStock.$inferInsert
export type InventoryMovementRecord = typeof inventoryMovements.$inferSelect
export type NewInventoryMovementRecord = typeof inventoryMovements.$inferInsert
