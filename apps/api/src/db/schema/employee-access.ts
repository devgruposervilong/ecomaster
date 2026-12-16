import { sql } from 'drizzle-orm'
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { newId } from '../../lib/ids'
import { user } from './auth.generated'
import { partners } from './partners'

/** Sesiones del portal de empleados (login por cédula + token Bearer). */
export const employeeAccessSessions = sqliteTable(
  'employee_access_sessions',
  {
    id: text('id').primaryKey().$defaultFn(newId),
    tokenHash: text('token_hash').notNull().unique(),
    partnerId: text('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' }),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    index('employee_access_sessions_partner_idx').on(table.partnerId),
    index('employee_access_sessions_user_idx').on(table.userId),
    index('employee_access_sessions_expires_idx').on(table.expiresAt),
  ],
)

export type EmployeeAccessSessionRecord = typeof employeeAccessSessions.$inferSelect
export type NewEmployeeAccessSessionRecord = typeof employeeAccessSessions.$inferInsert
