import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchBcvSnapshot, parseBcvDate, parseBcvHtml, parseBcvRate } from './bcv'

const BCV_HTML = `
<html>
  <body>
    <div id="euro" class="col-sm-12">
      <div class="field-content">
        <div class="row recuadrotsmc">
          <div class="col-sm-6 col-xs-6 centrado textp"><strong class="strong-tb"> 1.013,58588269</strong></div>
        </div>
      </div>
    </div>
    <div id="dolar" class="col-sm-12">
      <div class="field-content">
        <div class="row recuadrotsmc">
          <div class="col-sm-6 col-xs-6 centrado textp"><strong class="strong-tb">939,55810000</strong></div>
        </div>
      </div>
      <div class="pull-right dinpro center">
        Fecha Valor: <span property="dc:date" datatype="xsd:dateTime" content="2026-12-15T00:00:00-04:00" class="date-display-single">Martes, 15 Diciembre 2026</span>
      </div>
    </div>
  </body>
</html>
`

function waybackTimestamp(date: Date) {
  return date.toISOString().replace(/[-:T]/g, '').slice(0, 14)
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('parseBcvRate', () => {
  it('interpreta coma decimal y punto de miles', () => {
    expect(parseBcvRate('939,55810000')).toBe(939.5581)
    expect(parseBcvRate('1.013,58588269')).toBe(1013.58588269)
    expect(parseBcvRate('1,234.56')).toBe(1234.56)
  })

  it('rechaza valores que no son tasas', () => {
    expect(() => parseBcvRate('abc')).toThrowError(
      'La tasa publicada por el BCV no tiene un formato válido.',
    )
  })
})

describe('parseBcvDate', () => {
  it('extrae la fecha valor del formato ISO del BCV', () => {
    expect(parseBcvDate('2026-12-15T00:00:00-04:00')).toBe('2026-12-15')
  })
})

describe('parseBcvHtml', () => {
  it('extrae dólar, euro y fecha valor de la página del BCV', () => {
    expect(parseBcvHtml(BCV_HTML)).toEqual({
      date: '2026-12-15',
      usdRate: 939.5581,
      eurRate: 1013.58588269,
      rawUsd: '939,55810000',
      rawEur: '1.013,58588269',
      source: 'bcv',
    })
  })
})

describe('fetchBcvSnapshot', () => {
  it('usa la página oficial cuando responde correctamente', async () => {
    const fetcher = vi.fn(
      async () => new Response(BCV_HTML, { status: 200 }),
    ) as unknown as typeof fetch

    const snapshot = await fetchBcvSnapshot({ fetcher })

    expect(snapshot.via).toBe('direct')
    expect(snapshot.usdRate).toBe(939.5581)
    expect(snapshot.eurRate).toBe(1013.58588269)
    expect(snapshot.date).toBe('2026-12-15')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('cae al archivo web cuando el BCV rechaza la conexión TLS', async () => {
    const capturedAt = new Date(Date.now() - 60 * 60 * 1000)
    const stamp = waybackTimestamp(capturedAt)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)

      if (url.startsWith('https://www.bcv.org.ve/')) {
        return new Response('', { status: 526, statusText: 'SSL Handshake Failed' })
      }

      if (url.startsWith('https://archive.org/wayback/available')) {
        expect(url).toMatch(/timestamp=\d{14}$/)
        return jsonResponse({
          archived_snapshots: {
            closest: {
              available: true,
              status: '200',
              timestamp: stamp,
              url: `http://web.archive.org/web/${stamp}/https://www.bcv.org.ve/`,
            },
          },
        })
      }

      if (url === `https://web.archive.org/web/${stamp}id_/https://www.bcv.org.ve/`) {
        return new Response(BCV_HTML, { status: 200 })
      }

      throw new Error(`URL inesperada: ${url}`)
    }) as unknown as typeof fetch

    const snapshot = await fetchBcvSnapshot({ fetcher })

    expect(snapshot.via).toBe('wayback')
    expect(snapshot.usdRate).toBe(939.5581)
    expect(snapshot.eurRate).toBe(1013.58588269)
    expect(snapshot.date).toBe('2026-12-15')
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"event":"bcv.fetch_fallback"'))
  })

  it('rechaza una copia del archivo web demasiado antigua', async () => {
    const staleAt = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const stamp = waybackTimestamp(staleAt)

    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)

      if (url.startsWith('https://www.bcv.org.ve/')) {
        return new Response('', { status: 526 })
      }

      return jsonResponse({
        archived_snapshots: {
          closest: { available: true, status: '200', timestamp: stamp },
        },
      })
    }) as unknown as typeof fetch

    await expect(fetchBcvSnapshot({ fetcher })).rejects.toMatchObject({
      code: 'BCV_FALLBACK_FAILED',
      details: {
        fallback: {
          code: 'BCV_FALLBACK_FAILED',
          message: expect.stringContaining('demasiado antigua'),
        },
      },
    })
  })

  it('informa ambos errores cuando fallan la página y el archivo web', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      return url.startsWith('https://www.bcv.org.ve/')
        ? new Response('', { status: 526, statusText: 'SSL Handshake Failed' })
        : new Response('', { status: 503, statusText: 'Service Unavailable' })
    }) as unknown as typeof fetch

    await expect(fetchBcvSnapshot({ fetcher })).rejects.toMatchObject({
      code: 'BCV_FALLBACK_FAILED',
      details: {
        direct: { code: 'BCV_HTTP_ERROR', details: { status: 526 } },
        fallback: { code: 'BCV_FALLBACK_FAILED', details: { status: 503 } },
      },
    })
  })
})
