const BCV_URL = 'https://www.bcv.org.ve/'
const WAYBACK_AVAILABLE_URL = 'https://archive.org/wayback/available'
const WAYBACK_WEB_URL = 'https://web.archive.org/web'
const DEFAULT_TIMEOUT_MS = 15_000
const WAYBACK_AVAILABLE_TIMEOUT_MS = 10_000
const WAYBACK_SNAPSHOT_TIMEOUT_MS = 30_000
// Wayback captura el BCV varias veces al día. Si la copia más reciente es más
// vieja que esto, preferimos fallar y reintentar en el siguiente cron antes que
// guardar una tasa potencialmente desactualizada.
const WAYBACK_MAX_AGE_MS = 12 * 60 * 60 * 1000

const BROWSER_HEADERS = {
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'accept-language': 'es-VE,es;q=0.9,en;q=0.8',
  'cache-control': 'no-cache',
  pragma: 'no-cache',
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
} as const

export type BcvRateSource = 'bcv'

/**
 * `direct` es la página oficial. `wayback` es una copia exacta de esa misma
 * página servida por Internet Archive, usada cuando Cloudflare no puede validar
 * la cadena TLS incompleta del BCV.
 */
export type BcvRateVia = 'direct' | 'wayback'

export type BcvRateSnapshot = {
  date: string
  usdRate: number
  eurRate: number
  rawUsd: string
  rawEur: string
  source: BcvRateSource
  via: BcvRateVia
  scrapedAt: Date
}

export type BcvErrorCode =
  | 'BCV_TIMEOUT'
  | 'BCV_FETCH_FAILED'
  | 'BCV_HTTP_ERROR'
  | 'BCV_EMPTY_RESPONSE'
  | 'BCV_PARSE_ERROR'
  | 'BCV_INVALID_RATE'
  | 'BCV_INVALID_DATE'
  | 'BCV_FALLBACK_FAILED'

export class BcvScrapeError extends Error {
  readonly code: BcvErrorCode
  readonly details?: Record<string, unknown>

  constructor(code: BcvErrorCode, message: string, details?: Record<string, unknown>) {
    super(message)
    this.name = 'BcvScrapeError'
    this.code = code
    this.details = details
  }
}

function decodeHtmlText(value: string) {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Convierte el texto publicado por el BCV a número sin perder la representación
 * original. El BCV usa coma decimal y, si la tasa supera los mil, punto para
 * los miles (por ejemplo `1.234,56789000`).
 */
export function parseBcvRate(value: string): number {
  const compact = value.replace(/\s+/g, '')
  if (!compact || !/^[0-9.,]+$/.test(compact)) {
    throw new BcvScrapeError(
      'BCV_INVALID_RATE',
      'La tasa publicada por el BCV no tiene un formato válido.',
      {
        value,
      },
    )
  }

  let normalized = compact

  if (normalized.includes(',') && normalized.includes('.')) {
    if (normalized.lastIndexOf(',') > normalized.lastIndexOf('.')) {
      normalized = normalized.replace(/\./g, '').replace(',', '.')
    } else {
      normalized = normalized.replace(/,/g, '')
    }
  } else if (normalized.includes(',')) {
    const commaParts = normalized.split(',')
    normalized = commaParts.length > 2 ? normalized.replace(/,/g, '') : normalized.replace(',', '.')
  } else {
    const parts = normalized.split('.')
    if (parts.length > 2 || (parts.length === 2 && parts[1]?.length === 3)) {
      normalized = normalized.replace(/\./g, '')
    }
  }

  const parsed = Number(normalized)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new BcvScrapeError(
      'BCV_INVALID_RATE',
      'La tasa publicada por el BCV no es un número positivo.',
      {
        value,
      },
    )
  }

  return parsed
}

export function parseBcvDate(value: string) {
  const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})(?:T|$)/)
  const date = match?.[1]

  if (!date) {
    throw new BcvScrapeError('BCV_INVALID_DATE', 'El BCV no publicó una fecha válida.', { value })
  }

  const parsed = new Date(`${date}T12:00:00.000Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new BcvScrapeError('BCV_INVALID_DATE', 'El BCV no publicó una fecha válida.', { value })
  }

  return date
}

function extractRate(html: string, id: 'euro' | 'dolar') {
  const startPattern = new RegExp(`<div[^>]*\\bid\\s*=\\s*["']${id}["'][^>]*>`, 'i')
  const start = startPattern.exec(html)

  if (!start || start.index === undefined) {
    throw new BcvScrapeError(
      'BCV_PARSE_ERROR',
      `No encontramos el bloque de la tasa ${id} en la página del BCV.`,
    )
  }

  const rest = html.slice(start.index + start[0].length)
  const endPattern =
    /<div[^>]*\bid\s*=\s*["'](?:euro|yuan|lira|rublo|dolar)["']|<div[^>]*class\s*=\s*["'][^"']*\bpull-right\b/i
  const end = endPattern.exec(rest)
  const block = end?.index === undefined ? rest : rest.slice(0, end.index)

  const strong =
    /<strong[^>]*class\s*=\s*["'][^"']*\bstrong-tb\b[^"']*["'][^>]*>([\s\S]*?)<\/strong>/i.exec(
      block,
    )

  if (!strong?.[1]) {
    throw new BcvScrapeError(
      'BCV_PARSE_ERROR',
      `No encontramos el valor de la tasa ${id} en la página del BCV.`,
    )
  }

  return decodeHtmlText(strong[1])
}

function extractDate(html: string) {
  const label = /Fecha\s+Valor\s*:/i.exec(html)

  if (!label || label.index === undefined) {
    throw new BcvScrapeError(
      'BCV_PARSE_ERROR',
      'No encontramos la fecha valor en la página del BCV.',
    )
  }

  const spanStart = html.indexOf('<span', label.index)
  const spanEnd = spanStart === -1 ? -1 : html.indexOf('>', spanStart)

  if (spanStart === -1 || spanEnd === -1) {
    throw new BcvScrapeError(
      'BCV_PARSE_ERROR',
      'No encontramos la fecha valor en la página del BCV.',
    )
  }

  const tag = html.slice(spanStart, spanEnd + 1)
  if (!/\bdate-display-single\b|\bdc:date\b/i.test(tag)) {
    throw new BcvScrapeError(
      'BCV_PARSE_ERROR',
      'La fecha valor del BCV no tiene el formato esperado.',
    )
  }

  const content = /\bcontent\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]
  if (!content) {
    throw new BcvScrapeError('BCV_PARSE_ERROR', 'La fecha valor del BCV no incluye su valor.')
  }

  return parseBcvDate(content)
}

export function parseBcvHtml(html: string): Omit<BcvRateSnapshot, 'scrapedAt' | 'via'> {
  if (!html.trim()) {
    throw new BcvScrapeError('BCV_EMPTY_RESPONSE', 'El BCV devolvió una página vacía.')
  }

  const rawUsd = extractRate(html, 'dolar')
  const rawEur = extractRate(html, 'euro')

  return {
    date: extractDate(html),
    usdRate: parseBcvRate(rawUsd),
    eurRate: parseBcvRate(rawEur),
    rawUsd,
    rawEur,
    source: 'bcv',
  }
}

type BcvHtmlSnapshot = Omit<BcvRateSnapshot, 'scrapedAt'>

type WaybackAvailableResponse = {
  archived_snapshots?: {
    closest?: {
      available?: boolean
      status?: string
      timestamp?: string
      url?: string
    }
  }
}

function errorDetails(error: unknown) {
  if (error instanceof BcvScrapeError) {
    return {
      code: error.code,
      message: error.message,
      details: error.details,
    }
  }

  return {
    code: 'UNEXPECTED_ERROR',
    message: error instanceof Error ? error.message : String(error),
  }
}

function waybackTimestamp(date: Date) {
  return date.toISOString().replace(/[-:T]/g, '').slice(0, 14)
}

function parseWaybackTimestamp(value: string) {
  const parsed = new Date(
    Date.UTC(
      Number(value.slice(0, 4)),
      Number(value.slice(4, 6)) - 1,
      Number(value.slice(6, 8)),
      Number(value.slice(8, 10)),
      Number(value.slice(10, 12)),
      Number(value.slice(12, 14)),
    ),
  )

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().replace(/[-:T]/g, '').slice(0, 14) !== value
  ) {
    throw new BcvScrapeError(
      'BCV_FALLBACK_FAILED',
      'El archivo web devolvió una fecha de captura inválida.',
      { value },
    )
  }

  return parsed
}

async function fetchDirectBcvSnapshot(
  fetcher: typeof fetch,
  timeoutMs: number,
): Promise<BcvHtmlSnapshot> {
  let response: Response

  try {
    // El query param evita que el caché de Drupal del BCV sirva una copia
    // vieja de la página cuando el sitio vuelva a responder.
    response = await fetcher(`${BCV_URL}?_=${Date.now()}`, {
      headers: BROWSER_HEADERS,
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    const isTimeout =
      error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')

    throw new BcvScrapeError(
      isTimeout ? 'BCV_TIMEOUT' : 'BCV_FETCH_FAILED',
      isTimeout
        ? 'La consulta al BCV excedió el tiempo límite.'
        : 'No pudimos conectarnos con la página del BCV.',
      {
        cause: error instanceof Error ? error.message : String(error),
        timeoutMs,
      },
    )
  }

  let html: string

  try {
    html = await response.text()
  } catch (error) {
    throw new BcvScrapeError('BCV_FETCH_FAILED', 'No pudimos leer la respuesta del BCV.', {
      cause: error instanceof Error ? error.message : String(error),
    })
  }

  if (!response.ok) {
    throw new BcvScrapeError('BCV_HTTP_ERROR', 'El BCV respondió con un estado HTTP no exitoso.', {
      status: response.status,
      statusText: response.statusText,
    })
  }

  return {
    ...parseBcvHtml(html),
    via: 'direct',
  }
}

async function fetchWaybackBcvSnapshot(
  fetcher: typeof fetch,
  scrapedAt: Date,
): Promise<BcvHtmlSnapshot> {
  const timestamp = waybackTimestamp(scrapedAt)
  const availableUrl = `${WAYBACK_AVAILABLE_URL}?url=${encodeURIComponent(BCV_URL)}&timestamp=${timestamp}`

  let available: Response

  try {
    available = await fetcher(availableUrl, {
      headers: { accept: 'application/json' },
      redirect: 'follow',
      signal: AbortSignal.timeout(WAYBACK_AVAILABLE_TIMEOUT_MS),
    })
  } catch (error) {
    throw new BcvScrapeError(
      'BCV_FALLBACK_FAILED',
      'No pudimos consultar el archivo web del BCV.',
      {
        cause: error instanceof Error ? error.message : String(error),
        source: 'wayback-available',
      },
    )
  }

  if (!available.ok) {
    throw new BcvScrapeError(
      'BCV_FALLBACK_FAILED',
      'El archivo web respondió con un estado HTTP no exitoso.',
      {
        status: available.status,
        statusText: available.statusText,
        source: 'wayback-available',
      },
    )
  }

  let data: WaybackAvailableResponse

  try {
    data = (await available.json()) as WaybackAvailableResponse
  } catch (error) {
    throw new BcvScrapeError(
      'BCV_FALLBACK_FAILED',
      'No pudimos leer la respuesta del archivo web.',
      {
        cause: error instanceof Error ? error.message : String(error),
        source: 'wayback-available',
      },
    )
  }

  const closest = data.archived_snapshots?.closest

  if (
    !closest?.available ||
    closest.status !== '200' ||
    !closest.timestamp ||
    !/^\d{14}$/.test(closest.timestamp)
  ) {
    throw new BcvScrapeError(
      'BCV_FALLBACK_FAILED',
      'El archivo web no tiene una copia disponible de la página del BCV.',
      {
        available: Boolean(closest?.available),
        status: closest?.status,
        timestamp: closest?.timestamp,
        source: 'wayback-available',
      },
    )
  }

  const capturedAt = parseWaybackTimestamp(closest.timestamp)
  const ageMs = Math.max(0, scrapedAt.getTime() - capturedAt.getTime())

  if (ageMs > WAYBACK_MAX_AGE_MS) {
    throw new BcvScrapeError(
      'BCV_FALLBACK_FAILED',
      'La copia más reciente del BCV en el archivo web es demasiado antigua.',
      {
        capturedAt: capturedAt.toISOString(),
        ageHours: Number((ageMs / 3_600_000).toFixed(1)),
        source: 'wayback',
      },
    )
  }

  const snapshotUrl = `${WAYBACK_WEB_URL}/${closest.timestamp}id_/${BCV_URL}`
  let response: Response

  try {
    response = await fetcher(snapshotUrl, {
      headers: BROWSER_HEADERS,
      redirect: 'follow',
      signal: AbortSignal.timeout(WAYBACK_SNAPSHOT_TIMEOUT_MS),
    })
  } catch (error) {
    throw new BcvScrapeError(
      'BCV_FALLBACK_FAILED',
      'No pudimos descargar la copia del BCV desde el archivo web.',
      {
        cause: error instanceof Error ? error.message : String(error),
        source: 'wayback',
        snapshotUrl,
      },
    )
  }

  let html: string

  try {
    html = await response.text()
  } catch (error) {
    throw new BcvScrapeError(
      'BCV_FALLBACK_FAILED',
      'No pudimos leer la copia del BCV desde el archivo web.',
      {
        cause: error instanceof Error ? error.message : String(error),
        source: 'wayback',
      },
    )
  }

  if (!response.ok) {
    throw new BcvScrapeError(
      'BCV_FALLBACK_FAILED',
      'El archivo web respondió con un estado HTTP no exitoso al descargar el BCV.',
      {
        status: response.status,
        statusText: response.statusText,
        source: 'wayback',
        snapshotUrl,
      },
    )
  }

  return {
    ...parseBcvHtml(html),
    via: 'wayback',
  }
}

/**
 * Intenta primero contra la página oficial. Si Cloudflare rechaza el certificado
 * incompleto del BCV (HTTP 526), usa una copia reciente de la misma página que
 * Internet Archive sirve con una cadena TLS válida.
 */
export async function fetchBcvSnapshot(
  options: { fetcher?: typeof fetch; timeoutMs?: number } = {},
): Promise<BcvRateSnapshot> {
  const fetcher = options.fetcher ?? fetch
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const scrapedAt = new Date()

  try {
    return {
      ...(await fetchDirectBcvSnapshot(fetcher, timeoutMs)),
      scrapedAt,
    }
  } catch (directError) {
    try {
      const snapshot = await fetchWaybackBcvSnapshot(fetcher, scrapedAt)

      console.warn(
        JSON.stringify({
          event: 'bcv.fetch_fallback',
          via: 'wayback',
          directError: errorDetails(directError),
        }),
      )

      return {
        ...snapshot,
        scrapedAt,
      }
    } catch (fallbackError) {
      throw new BcvScrapeError(
        'BCV_FALLBACK_FAILED',
        'No pudimos obtener la tasa del BCV ni directamente ni desde el archivo web.',
        {
          direct: errorDetails(directError),
          fallback: errorDetails(fallbackError),
        },
      )
    }
  }
}
