import { and, count, desc, eq, getTableColumns, inArray, like, notLike, or, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import {
  createPartnerSchema,
  EMPLOYEE_PORTAL_EMAIL_DOMAIN,
  listPartnersQuerySchema,
  updatePartnerSchema,
  type ClientType,
  type Partner,
} from '@ecomaster/shared'
import {
  channels,
  clientTypes,
  employeeAccessSessions,
  partners,
  session as sessionTable,
  user,
  warehouses,
} from '../db/schema'
import type { AppEnv } from '../env'
import { writeAudit } from '../lib/audit'
import { normalizeDocumentId } from '../lib/documents'
import { AppError, badRequest, conflict, notFound } from '../lib/errors'
import { newId, slugify } from '../lib/ids'
import { resolveWarehouse } from '../lib/inventory'
import { jsonBody, queryParams } from '../lib/validation'

export const partnerRoutes = new Hono<AppEnv>()

const PARTNER_INACTIVE_REASON = 'Acceso suspendido porque el cliente está inactivo.'
/** Motivo usado antes del cambio de «aliado» a «cliente»; se mantiene para reactivar cuentas antiguas. */
const LEGACY_PARTNER_INACTIVE_REASON = 'Acceso suspendido porque el aliado está inactivo.'
const HIDDEN_USER_EMAIL = `%@${EMPLOYEE_PORTAL_EMAIL_DOMAIN}`

type Db = AppEnv['Variables']['db']

function nullable(value: string | undefined | null) {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

function normalizeRif(value: string | undefined | null) {
  return nullable(value)?.toUpperCase() ?? null
}

function serializePartner(
  row: typeof partners.$inferSelect & {
    userCount: number
    channelName: string
    clientTypeName: string
    clientTypeDescription: string | null
    defaultWarehouseName: string
  },
): Partner {
  return {
    ...row,
    clientTypeId: row.clientTypeId as Partner['clientTypeId'],
    userCount: Number(row.userCount ?? 0),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function serializeClientType(row: typeof clientTypes.$inferSelect): ClientType {
  return {
    id: row.id as ClientType['id'],
    name: row.name,
    description: row.description,
    sortOrder: row.sortOrder,
  }
}

async function findChannel(db: Db, id: string) {
  const [row] = await db
    .select({
      id: channels.id,
      name: channels.name,
      currency: channels.currency,
      status: channels.status,
    })
    .from(channels)
    .where(eq(channels.id, id))
    .limit(1)

  return row ?? null
}

function assertChannelMatches(
  channel: { name: string; currency: string; status: string },
  currency: string,
) {
  if (channel.currency !== currency) {
    throw new AppError(
      400,
      'CHANNEL_CURRENCY_MISMATCH',
      `El canal «${channel.name}» está en ${channel.currency}, pero el cliente está configurado en ${currency}. La moneda del cliente y la de su canal deben coincidir.`,
      { channelCurrency: channel.currency, partnerCurrency: currency },
    )
  }

  if (channel.status !== 'active') {
    throw badRequest(`El canal «${channel.name}» está inactivo. Actívalo antes de asignarlo.`)
  }
}

async function findClientType(db: Db, id: string) {
  const [row] = await db.select().from(clientTypes).where(eq(clientTypes.id, id)).limit(1)
  return row ?? null
}

async function findPartner(db: Db, id: string) {
  const [row] = await db
    .select({
      ...getTableColumns(partners),
      channelName: channels.name,
      clientTypeName: clientTypes.name,
      clientTypeDescription: clientTypes.description,
      defaultWarehouseName: warehouses.name,
      userCount: sql<number>`count(${user.id})`,
    })
    .from(partners)
    .innerJoin(channels, eq(channels.id, partners.channelId))
    .innerJoin(clientTypes, eq(clientTypes.id, partners.clientTypeId))
    .innerJoin(warehouses, eq(warehouses.id, partners.defaultWarehouseId))
    .leftJoin(user, and(eq(user.partnerId, partners.id), notLike(user.email, HIDDEN_USER_EMAIL)))
    .where(eq(partners.id, id))
    .groupBy(partners.id)
    .limit(1)

  return row ? serializePartner(row) : null
}

async function uniqueSlug(db: Db, name: string) {
  const base = slugify(name) || 'cliente'
  let candidate = base
  let suffix = 2

  while (suffix < 100) {
    const [existing] = await db
      .select({ id: partners.id })
      .from(partners)
      .where(eq(partners.slug, candidate))
      .limit(1)

    if (!existing) return candidate

    candidate = `${base}-${suffix}`
    suffix += 1
  }

  return `${base}-${Date.now()}`
}

async function assertSingleEventClient(db: Db, excludeId?: string) {
  const [row] = await db
    .select({ id: partners.id, name: partners.name })
    .from(partners)
    .where(
      excludeId
        ? and(eq(partners.clientTypeId, 'evento'), sql`${partners.id} <> ${excludeId}`)
        : eq(partners.clientTypeId, 'evento'),
    )
    .limit(1)

  if (row) {
    throw conflict(
      `Ya existe el cliente global de eventos «${row.name}». Usa ese cliente para registrar las ventas de eventos.`,
    )
  }
}

async function assertUniqueEmployeeDocument(db: Db, documentId: string | null, excludeId?: string) {
  if (!documentId) return

  const [row] = await db
    .select({ id: partners.id, name: partners.name })
    .from(partners)
    .where(
      excludeId
        ? and(
            eq(partners.clientTypeId, 'empleado'),
            eq(partners.documentId, documentId),
            sql`${partners.id} <> ${excludeId}`,
          )
        : and(eq(partners.clientTypeId, 'empleado'), eq(partners.documentId, documentId)),
    )
    .limit(1)

  if (row) {
    throw conflict(`La cédula ${documentId} ya está registrada para el empleado ${row.name}.`)
  }
}

partnerRoutes.get('/types', async (c) => {
  const rows = await c.get('db').select().from(clientTypes).orderBy(clientTypes.sortOrder)

  return c.json({ data: rows.map(serializeClientType) })
})

partnerRoutes.get('/', queryParams(listPartnersQuerySchema), async (c) => {
  const { search, status, clientTypeId, page, pageSize } = c.req.valid('query')
  const db = c.get('db')

  const conditions = []
  if (search) {
    conditions.push(
      or(
        like(partners.name, `%${search}%`),
        like(partners.alias, `%${search}%`),
        like(partners.rif, `%${search}%`),
        like(partners.documentId, `%${search}%`),
        like(partners.slug, `%${search}%`),
        like(partners.contactEmail, `%${search}%`),
      ),
    )
  }
  if (status) conditions.push(eq(partners.status, status))
  if (clientTypeId) conditions.push(eq(partners.clientTypeId, clientTypeId))

  const where = conditions.length > 0 ? and(...conditions) : undefined

  const [totalRow] = await db.select({ total: count() }).from(partners).where(where)

  const rows = await db
    .select({
      ...getTableColumns(partners),
      channelName: channels.name,
      clientTypeName: clientTypes.name,
      clientTypeDescription: clientTypes.description,
      defaultWarehouseName: warehouses.name,
      userCount: sql<number>`count(${user.id})`,
    })
    .from(partners)
    .innerJoin(channels, eq(channels.id, partners.channelId))
    .innerJoin(clientTypes, eq(clientTypes.id, partners.clientTypeId))
    .innerJoin(warehouses, eq(warehouses.id, partners.defaultWarehouseId))
    .leftJoin(user, and(eq(user.partnerId, partners.id), notLike(user.email, HIDDEN_USER_EMAIL)))
    .where(where)
    .groupBy(partners.id)
    .orderBy(desc(partners.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize)

  const total = Number(totalRow?.total ?? 0)

  return c.json({
    data: rows.map(serializePartner),
    meta: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  })
})

partnerRoutes.get('/options', async (c) => {
  const rows = await c
    .get('db')
    .select({
      id: partners.id,
      name: partners.name,
      clientTypeId: partners.clientTypeId,
      clientTypeName: clientTypes.name,
      currency: partners.currency,
      channelId: partners.channelId,
      channelName: channels.name,
      defaultWarehouseId: partners.defaultWarehouseId,
      defaultWarehouseName: warehouses.name,
      contactPhone: partners.contactPhone,
    })
    .from(partners)
    .innerJoin(channels, eq(channels.id, partners.channelId))
    .innerJoin(clientTypes, eq(clientTypes.id, partners.clientTypeId))
    .innerJoin(warehouses, eq(warehouses.id, partners.defaultWarehouseId))
    .where(eq(partners.status, 'active'))
    .orderBy(partners.name)

  return c.json({ data: rows })
})

partnerRoutes.get('/:id', async (c) => {
  const partner = await findPartner(c.get('db'), c.req.param('id'))

  if (!partner) {
    throw notFound('No encontramos este cliente.')
  }

  return c.json({ data: partner })
})

partnerRoutes.post('/', jsonBody(createPartnerSchema), async (c) => {
  const body = c.req.valid('json')
  const db = c.get('db')
  const id = newId()
  const slug = await uniqueSlug(db, body.name)
  const channel = await findChannel(db, body.channelId)
  const clientType = await findClientType(db, body.clientTypeId)
  const documentId = normalizeDocumentId(body.documentId)
  const defaultWarehouse = await resolveWarehouse(db, body.defaultWarehouseId)

  if (!channel) throw badRequest('El canal de precios seleccionado no existe.')
  if (!clientType) throw badRequest('El tipo de cliente seleccionado no existe.')
  assertChannelMatches(channel, body.currency)

  if (clientType.id === 'empleado' && !documentId) {
    throw badRequest('La cédula es obligatoria para los clientes de tipo empleado.')
  }
  if (clientType.id === 'evento') await assertSingleEventClient(db)
  await assertUniqueEmployeeDocument(db, documentId)

  await db.insert(partners).values({
    id,
    name: body.name,
    alias: nullable(body.alias),
    rif: normalizeRif(body.rif),
    documentId,
    slug,
    clientTypeId: clientType.id,
    currency: body.currency,
    channelId: body.channelId,
    defaultWarehouseId: defaultWarehouse.id,
    status: 'active',
    contactName: nullable(body.contactName),
    contactPhone: nullable(body.contactPhone),
    contactEmail: nullable(body.contactEmail),
    notes: nullable(body.notes),
  })

  const created = await findPartner(db, id)

  await writeAudit(c, {
    action: 'partners.create',
    entityType: 'partner',
    entityId: id,
    partnerId: id,
    description: `Creó el cliente ${body.name} (${clientType.name}).`,
    metadata: {
      clientTypeId: clientType.id,
      currency: body.currency,
      defaultWarehouseId: defaultWarehouse.id,
      defaultWarehouseName: defaultWarehouse.name,
    },
  })

  return c.json({ data: created }, 201)
})

partnerRoutes.patch('/:id', jsonBody(updatePartnerSchema), async (c) => {
  const id = c.req.param('id')
  const body = c.req.valid('json')
  const db = c.get('db')
  const [existing] = await db
    .select({
      id: partners.id,
      name: partners.name,
      status: partners.status,
      currency: partners.currency,
      channelId: partners.channelId,
      clientTypeId: partners.clientTypeId,
      documentId: partners.documentId,
      defaultWarehouseId: partners.defaultWarehouseId,
    })
    .from(partners)
    .where(eq(partners.id, id))
    .limit(1)

  if (!existing) {
    throw notFound('No encontramos este cliente.')
  }

  const nextCurrency = body.currency ?? existing.currency
  const nextChannelId = body.channelId ?? existing.channelId
  const nextClientTypeId = body.clientTypeId ?? existing.clientTypeId
  const nextDocumentId =
    body.documentId !== undefined ? normalizeDocumentId(body.documentId) : existing.documentId
  const clientType = await findClientType(db, nextClientTypeId)

  if (!clientType) throw badRequest('El tipo de cliente seleccionado no existe.')
  if (clientType.id === 'empleado' && !nextDocumentId) {
    throw badRequest('La cédula es obligatoria para los clientes de tipo empleado.')
  }
  if (clientType.id === 'evento' && existing.clientTypeId !== 'evento') {
    await assertSingleEventClient(db, id)
  }
  if (
    clientType.id === 'empleado' &&
    (nextDocumentId !== existing.documentId || existing.clientTypeId !== 'empleado')
  ) {
    await assertUniqueEmployeeDocument(db, nextDocumentId, id)
  }

  const patch: Partial<typeof partners.$inferInsert> = {
    updatedAt: new Date(),
  }

  if (body.name !== undefined) patch.name = body.name
  if (body.alias !== undefined) patch.alias = nullable(body.alias)
  if (body.rif !== undefined) patch.rif = normalizeRif(body.rif)
  if (body.documentId !== undefined) patch.documentId = nextDocumentId
  if (body.clientTypeId !== undefined) patch.clientTypeId = body.clientTypeId
  if (body.currency !== undefined) patch.currency = body.currency
  if (body.channelId !== undefined) patch.channelId = body.channelId
  if (body.defaultWarehouseId !== undefined) {
    const warehouse = await resolveWarehouse(db, body.defaultWarehouseId)
    patch.defaultWarehouseId = warehouse.id
  }
  if (body.status !== undefined) patch.status = body.status
  if (body.contactName !== undefined) patch.contactName = nullable(body.contactName)
  if (body.contactPhone !== undefined) patch.contactPhone = nullable(body.contactPhone)
  if (body.contactEmail !== undefined) patch.contactEmail = nullable(body.contactEmail)
  if (body.notes !== undefined) patch.notes = nullable(body.notes)

  if (nextCurrency !== existing.currency || nextChannelId !== existing.channelId) {
    const channel = await findChannel(db, nextChannelId)

    if (!channel) throw badRequest('El canal de precios seleccionado no existe.')
    assertChannelMatches(channel, nextCurrency)
  }

  await db.update(partners).set(patch).where(eq(partners.id, id))

  const employeeAccessInvalidated =
    nextClientTypeId !== 'empleado' ||
    body.status === 'inactive' ||
    nextCurrency !== existing.currency ||
    nextChannelId !== existing.channelId ||
    (body.documentId !== undefined && nextDocumentId !== existing.documentId)

  if (employeeAccessInvalidated) {
    await db.delete(employeeAccessSessions).where(eq(employeeAccessSessions.partnerId, id))
  }

  if (body.name !== undefined && body.name !== existing.name) {
    await db
      .update(user)
      .set({ name: body.name, updatedAt: new Date() })
      .where(and(eq(user.partnerId, id), like(user.email, HIDDEN_USER_EMAIL)))
  }

  if (body.status && body.status !== existing.status) {
    const partnerUsers = await db.select({ id: user.id }).from(user).where(eq(user.partnerId, id))

    if (body.status === 'inactive') {
      if (partnerUsers.length > 0) {
        await db
          .update(user)
          .set({
            banned: true,
            banReason: PARTNER_INACTIVE_REASON,
            banExpires: null,
            updatedAt: new Date(),
          })
          .where(and(eq(user.partnerId, id), eq(user.banned, false)))

        await db.delete(sessionTable).where(
          inArray(
            sessionTable.userId,
            partnerUsers.map((row) => row.id),
          ),
        )
      }
    } else {
      await db
        .update(user)
        .set({
          banned: false,
          banReason: null,
          banExpires: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(user.partnerId, id),
            eq(user.banned, true),
            inArray(user.banReason, [PARTNER_INACTIVE_REASON, LEGACY_PARTNER_INACTIVE_REASON]),
          ),
        )
    }
  }

  await writeAudit(c, {
    action: 'partners.update',
    entityType: 'partner',
    entityId: id,
    partnerId: id,
    description: `Actualizó el cliente ${body.name ?? existing.name}.`,
    metadata: body,
  })

  return c.json({ data: await findPartner(db, id) })
})
