import { sql } from 'drizzle-orm'
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { newId } from '../../lib/ids'
import { user } from './auth.generated'

/** Eventos comerciales. Funcionan como etiqueta de las ventas. */
export const events = sqliteTable(
  'events',
  {
    id: text('id').primaryKey().$defaultFn(newId),
    name: text('name').notNull(),
    status: text('status', { enum: ['active', 'closed'] }).notNull().default('active'),
    startsAt: integer('starts_at', { mode: 'timestamp_ms' }),
    endsAt: integer('ends_at', { mode: 'timestamp_ms' }),
    notes: text('notes'),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdByName: text('created_by_name').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('events_status_start_idx').on(table.status, table.startsAt),
    index('events_name_idx').on(table.name),
  ],
)

export type EventRecord = typeof events.$inferSelect
export type NewEventRecord = typeof events.$inferInsert
