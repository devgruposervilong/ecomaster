import { and, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import {
  EMPLOYEE_PORTAL_EMAIL_DOMAIN,
  employeeLoginSchema,
  type EmployeePortalSession,
} from '@ecomaster/shared'
import { channels, clientTypes, employeeAccessSessions, partners, user } from '../db/schema'
import type { AppEnv } from '../env'
import { forbidden, unauthorized } from '../lib/errors'
import { newId, randomToken, hashToken } from '../lib/ids'
import { normalizeDocumentId } from '../lib/documents'
import { jsonBody } from '../lib/validation'

export const employeePortalRoutes = new Hono<AppEnv>()

const SESSION_HOURS = 12
const PORTAL_MODULES = JSON.stringify(['sales', 'catalog'])

function hiddenUserEmail(partnerId: string) {
  return `empleado+${partnerId}@${EMPLOYEE_PORTAL_EMAIL_DOMAIN}`
}

async function findEmployeePartner(db: AppEnv['Variables']['db'], partnerId: string) {
  const [row] = await db
    .select({
      id: partners.id,
      name: partners.name,
      alias: partners.alias,
      documentId: partners.documentId,
      currency: partners.currency,
      channelId: partners.channelId,
      channelName: channels.name,
      status: partners.status,
      clientTypeId: partners.clientTypeId,
    })
    .from(partners)
    .innerJoin(channels, eq(channels.id, partners.channelId))
    .innerJoin(clientTypes, eq(clientTypes.id, partners.clientTypeId))
    .where(eq(partners.id, partnerId))
    .limit(1)

  return row ?? null
}

employeePortalRoutes.post('/login', jsonBody(employeeLoginSchema), async (c) => {
  const { documentId } = c.req.valid('json')
  const db = c.get('db')
  const normalized = normalizeDocumentId(documentId)

  if (!normalized) {
    throw unauthorized('Escribe una cédula válida para continuar.')
  }

  const [partner] = await db
    .select({
      id: partners.id,
      name: partners.name,
      alias: partners.alias,
      documentId: partners.documentId,
      currency: partners.currency,
      channelId: partners.channelId,
      channelName: channels.name,
      status: partners.status,
    })
    .from(partners)
    .innerJoin(channels, eq(channels.id, partners.channelId))
    .where(
      and(
        eq(partners.documentId, normalized),
        eq(partners.clientTypeId, 'empleado'),
        eq(partners.status, 'active'),
      ),
    )
    .limit(1)

  if (!partner || !partner.documentId) {
    throw unauthorized('No encontramos un empleado activo con esa cédula.')
  }

  const email = hiddenUserEmail(partner.id)
  const [existingUser] = await db
    .select({
      id: user.id,
      name: user.name,
      banned: user.banned,
    })
    .from(user)
    .where(eq(user.email, email))
    .limit(1)

  let employee = existingUser ?? null

  if (employee?.banned) {
    throw forbidden('Tu acceso al portal está suspendido. Contacta al administrador.')
  }

  if (!employee) {
    const employeeId = newId()
    await db.insert(user).values({
      id: employeeId,
      name: partner.name,
      email,
      emailVerified: true,
      role: 'partner_collaborator',
      partnerId: partner.id,
      moduleAccess: PORTAL_MODULES,
    })
    employee = { id: employeeId, name: partner.name, banned: false }
  }

  const token = randomToken(32)
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000)

  await db.delete(employeeAccessSessions).where(eq(employeeAccessSessions.userId, employee.id))
  await db.insert(employeeAccessSessions).values({
    tokenHash: await hashToken(token),
    partnerId: partner.id,
    userId: employee.id,
    expiresAt,
    ipAddress: c.req.header('cf-connecting-ip') ?? null,
    userAgent: c.req.header('user-agent') ?? null,
  })

  const response: EmployeePortalSession = {
    token,
    expiresAt: expiresAt.toISOString(),
    employee: { id: employee.id, name: employee.name },
    partner: {
      id: partner.id,
      name: partner.name,
      alias: partner.alias,
      documentId: partner.documentId,
      currency: partner.currency,
      channelId: partner.channelId,
      channelName: partner.channelName,
    },
  }

  return c.json({ data: response })
})

employeePortalRoutes.get('/me', async (c) => {
  const session = c.get('session')

  if (!session?.user.partnerId) {
    throw unauthorized('Tu sesión del portal expiró. Ingresa de nuevo con tu cédula.')
  }

  const partner = await findEmployeePartner(c.get('db'), session.user.partnerId)

  if (!partner || partner.clientTypeId !== 'empleado' || partner.status !== 'active') {
    throw unauthorized('Tu acceso al portal está suspendido. Contacta al administrador.')
  }

  return c.json({
    data: {
      employee: { id: session.user.id, name: session.user.name },
      partner: {
        id: partner.id,
        name: partner.name,
        alias: partner.alias,
        documentId: partner.documentId,
        currency: partner.currency,
        channelId: partner.channelId,
        channelName: partner.channelName,
      },
    },
  })
})

employeePortalRoutes.post('/logout', async (c) => {
  const authorization = c.req.header('authorization') ?? ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : ''

  if (token) {
    await c
      .get('db')
      .delete(employeeAccessSessions)
      .where(eq(employeeAccessSessions.tokenHash, await hashToken(token)))
  }

  return c.json({ data: { ok: true } })
})
