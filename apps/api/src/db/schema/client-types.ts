import { sql } from 'drizzle-orm'
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

/**
 * Catálogo pequeño de tipos de cliente. La aplicación usa los IDs
 * `comercial`, `empleado` y `evento`; la tabla permite mostrar nombre y
 * descripción sin duplicar etiquetas en el frontend.
 */
export const clientTypes = sqliteTable('client_types', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .$onUpdate(() => new Date())
    .notNull(),
})

export type ClientTypeRecord = typeof clientTypes.$inferSelect
export type NewClientTypeRecord = typeof clientTypes.$inferInsert
