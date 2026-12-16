import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { and, eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/sql-js'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { MiddlewareHandler } from 'hono'
import initSqlJs, { type Database } from 'sql.js'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as schema from '../db/schema'
import { scopeDb, type TenantScope } from '../db/tenancy'
import type { AppEnv, AuthSession } from '../env'
import { toBusinessDate } from '../lib/dates'
import { AppError } from '../lib/errors'
import { errorBody } from '../lib/http'
import { inventoryRoutes } from './inventory'
import { salesRoutes } from './sales'

const migrationsDir = fileURLToPath(new URL('../../migrations/', import.meta.url))
const require = createRequire(import.meta.url)
const wasmPath = join(dirname(require.resolve('sql.js')), 'sql-wasm.wasm')

const ADMIN_ID = 'inventory-admin'
const PARTNER_USER_ID = 'inventory-partner-user'
const WAREHOUSE_ID = 'wh-principal'
const SECONDARY_WAREHOUSE_ID = 'inventory-secondary'
const PARTNER_ID = 'inventory-partner'
const CHANNEL_ID = 'inventory-channel'
const ARTICLE_ID = 'inventory-article'
const PROMO_ID = 'inventory-promo'
const COMPONENT_A = 'inventory-component-a'
const COMPONENT_B = 'inventory-component-b'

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
      id: 'inventory-session',
      token: 'inventory-token',
      userId: ADMIN_ID,
      expiresAt: new Date(Date.now() + 60_000),
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    user: {
      id: ADMIN_ID,
      name: 'Admin de inventario',
      email: 'inventory@example.test',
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
      id: 'inventory-partner-session',
      token: 'inventory-partner-token',
      userId: PARTNER_USER_ID,
      expiresAt: new Date(Date.now() + 60_000),
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    user: {
      id: PARTNER_USER_ID,
      name: 'Vendedor del cliente',
      email: 'vendedor@example.test',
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

function stockOf(productId: string, warehouseId = WAREHOUSE_ID) {
  const [row] = db
    .select()
    .from(schema.inventoryStock)
    .where(
      and(
        eq(schema.inventoryStock.warehouseId, warehouseId),
        eq(schema.inventoryStock.productId, productId),
      ),
    )
    .all()
  return row ? Number(row.quantity) : 0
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

  // sql.js no implementa batch() como D1; lo emulamos secuencialmente para
  // probar las rutas que escriben venta + inventario en un solo batch.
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
      name: 'Admin de inventario',
      email: 'inventory@example.test',
      emailVerified: true,
      role: 'admin',
      moduleAccess: '[]',
    })
    .run()

  db.insert(schema.channels)
    .values({ id: CHANNEL_ID, name: 'Canal inventario', currency: 'USD', status: 'active' })
    .run()

  db.insert(schema.warehouses)
    .values({
      id: SECONDARY_WAREHOUSE_ID,
      name: 'Almacén secundario',
      code: 'SEC',
      status: 'active',
      isDefault: false,
    })
    .run()

  db.insert(schema.partners)
    .values({
      id: PARTNER_ID,
      name: 'Cliente inventario',
      slug: 'cliente-inventario',
      clientTypeId: 'comercial',
      currency: 'USD',
      channelId: CHANNEL_ID,
    })
    .run()

  db.insert(schema.user)
    .values({
      id: PARTNER_USER_ID,
      name: 'Vendedor del cliente',
      email: 'vendedor@example.test',
      emailVerified: true,
      role: 'partner_admin',
      partnerId: PARTNER_ID,
      moduleAccess: '[]',
    })
    .run()

  db.insert(schema.products)
    .values([
      {
        id: ARTICLE_ID,
        sku: 'INV-ART-1',
        name: 'Artículo suelto',
        type: 'article',
        status: 'active',
        trackInventory: true,
      },
      {
        id: PROMO_ID,
        sku: 'INV-PROMO-1',
        name: 'Promoción 2x1',
        type: 'promotion',
        status: 'active',
        trackInventory: false,
      },
      {
        id: COMPONENT_A,
        sku: 'INV-COMP-A',
        name: 'Componente A',
        type: 'article',
        status: 'active',
        trackInventory: true,
      },
      {
        id: COMPONENT_B,
        sku: 'INV-COMP-B',
        name: 'Componente B',
        type: 'article',
        status: 'active',
        trackInventory: true,
      },
    ])
    .run()

  db.insert(schema.channelPrices)
    .values([
      { id: 'cp-article', channelId: CHANNEL_ID, productId: ARTICLE_ID, price: 10 },
      { id: 'cp-promo', channelId: CHANNEL_ID, productId: PROMO_ID, price: 25 },
    ])
    .run()

  db.insert(schema.productComponents)
    .values([
      {
        id: 'pc-a',
        productId: PROMO_ID,
        componentProductId: COMPONENT_A,
        quantity: 2,
      },
      {
        id: 'pc-b',
        productId: PROMO_ID,
        componentProductId: COMPONENT_B,
        quantity: 1,
      },
    ])
    .run()

  db.insert(schema.exchangeRates)
    .values({
      id: 'rate-inventory',
      date: toBusinessDate(new Date()),
      usdRate: 36.5,
      eurRate: 42,
      source: 'bcv',
      rawUsd: '36,50',
      rawEur: '42,00',
      scrapedAt: new Date(),
    })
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

  app.use('/api/inventory/*', middleware)
  app.use('/api/inventory', middleware)
  app.route('/api/inventory', inventoryRoutes)

  app.use('/api/sales/*', middleware)
  app.use('/api/sales', middleware)
  app.route('/api/sales', salesRoutes)
})

beforeEach(() => {
  activeSession = adminSession()
  activeScope = { kind: 'admin' }
  db.delete(schema.inventoryMovements).run()
  db.delete(schema.inventoryStock).run()
  db.delete(schema.salePayments).run()
  db.delete(schema.saleItems).run()
  db.delete(schema.sales).run()
  db.delete(schema.auditLogs).run()
})

describe('inventario y ventas', () => {
  it('descuenta el artículo y los componentes de la promoción, y revierte al anular', async () => {
    const entry = await jsonRequest('/api/inventory/entries', 'POST', {
      warehouseId: WAREHOUSE_ID,
      items: [
        { productId: ARTICLE_ID, quantity: 10 },
        { productId: COMPONENT_A, quantity: 20 },
        { productId: COMPONENT_B, quantity: 5 },
      ],
    })
    expect(entry.status).toBe(201)

    expect(stockOf(ARTICLE_ID)).toBe(10)
    expect(stockOf(COMPONENT_A)).toBe(20)
    expect(stockOf(COMPONENT_B)).toBe(5)

    const saleResponse = await jsonRequest('/api/sales', 'POST', {
      partnerId: PARTNER_ID,
      warehouseId: WAREHOUSE_ID,
      sellerId: ADMIN_ID,
      items: [
        { productId: ARTICLE_ID, quantity: 2 },
        { productId: PROMO_ID, quantity: 3 },
      ],
      payment: { currency: 'USD', method: 'cash' },
    })

    expect(saleResponse.status).toBe(201)
    const saleBody = (await saleResponse.json()) as {
      data: { id: string; sellerName: string; warehouseName: string | null; inventory: unknown[] }
    }

    expect(saleBody.data.sellerName).toBe('Admin de inventario')
    expect(saleBody.data.warehouseName).toBe('Almacen principal')
    expect(saleBody.data.inventory).toHaveLength(3)

    expect(stockOf(ARTICLE_ID)).toBe(8)
    expect(stockOf(COMPONENT_A)).toBe(14)
    expect(stockOf(COMPONENT_B)).toBe(2)

    const cancel = await jsonRequest(`/api/sales/${saleBody.data.id}/cancel`, 'POST', {
      reason: 'Prueba',
    })
    expect(cancel.status).toBe(200)

    expect(stockOf(ARTICLE_ID)).toBe(10)
    expect(stockOf(COMPONENT_A)).toBe(20)
    expect(stockOf(COMPONENT_B)).toBe(5)

    const movements = db
      .select()
      .from(schema.inventoryMovements)
      .all()
      .filter((movement) => movement.referenceId === saleBody.data.id)

    expect(movements.filter((movement) => movement.type === 'sale')).toHaveLength(3)
    expect(movements.filter((movement) => movement.type === 'sale_cancel')).toHaveLength(3)
  })

  it('permite que un usuario del cliente venda y quede registrado como vendedor', async () => {
    await jsonRequest('/api/inventory/entries', 'POST', {
      warehouseId: WAREHOUSE_ID,
      items: [{ productId: ARTICLE_ID, quantity: 10 }],
    })

    activeSession = partnerSession()
    activeScope = { kind: 'partner', partnerId: PARTNER_ID }

    // Sin warehouseId: el servidor usa el almacén por defecto del cliente
    // (PRINCIPAL), que en esta prueba tiene stock cargado.
    const response = await jsonRequest('/api/sales', 'POST', {
      items: [{ productId: ARTICLE_ID, quantity: 1 }],
      payment: { currency: 'USD', method: 'cash' },
    })

    expect(response.status).toBe(201)
    const body = (await response.json()) as { data: { sellerName: string } }
    expect(body.data.sellerName).toBe('Vendedor del cliente')
    expect(stockOf(ARTICLE_ID)).toBe(9)

    const movements = db.select().from(schema.inventoryMovements).all()
    expect(movements.some((movement) => movement.type === 'sale')).toBe(true)
  })

  it('bloquea la venta en un almacén normal cuando no hay stock suficiente', async () => {
    await jsonRequest('/api/inventory/entries', 'POST', {
      warehouseId: SECONDARY_WAREHOUSE_ID,
      items: [{ productId: ARTICLE_ID, quantity: 1 }],
    })

    const response = await jsonRequest('/api/sales', 'POST', {
      partnerId: PARTNER_ID,
      warehouseId: SECONDARY_WAREHOUSE_ID,
      items: [{ productId: ARTICLE_ID, quantity: 5 }],
      payment: { currency: 'USD', method: 'cash' },
    })

    expect(response.status).toBe(409)
    const body = (await response.json()) as { error: { code: string; details?: unknown } }
    expect(body.error.code).toBe('INSUFFICIENT_STOCK')
    expect(stockOf(ARTICLE_ID, SECONDARY_WAREHOUSE_ID)).toBe(1)
  })

  it('permite vender desde el almacén principal aunque no tenga stock cargado', async () => {
    expect(stockOf(ARTICLE_ID)).toBe(0)

    const response = await jsonRequest('/api/sales', 'POST', {
      partnerId: PARTNER_ID,
      warehouseId: WAREHOUSE_ID,
      items: [{ productId: ARTICLE_ID, quantity: 5 }],
      payment: { currency: 'USD', method: 'cash' },
    })

    expect(response.status).toBe(201)
    expect(stockOf(ARTICLE_ID)).toBe(-5)

    const [movement] = db
      .select()
      .from(schema.inventoryMovements)
      .where(
        and(
          eq(schema.inventoryMovements.type, 'sale'),
          eq(schema.inventoryMovements.productId, ARTICLE_ID),
        ),
      )
      .all()
    expect(Number(movement?.quantity)).toBe(-5)
    expect(Number(movement?.balanceAfter)).toBe(-5)
  })
})
