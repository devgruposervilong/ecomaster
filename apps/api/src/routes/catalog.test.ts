import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/sql-js'
import { Hono } from 'hono'
import type { MiddlewareHandler } from 'hono'
import { HTTPException } from 'hono/http-exception'
import initSqlJs, { type Database } from 'sql.js'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as schema from '../db/schema'
import { scopeDb, type TenantScope } from '../db/tenancy'
import type { AppEnv, AuthSession } from '../env'
import { AppError } from '../lib/errors'
import { errorBody } from '../lib/http'
import { catalogRoutes } from './catalog'

const migrationsDir = fileURLToPath(new URL('../../migrations/', import.meta.url))
const require = createRequire(import.meta.url)
const wasmPath = join(dirname(require.resolve('sql.js')), 'sql-wasm.wasm')

const ADMIN_ID = 'catalog-admin'
const PARTNER_USER_ID = 'catalog-partner-user'
const PARTNER_ID = 'catalog-partner'
const CHANNEL_ID = 'catalog-test-channel'
const PRODUCT_ONE = 'catalog-product-one'
const PRODUCT_TWO = 'catalog-product-two'
const PRODUCT_THREE = 'catalog-product-three'
const PRODUCT_FOUR = 'catalog-product-four'

let db: ReturnType<typeof drizzle<typeof schema>>
let app: Hono<AppEnv>
let activeSession: AuthSession
let activeScope: TenantScope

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

function adminSession(): AuthSession {
  return {
    session: {
      id: 'catalog-session',
      token: 'catalog-token',
      userId: ADMIN_ID,
      expiresAt: new Date(Date.now() + 60_000),
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    user: {
      id: ADMIN_ID,
      name: 'Admin de catálogo',
      email: 'admin@catalog.test',
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      role: 'admin',
      partnerId: null,
      moduleAccess: '[]',
    },
  }
}

function partnerSession(): AuthSession {
  return {
    session: {
      id: 'catalog-partner-session',
      token: 'catalog-partner-token',
      userId: PARTNER_USER_ID,
      expiresAt: new Date(Date.now() + 60_000),
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    user: {
      id: PARTNER_USER_ID,
      name: 'Cliente de catálogo',
      email: 'partner@catalog.test',
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      role: 'partner_admin',
      partnerId: PARTNER_ID,
      moduleAccess: '[]',
    },
  }
}

function request(path: string, init: RequestInit = {}) {
  return app.request(path, init, {} as AppEnv['Bindings'])
}

function jsonRequest(path: string, method: string, body: unknown) {
  return request(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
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

  // sql.js no implementa batch() como D1; lo emulamos secuencialmente.
  ;(
    db as unknown as {
      batch: (queries: Array<{ run: () => Promise<unknown> }>) => Promise<unknown[]>
    }
  ).batch = async (queries) => {
    const results: unknown[] = []
    for (const query of queries) {
      results.push(await query.run())
    }
    return results
  }

  db.insert(schema.user)
    .values({
      id: ADMIN_ID,
      name: 'Admin de catálogo',
      email: 'admin@catalog.test',
      emailVerified: true,
      role: 'admin',
      moduleAccess: '[]',
    })
    .run()

  db.insert(schema.channels)
    .values({
      id: CHANNEL_ID,
      name: 'Canal catálogo',
      currency: 'USD',
      status: 'active',
    })
    .run()

  db.insert(schema.partners)
    .values({
      id: PARTNER_ID,
      name: 'Cliente catálogo',
      slug: 'cliente-catalogo',
      clientTypeId: 'comercial',
      currency: 'USD',
      channelId: CHANNEL_ID,
    })
    .run()

  db.insert(schema.user)
    .values({
      id: PARTNER_USER_ID,
      name: 'Cliente de catálogo',
      email: 'partner@catalog.test',
      emailVerified: true,
      role: 'partner_admin',
      partnerId: PARTNER_ID,
      moduleAccess: '[]',
    })
    .run()

  db.insert(schema.categories)
    .values([
      { id: 'catalog-cat-drinks', name: 'Bebidas' },
      { id: 'catalog-cat-food', name: 'Alimentos' },
    ])
    .run()

  db.insert(schema.products)
    .values([
      {
        id: PRODUCT_ONE,
        sku: 'SKU-1',
        barcode: '7590000000001',
        name: 'Agua mineral',
        type: 'article',
        ivaEnabled: true,
        status: 'active',
        trackInventory: true,
      },
      {
        id: PRODUCT_TWO,
        sku: 'SKU-2',
        barcode: null,
        name: 'Pan artesanal',
        type: 'article',
        ivaEnabled: false,
        status: 'active',
        trackInventory: true,
      },
      {
        id: PRODUCT_THREE,
        sku: 'SKU-3',
        barcode: '7590000000003',
        name: 'Servicio de entrega',
        type: 'service',
        ivaEnabled: true,
        status: 'inactive',
        trackInventory: false,
      },
      {
        id: PRODUCT_FOUR,
        sku: 'SKU-4',
        barcode: null,
        name: 'Zapato deportivo',
        type: 'article',
        ivaEnabled: false,
        status: 'active',
        trackInventory: false,
      },
    ])
    .run()

  db.insert(schema.productCategories)
    .values([
      {
        id: 'catalog-pc-1',
        productId: PRODUCT_ONE,
        categoryId: 'catalog-cat-food',
        position: 0,
      },
      {
        id: 'catalog-pc-2',
        productId: PRODUCT_ONE,
        categoryId: 'catalog-cat-drinks',
        position: 1,
      },
      {
        id: 'catalog-pc-3',
        productId: PRODUCT_TWO,
        categoryId: 'catalog-cat-food',
        position: 0,
      },
    ])
    .run()

  activeSession = adminSession()
  activeScope = { kind: 'admin' }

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

  const middleware: MiddlewareHandler<AppEnv> = async (c, next) => {
    c.set('db', scopeDb(db, activeScope) as unknown as AppEnv['Variables']['db'])
    c.set('session', activeSession)
    c.set('tenantScope', activeScope)
    await next()
  }

  app.use('/api/catalog/*', middleware)
  app.use('/api/catalog', middleware)
  app.route('/api/catalog', catalogRoutes)
})

beforeEach(() => {
  activeSession = adminSession()
  activeScope = { kind: 'admin' }
  db.delete(schema.auditLogs).run()
  db.delete(schema.priceHistory).run()
  db.delete(schema.channelPrices).run()
  db.insert(schema.channelPrices)
    .values({
      id: 'catalog-cp-one',
      channelId: CHANNEL_ID,
      productId: PRODUCT_ONE,
      price: 10,
      status: 'active',
      position: 0,
    })
    .run()
})

afterEach(() => {
  activeSession = adminSession()
  activeScope = { kind: 'admin' }
})

describe('catálogo', () => {
  it('devuelve todos los productos creados con sus categorías para la hoja Catálogo', async () => {
    const response = await request('/api/catalog/products/all')

    expect(response.status).toBe(200)
    const json = (await response.json()) as {
      data: Array<{
        sku: string
        status: string
        unit: string
        categories: Array<{ name: string }>
      }>
    }
    expect(json.data.map((product) => product.sku)).toEqual([
      'SKU-1',
      'SKU-2',
      'SKU-3',
      'SKU-4',
    ])
    expect(json.data.find((product) => product.sku === 'SKU-1')?.categories.map((c) => c.name)).toEqual([
      'Alimentos',
      'Bebidas',
    ])
    expect(json.data.find((product) => product.sku === 'SKU-3')?.status).toBe('inactive')
    expect(json.data.find((product) => product.sku === 'SKU-1')?.unit).toBe('UND')
  })

  it('guarda y actualiza la unidad de medida del producto', async () => {
    const created = await jsonRequest('/api/catalog/products', 'POST', {
      sku: 'SKU-CAJ',
      name: 'Caja de producto de prueba',
      unit: 'CAJ',
    })
    expect(created.status).toBe(201)
    const createdJson = (await created.json()) as {
      data: { id: string; unit: string }
    }
    expect(createdJson.data.unit).toBe('CAJ')

    try {
      const updated = await jsonRequest(
        `/api/catalog/products/${createdJson.data.id}`,
        'PATCH',
        { unit: 'UND' },
      )
      expect(updated.status).toBe(200)
      const updatedJson = (await updated.json()) as { data: { unit: string } }
      expect(updatedJson.data.unit).toBe('UND')
    } finally {
      db.delete(schema.products).where(eq(schema.products.id, createdJson.data.id)).run()
    }
  })

  it('activa el IVA por defecto al crear un producto sin indicarlo', async () => {
    const created = await jsonRequest('/api/catalog/products', 'POST', {
      sku: 'SKU-IVA',
      name: 'Producto con IVA por defecto',
    })
    expect(created.status).toBe(201)
    const createdJson = (await created.json()) as {
      data: { id: string; ivaEnabled: boolean }
    }
    expect(createdJson.data.ivaEnabled).toBe(true)

    try {
      const stored = db
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, createdJson.data.id))
        .get()
      expect(stored?.ivaEnabled).toBe(true)
    } finally {
      db.delete(schema.products).where(eq(schema.products.id, createdJson.data.id)).run()
    }
  })

  it('limita la hoja Catálogo a los productos disponibles del canal para un cliente', async () => {
    activeSession = partnerSession()
    activeScope = { kind: 'partner', partnerId: PARTNER_ID }

    const response = await request('/api/catalog/products/all')

    expect(response.status).toBe(200)
    const json = (await response.json()) as { data: Array<{ sku: string }> }
    expect(json.data.map((product) => product.sku)).toEqual(['SKU-1'])
  })

  it('rechaza la carga completa sin aplicar cambios si alguna fila tiene error', async () => {
    const items = [
      { row: 2, sku: 'SKU-1', price: 12 },
      { row: 3, sku: 'SKU-2', price: 20 },
      { row: 4, sku: 'SKU-INEXISTENTE', price: 5 },
    ]

    const preview = await jsonRequest(`/api/catalog/channels/${CHANNEL_ID}/prices/import`, 'POST', {
      items,
      dryRun: true,
    })
    expect(preview.status).toBe(200)
    const previewJson = (await preview.json()) as {
      data: { summary: { create: number; update: number; errors: number } }
    }
    expect(previewJson.data.summary).toMatchObject({ create: 1, update: 1, errors: 1 })

    const apply = await jsonRequest(`/api/catalog/channels/${CHANNEL_ID}/prices/import`, 'POST', {
      items,
      dryRun: false,
      fileName: 'precios.xlsx',
    })

    expect(apply.status).toBe(400)
    const applyJson = (await apply.json()) as {
      error: { code: string; message: string; details?: { summary?: { errors: number } } }
    }
    expect(applyJson.error.code).toBe('IMPORT_HAS_ERRORS')
    expect(applyJson.error.message).toContain('No se aplicó ningún cambio')
    expect(applyJson.error.details?.summary?.errors).toBe(1)

    const prices = db.select().from(schema.channelPrices).all()
    expect(prices).toHaveLength(1)
    expect(Number(prices[0]?.price)).toBe(10)
    expect(db.select().from(schema.priceHistory).all()).toHaveLength(0)
    expect(db.select().from(schema.auditLogs).all()).toHaveLength(0)
  })

  it('aplica todos los cambios cuando el archivo está completo y sin errores', async () => {
    const response = await jsonRequest(
      `/api/catalog/channels/${CHANNEL_ID}/prices/import`,
      'POST',
      {
        items: [
          { row: 2, sku: 'SKU-1', price: 12 },
          { row: 3, sku: 'SKU-2', price: 20 },
        ],
        dryRun: false,
        fileName: 'precios-ok.xlsx',
      },
    )

    expect(response.status).toBe(200)
    const json = (await response.json()) as {
      data: { summary: { create: number; update: number; errors: number } }
    }
    expect(json.data.summary).toMatchObject({ create: 1, update: 1, errors: 0 })

    const prices = db.select().from(schema.channelPrices).all()
    expect(prices).toHaveLength(2)
    const updated = prices.find((row) => row.productId === PRODUCT_ONE)
    expect(Number(updated?.price)).toBe(12)
    const created = prices.find((row) => row.productId === PRODUCT_TWO)
    expect(Number(created?.price)).toBe(20)
    expect(db.select().from(schema.priceHistory).all()).toHaveLength(2)
    expect(db.select().from(schema.auditLogs).all()).toHaveLength(1)
  })
})
