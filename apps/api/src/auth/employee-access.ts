import { and, eq, gt } from 'drizzle-orm'
import { createMiddleware } from 'hono/factory'
import { forbidden } from '../lib/errors'
import { createDb } from '../db'
import { clientTypes, employeeAccessSessions, partners, user } from '../db/schema'
import type { AppEnv, AuthSession } from '../env'
import { hashToken } from '../lib/ids'

/**
 * Resuelve una sesión de portal de empleado a partir del token Bearer.
 *
 * Este flujo se ejecuta antes del middleware de tenancy, así que usa el
 * cliente D1 sin scope. El token solo entrega el `partnerId` del empleado y
 * nunca parámetros del cliente.
 */
export async function resolveEmployeeSession(
  d1: D1Database,
  token: string,
): Promise<AuthSession | null> {
  if (!token) return null

  const db = createDb(d1)
  const tokenHash = await hashToken(token)
  const now = new Date()
  const [row] = await db
    .select({
      sessionId: employeeAccessSessions.id,
      expiresAt: employeeAccessSessions.expiresAt,
      createdAt: employeeAccessSessions.createdAt,
      partnerId: partners.id,
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      userEmailVerified: user.emailVerified,
      moduleAccess: user.moduleAccess,
    })
    .from(employeeAccessSessions)
    .innerJoin(user, eq(user.id, employeeAccessSessions.userId))
    .innerJoin(partners, eq(partners.id, employeeAccessSessions.partnerId))
    .innerJoin(clientTypes, eq(clientTypes.id, partners.clientTypeId))
    .where(
      and(
        eq(employeeAccessSessions.tokenHash, tokenHash),
        gt(employeeAccessSessions.expiresAt, now),
        eq(partners.status, 'active'),
        eq(partners.clientTypeId, 'empleado'),
        eq(user.banned, false),
      ),
    )
    .limit(1)

  if (!row) return null

  return {
    session: {
      id: row.sessionId,
      token: '',
      userId: row.userId,
      expiresAt: row.expiresAt,
      createdAt: row.createdAt,
      updatedAt: row.createdAt,
    },
    user: {
      id: row.userId,
      name: row.userName,
      email: row.userEmail,
      emailVerified: row.userEmailVerified,
      createdAt: row.createdAt,
      updatedAt: row.createdAt,
      role: 'partner_collaborator',
      banned: false,
      partnerId: row.partnerId,
      moduleAccess: row.moduleAccess,
    },
  }
}

const EMPLOYEE_ALLOWED_REQUESTS: Array<{ method: string; path: RegExp }> = [
  { method: 'GET', path: /^\/api\/sales$/ },
  { method: 'POST', path: /^\/api\/sales$/ },
  { method: 'GET', path: /^\/api\/sales\/[^/]+$/ },
  { method: 'GET', path: /^\/api\/catalog\/products$/ },
  { method: 'GET', path: /^\/api\/catalog\/categories$/ },
  { method: 'GET', path: /^\/api\/me$/ },
  { method: 'GET', path: /^\/api\/employee-portal\/me$/ },
  { method: 'POST', path: /^\/api\/employee-portal\/logout$/ },
]

/**
 * Un token de empleado solo puede usar el punto de venta y la lectura mínima
 * del catálogo. Cualquier otra ruta del Portal Comercial queda fuera de su alcance.
 */
export const employeeAccessGuard = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('employeeAccess')) {
    await next()
    return
  }

  const allowed = EMPLOYEE_ALLOWED_REQUESTS.some(
    (entry) => entry.method === c.req.method && entry.path.test(c.req.path),
  )

  if (!allowed) {
    throw forbidden('Este acceso solo permite registrar ventas.')
  }

  await next()
})
