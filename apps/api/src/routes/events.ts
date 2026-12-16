import { and, count, desc, eq, like, sql } from 'drizzle-orm'
import { Hono, type Context } from 'hono'
import {
  createEventSchema,
  listEventsQuerySchema,
  updateEventSchema,
  type SalesEvent,
} from '@ecomaster/shared'
import { events, sales } from '../db/schema'
import type { AppEnv } from '../env'
import { writeAudit } from '../lib/audit'
import { badRequest, conflict, forbidden, notFound } from '../lib/errors'
import { newId } from '../lib/ids'
import { jsonBody, queryParams } from '../lib/validation'

export const eventRoutes = new Hono<AppEnv>()

type EventRow = typeof events.$inferSelect & { salesCount: number }

function nullable(value: string | undefined | null) {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

function serializeEvent(row: EventRow): SalesEvent {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
    notes: row.notes,
    salesCount: Number(row.salesCount ?? 0),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function assertAdmin(c: Context<AppEnv>) {
  if (c.get('session')?.user.role !== 'admin') {
    throw forbidden('Solo un administrador puede administrar los eventos.')
  }
}

function eventSelection() {
  return {
    id: events.id,
    name: events.name,
    status: events.status,
    startsAt: events.startsAt,
    endsAt: events.endsAt,
    notes: events.notes,
    createdBy: events.createdBy,
    createdByName: events.createdByName,
    createdAt: events.createdAt,
    updatedAt: events.updatedAt,
    salesCount: sql<number>`count(${sales.id})`,
  }
}

async function findEvent(db: AppEnv['Variables']['db'], id: string) {
  const [row] = await db
    .select(eventSelection())
    .from(events)
    .leftJoin(sales, and(eq(sales.eventId, events.id), eq(sales.status, 'confirmed')))
    .where(eq(events.id, id))
    .groupBy(events.id)
    .limit(1)

  return row ? serializeEvent(row) : null
}

async function assertUniqueName(
  db: AppEnv['Variables']['db'],
  name: string,
  excludeId?: string,
) {
  const [row] = await db
    .select({ id: events.id })
    .from(events)
    .where(
      excludeId
        ? and(sql`lower(${events.name}) = ${name.toLowerCase()}`, sql`${events.id} <> ${excludeId}`)
        : sql`lower(${events.name}) = ${name.toLowerCase()}`,
    )
    .limit(1)

  if (row) throw conflict(`Ya existe un evento con el nombre ${name}.`)
}

eventRoutes.get('/', queryParams(listEventsQuerySchema), async (c) => {
  const { search, status, page, pageSize } = c.req.valid('query')
  const db = c.get('db')
  const conditions = []

  if (search) conditions.push(like(events.name, `%${search}%`))
  if (status) conditions.push(eq(events.status, status))

  const where = conditions.length > 0 ? and(...conditions) : undefined
  const [totalRow] = await db.select({ total: count() }).from(events).where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select(eventSelection())
    .from(events)
    .leftJoin(sales, and(eq(sales.eventId, events.id), eq(sales.status, 'confirmed')))
    .where(where)
    .groupBy(events.id)
    .orderBy(desc(events.startsAt), desc(events.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize)

  return c.json({
    data: rows.map(serializeEvent),
    meta: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  })
})

eventRoutes.get('/:id', async (c) => {
  const event = await findEvent(c.get('db'), c.req.param('id'))

  if (!event) throw notFound('No encontramos este evento.')

  return c.json({ data: event })
})

eventRoutes.post('/', jsonBody(createEventSchema), async (c) => {
  assertAdmin(c)
  const body = c.req.valid('json')
  const db = c.get('db')
  const session = c.get('session')!

  await assertUniqueName(db, body.name)

  if (body.startsAt && body.endsAt && body.endsAt <= body.startsAt) {
    throw badRequest('La fecha de cierre debe ser posterior a la fecha de inicio.')
  }

  const id = newId()
  await db.insert(events).values({
    id,
    name: body.name,
    status: 'active',
    startsAt: body.startsAt ?? null,
    endsAt: body.endsAt ?? null,
    notes: nullable(body.notes),
    createdBy: session.user.id,
    createdByName: session.user.name,
  })

  await writeAudit(c, {
    action: 'events.create',
    entityType: 'event',
    entityId: id,
    partnerId: null,
    description: `Creó el evento ${body.name}.`,
    metadata: { startsAt: body.startsAt, endsAt: body.endsAt },
  })

  return c.json({ data: await findEvent(db, id) }, 201)
})

eventRoutes.patch('/:id', jsonBody(updateEventSchema), async (c) => {
  assertAdmin(c)
  const id = c.req.param('id')
  const body = c.req.valid('json')
  const db = c.get('db')
  const [existing] = await db.select().from(events).where(eq(events.id, id)).limit(1)

  if (!existing) throw notFound('No encontramos este evento.')

  if (body.name !== undefined && body.name !== existing.name) {
    await assertUniqueName(db, body.name, id)
  }

  const nextStartsAt = body.startsAt ?? existing.startsAt
  const nextEndsAt = body.endsAt ?? existing.endsAt
  if (nextStartsAt && nextEndsAt && nextEndsAt <= nextStartsAt) {
    throw badRequest('La fecha de cierre debe ser posterior a la fecha de inicio.')
  }

  const patch: Partial<typeof events.$inferInsert> = { updatedAt: new Date() }
  if (body.name !== undefined) patch.name = body.name
  if (body.startsAt !== undefined) patch.startsAt = body.startsAt
  if (body.endsAt !== undefined) patch.endsAt = body.endsAt
  if (body.notes !== undefined) patch.notes = nullable(body.notes)
  if (body.status !== undefined) patch.status = body.status

  await db.update(events).set(patch).where(eq(events.id, id))

  await writeAudit(c, {
    action: 'events.update',
    entityType: 'event',
    entityId: id,
    partnerId: null,
    description: `Actualizó el evento ${body.name ?? existing.name}.`,
    metadata: body,
  })

  return c.json({ data: await findEvent(db, id) })
})
