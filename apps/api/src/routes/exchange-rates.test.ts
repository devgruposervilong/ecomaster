import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/sql-js'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import initSqlJs, { type Database } from 'sql.js'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as schema from '../db/schema'
import { scopeDb } from '../db/tenancy'
import type { AppEnv, AuthSession } from '../env'
import { AppError } from '../lib/errors'
import { errorBody } from '../lib/http'
import { exchangeRateRoutes } from './exchange-rates'

const migrationsDir = fileURLToPath(new URL('../../migrations/', import.meta.url))
const require = createRequire(import.meta.url)
const wasmPath = join(dirname(require.resolve('sql.js')), 'sql-wasm.wasm')

const ADMIN_ID = 'exchange-rate-admin'

let db: ReturnType<typeof drizzle<typeof schema>>
let app: Hono<AppEnv>
let activeSession: AuthSession

function applyMigrations(database: Database) {
  const files = readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort()

  for (const file of files) {
    const text = readFileSync(join(migrationsDir, file), 'utf8')

    for (const statement of text.split('--> statement-breakpoint')) {
      const trimmed = statement.trim()
      if (trimmed) database.run(trimmed)
    }
  }

  database.run('PRAGMA foreign_keys = ON')
}

function adminSession(role: AuthSession['user']['role'] = 'admin'): AuthSession {
  return {
    session: {
      id: 'exchange-rate-session',
      token: 'exchange-rate-token',
      userId: ADMIN_ID,
      expiresAt: new Date(Date.now() + 60_000),
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    user: {
      id: ADMIN_ID,
      name: 'Admin de pruebas',
      email: 'admin@exchange-rate.test',
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      role,
      partnerId: null,
      moduleAccess: '[]',
    },
  }
}

function request(path: string, init: RequestInit = {}) {
  return app.request(path, init, {} as AppEnv['Bindings'])
}

beforeAll(async () => {
  const wasm = readFileSync(wasmPath)
  const wasmBinary = wasm.buffer.slice(
    wasm.byteOffset,
    wasm.byteOffset + wasm.byteLength,
  ) as ArrayBuffer
  const SQL = await initSqlJs({ wasmBinary })
  const sqlite = new SQL.Database()

  applyMigrations(sqlite)
  db = drizzle(sqlite, { schema })

  db.insert(schema.user)
    .values({
      id: ADMIN_ID,
      name: 'Admin de pruebas',
      email: 'admin@exchange-rate.test',
      emailVerified: true,
      role: 'admin',
      moduleAccess: '[]',
    })
    .run()

  activeSession = adminSession()

  app = new Hono<AppEnv>()
  app.onError((error, c) => {
    if (error instanceof AppError) {
      return c.json(errorBody(error.code, error.message, error.details), error.status)
    }

    if (error instanceof HTTPException) {
      return c.json(errorBody('HTTP_ERROR', error.message), error.status)
    }

    console.error(error)
    return c.json(errorBody('INTERNAL_ERROR', 'Error inesperado.'), 500)
  })

  app.use('/api/exchange-rates/*', async (c, next) => {
    c.set('db', scopeDb(db, { kind: 'admin' }) as unknown as AppEnv['Variables']['db'])
    c.set('session', activeSession)
    c.set('tenantScope', { kind: 'admin' })
    await next()
  })
  app.use('/api/exchange-rates', async (c, next) => {
    c.set('db', scopeDb(db, { kind: 'admin' }) as unknown as AppEnv['Variables']['db'])
    c.set('session', activeSession)
    c.set('tenantScope', { kind: 'admin' })
    await next()
  })
  app.route('/api/exchange-rates', exchangeRateRoutes)
})

beforeEach(() => {
  activeSession = adminSession()
  db.delete(schema.auditLogs).run()
  db.delete(schema.exchangeRates).run()
})

afterEach(() => {
  activeSession = adminSession()
})

describe('/api/exchange-rates', () => {
  it('crea una tasa aceptando coma decimal y conserva el valor crudo', async () => {
    const response = await request('/api/exchange-rates', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        date: '2026-12-01',
        usdRate: '848,5458',
        eurRate: '974.41908397',
      }),
    })
    const json = (await response.json()) as {
      data: {
        id: string
        date: string
        usdRate: number
        eurRate: number
        source: string
        rawUsd: string
      }
    }

    expect(response.status).toBe(201)
    expect(json.data).toMatchObject({
      date: '2026-12-01',
      usdRate: 848.5458,
      eurRate: 974.41908397,
      source: 'bcv',
      rawUsd: '848,5458',
    })
  })

  it('rechaza una fecha duplicada', async () => {
    const body = JSON.stringify({ date: '2026-12-02', usdRate: 100, eurRate: 110 })

    await request('/api/exchange-rates', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    })
    const response = await request('/api/exchange-rates', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    })

    expect(response.status).toBe(409)
  })

  it('lista, actualiza y elimina tasas', async () => {
    const created = await request('/api/exchange-rates', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ date: '2026-12-03', usdRate: 100, eurRate: 110 }),
    })
    const createdJson = (await created.json()) as { data: { id: string } }

    const list = await request('/api/exchange-rates?from=2026-12-01&to=2026-12-31')
    const listJson = (await list.json()) as {
      data: Array<{ date: string }>
      meta: { total: number }
    }
    expect(listJson.meta.total).toBe(1)
    expect(listJson.data[0]?.date).toBe('2026-12-03')

    const patched = await request(`/api/exchange-rates/${createdJson.data.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ usdRate: '101,25' }),
    })
    const patchedJson = (await patched.json()) as { data: { usdRate: number; rawUsd: string } }
    expect(patched.status).toBe(200)
    expect(patchedJson.data.usdRate).toBe(101.25)
    expect(patchedJson.data.rawUsd).toBe('101,25')

    const removed = await request(`/api/exchange-rates/${createdJson.data.id}`, {
      method: 'DELETE',
    })
    expect(removed.status).toBe(200)

    const after = await request('/api/exchange-rates')
    const afterJson = (await after.json()) as { meta: { total: number } }
    expect(afterJson.meta.total).toBe(0)
  })

  it('reserva la administración al rol admin', async () => {
    activeSession = adminSession('partner_admin')

    const response = await request('/api/exchange-rates')

    expect(response.status).toBe(403)
  })
})
