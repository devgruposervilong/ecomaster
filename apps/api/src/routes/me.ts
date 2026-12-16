import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { modulesForRole } from '@ecomaster/shared'
import { clientTypes, partners } from '../db/schema'
import type { AppEnv } from '../env'

export const meRoutes = new Hono<AppEnv>()

meRoutes.get('/', async (c) => {
  const session = c.get('session')!
  const db = c.get('db')

  const partner = session.user.partnerId
    ? ((
        await db
          .select({
            id: partners.id,
            name: partners.name,
            clientTypeId: partners.clientTypeId,
            clientTypeName: clientTypes.name,
            currency: partners.currency,
            channelId: partners.channelId,
            status: partners.status,
          })
          .from(partners)
          .innerJoin(clientTypes, eq(clientTypes.id, partners.clientTypeId))
          .where(eq(partners.id, session.user.partnerId))
          .limit(1)
      )[0] ?? null)
    : null

  const role = session.user.role ?? 'partner_collaborator'

  return c.json({
    data: {
      user: {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        role,
        partnerId: session.user.partnerId ?? null,
        modules: modulesForRole(role, session.user.moduleAccess),
        image: session.user.image ?? null,
      },
      partner,
    },
  })
})
