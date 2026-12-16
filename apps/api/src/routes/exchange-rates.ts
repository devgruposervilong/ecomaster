import { and, count, desc, eq, gte, lte, ne, type SQL } from 'drizzle-orm'
import { Hono } from 'hono'
import {
  createExchangeRateSchema,
  listExchangeRatesQuerySchema,
  updateExchangeRateSchema,
  type ExchangeRate,
} from '@ecomaster/shared'
import { exchangeRates } from '../db/schema'
import type { AppEnv } from '../env'
import { requireAdmin } from '../auth/middleware'
import { writeAudit } from '../lib/audit'
import { conflict, notFound } from '../lib/errors'
import { newId } from '../lib/ids'
import { jsonBody, queryParams } from '../lib/validation'

export const exchangeRateRoutes = new Hono<AppEnv>()

type ExchangeRateRecord = typeof exchangeRates.$inferSelect

// Las tasas son globales y afectan a todas las ventas: solo el administrador
// puede crearlas, editarlas o eliminarlas.
exchangeRateRoutes.use('*', requireAdmin)

/** Conserva una representación legible de la tasa, como la publica el BCV. */
function rawRate(value: number) {
  return String(value).replace('.', ',')
}

function serializeRate(row: ExchangeRateRecord): ExchangeRate {
  return {
    id: row.id,
    date: row.date,
    usdRate: Number(row.usdRate),
    eurRate: Number(row.eurRate),
    source: row.source,
    rawUsd: row.rawUsd,
    rawEur: row.rawEur,
    scrapedAt: row.scrapedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

async function findRate(db: AppEnv['Variables']['db'], id: string) {
  const [row] = await db.select().from(exchangeRates).where(eq(exchangeRates.id, id)).limit(1)
  return row ?? null
}

async function assertDateAvailable(
  db: AppEnv['Variables']['db'],
  date: string,
  excludeId?: string,
) {
  const [row] = await db
    .select({ id: exchangeRates.id })
    .from(exchangeRates)
    .where(
      and(
        eq(exchangeRates.source, 'bcv'),
        eq(exchangeRates.date, date),
        excludeId ? ne(exchangeRates.id, excludeId) : undefined,
      ),
    )
    .limit(1)

  if (row) {
    throw conflict(`Ya existe una tasa BCV registrada para el ${date}.`)
  }
}

exchangeRateRoutes.get('/', queryParams(listExchangeRatesQuerySchema), async (c) => {
  const { from, to, page, pageSize } = c.req.valid('query')
  const db = c.get('db')
  const conditions: SQL[] = []

  if (from) conditions.push(gte(exchangeRates.date, from))
  if (to) conditions.push(lte(exchangeRates.date, to))

  const where = conditions.length > 0 ? and(...conditions) : undefined
  const [totalRow] = await db.select({ total: count() }).from(exchangeRates).where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select()
    .from(exchangeRates)
    .where(where)
    .orderBy(desc(exchangeRates.date))
    .limit(pageSize)
    .offset((page - 1) * pageSize)

  return c.json({
    data: rows.map(serializeRate),
    meta: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  })
})

exchangeRateRoutes.get('/:id', async (c) => {
  const row = await findRate(c.get('db'), c.req.param('id'))

  if (!row) throw notFound('No encontramos esta tasa.')

  return c.json({ data: serializeRate(row) })
})

exchangeRateRoutes.post('/', jsonBody(createExchangeRateSchema), async (c) => {
  const db = c.get('db')
  const body = c.req.valid('json')

  await assertDateAvailable(db, body.date)

  const id = newId()
  const now = new Date()

  await db.insert(exchangeRates).values({
    id,
    date: body.date,
    usdRate: body.usdRate,
    eurRate: body.eurRate,
    source: 'bcv',
    rawUsd: rawRate(body.usdRate),
    rawEur: rawRate(body.eurRate),
    scrapedAt: now,
  })

  await writeAudit(c, {
    action: 'exchange_rate.create',
    entityType: 'exchange_rate',
    entityId: id,
    partnerId: null,
    description: `Registró la tasa BCV del ${body.date}.`,
    metadata: { date: body.date, usdRate: body.usdRate, eurRate: body.eurRate },
  })

  const row = await findRate(db, id)
  if (!row) throw notFound('No encontramos la tasa recién creada.')

  return c.json({ data: serializeRate(row) }, 201)
})

exchangeRateRoutes.patch('/:id', jsonBody(updateExchangeRateSchema), async (c) => {
  const id = c.req.param('id')
  const body = c.req.valid('json')
  const db = c.get('db')
  const existing = await findRate(db, id)

  if (!existing) throw notFound('No encontramos esta tasa.')

  if (body.date !== undefined && body.date !== existing.date) {
    await assertDateAvailable(db, body.date, id)
  }

  const patch: Partial<typeof exchangeRates.$inferInsert> = { updatedAt: new Date() }
  if (body.date !== undefined) patch.date = body.date
  if (body.usdRate !== undefined) {
    patch.usdRate = body.usdRate
    patch.rawUsd = rawRate(body.usdRate)
  }
  if (body.eurRate !== undefined) {
    patch.eurRate = body.eurRate
    patch.rawEur = rawRate(body.eurRate)
  }

  await db.update(exchangeRates).set(patch).where(eq(exchangeRates.id, id))

  await writeAudit(c, {
    action: 'exchange_rate.update',
    entityType: 'exchange_rate',
    entityId: id,
    partnerId: null,
    description: `Actualizó la tasa BCV del ${body.date ?? existing.date}.`,
    metadata: body,
  })

  const row = await findRate(db, id)
  if (!row) throw notFound('No encontramos esta tasa.')

  return c.json({ data: serializeRate(row) })
})

exchangeRateRoutes.delete('/:id', async (c) => {
  const id = c.req.param('id')
  const db = c.get('db')
  const existing = await findRate(db, id)

  if (!existing) throw notFound('No encontramos esta tasa.')

  await db.delete(exchangeRates).where(eq(exchangeRates.id, id))

  await writeAudit(c, {
    action: 'exchange_rate.delete',
    entityType: 'exchange_rate',
    entityId: id,
    partnerId: null,
    description: `Eliminó la tasa BCV del ${existing.date}.`,
    metadata: { date: existing.date, usdRate: existing.usdRate, eurRate: existing.eurRate },
  })

  return c.json({ data: { id } })
})
