import { sql } from 'drizzle-orm'
import { foreignKey, index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { newId } from '../../lib/ids'
import { channels } from './channels'

/**
 * Los «clientes» del negocio. Internamente seguimos llamando `partners` a la
 * tabla porque es el tenant histórico del sistema; el tipo de cliente vive en
 * `client_types` y define el flujo comercial:
 * - comercial: aliado con mercancía en consignación.
 * - empleado: canal de precios especial + portal de ventas por cédula.
 * - evento: cliente global para ventas etiquetadas por evento.
 */
export const partners = sqliteTable(
  'partners',
  {
    id: text('id').primaryKey().$defaultFn(newId),
    name: text('name').notNull(),
    alias: text('alias'),
    rif: text('rif'),
    /** Cédula del empleado. Obligatoria para el tipo `empleado`. */
    documentId: text('document_id'),
    slug: text('slug').notNull().unique(),
    /**
     * El tipo se valida con triggers de SQLite contra `client_types`. No se usa
     * una FK en la columna porque D1 no permite agregarla a una tabla existente
     * con un valor por defecto distinto de NULL sin reconstruir `partners`.
     */
    clientTypeId: text('client_type_id').notNull().default('comercial'),
    currency: text('currency', { enum: ['USD', 'EUR', 'VES'] }).notNull(),
    channelId: text('channel_id').notNull(),
    /**
     * Almacén que se propone al vender a este cliente. No usa FK para evitar
     * reconstruir `partners`; la API valida que el almacén exista y esté activo.
     */
    defaultWarehouseId: text('default_warehouse_id').notNull().default('wh-principal'),
    status: text('status', { enum: ['active', 'inactive'] })
      .notNull()
      .default('active'),
    contactName: text('contact_name'),
    contactPhone: text('contact_phone'),
    contactEmail: text('contact_email'),
    notes: text('notes'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.channelId, table.currency],
      foreignColumns: [channels.id, channels.currency],
      name: 'partners_price_list_currency_fk',
    }).onDelete('restrict'),
    uniqueIndex('partners_client_type_document_uq').on(table.clientTypeId, table.documentId),
    index('partners_status_idx').on(table.status),
    index('partners_client_type_idx').on(table.clientTypeId),
    index('partners_price_list_idx').on(table.channelId),
    index('partners_default_warehouse_idx').on(table.defaultWarehouseId),
  ],
)

export type PartnerRecord = typeof partners.$inferSelect
export type NewPartnerRecord = typeof partners.$inferInsert
