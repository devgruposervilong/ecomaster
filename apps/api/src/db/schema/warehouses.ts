import { sql } from 'drizzle-orm'
import { check, index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { newId } from '../../lib/ids'

export const WAREHOUSE_STATUSES = ['active', 'inactive'] as const
export type WarehouseStatus = (typeof WAREHOUSE_STATUSES)[number]

/**
 * Almacén o ubicación física de la mercancía. El stock se lleva por almacén y
 * producto. Solo puede existir un almacén predeterminado: la API lo garantiza.
 */
export const warehouses = sqliteTable(
  'warehouses',
  {
    id: text('id').primaryKey().$defaultFn(newId),
    name: text('name').notNull(),
    code: text('code'),
    description: text('description'),
    status: text('status', { enum: WAREHOUSE_STATUSES }).notNull().default('active'),
    isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
    /**
     * El almacén principal permite vender aunque no tenga stock cargado. El
     * kardex puede quedar en negativo y se regulariza con una entrada física.
     */
    allowNegativeStock: integer('allow_negative_stock', { mode: 'boolean' })
      .notNull()
      .default(false),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('warehouses_name_uq').on(table.name),
    uniqueIndex('warehouses_code_uq').on(table.code),
    index('warehouses_status_idx').on(table.status),
    check('warehouses_name_not_empty', sql`length(trim(${table.name})) > 0`),
  ],
)

export type WarehouseRecord = typeof warehouses.$inferSelect
export type NewWarehouseRecord = typeof warehouses.$inferInsert
