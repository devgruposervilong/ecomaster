export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

export function firstName(name: string) {
  return name.split(/\s+/).filter(Boolean)[0] ?? name
}

function toDate(value: string | Date) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    // Las fechas de negocio (tasa, filtros) llegan sin hora. Se interpretan a
    // mediodía UTC para que al mostrarlas en America/Caracas no retrocedan un día.
    return new Date(`${value}T12:00:00.000Z`)
  }

  return value instanceof Date ? value : new Date(value)
}

export function formatDate(value: string | Date | null | undefined) {
  if (!value) return '—'
  const date = toDate(value)
  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat('es-VE', {
    timeZone: 'America/Caracas',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

export function formatDateTime(value: string | Date | null | undefined) {
  if (!value) return '—'
  const date = toDate(value)
  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat('es-VE', {
    timeZone: 'America/Caracas',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function relativeTime(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value)
  const diff = date.getTime() - Date.now()
  const minutes = Math.round(diff / 60_000)
  const formatter = new Intl.RelativeTimeFormat('es', { numeric: 'auto' })

  if (Math.abs(minutes) < 60) return formatter.format(minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return formatter.format(hours, 'hour')
  const days = Math.round(hours / 24)
  if (Math.abs(days) < 30) return formatter.format(days, 'day')
  return formatDate(date)
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat('es-VE', { maximumFractionDigits: 2 }).format(value)
}

/** Muestra una tasa con hasta 8 decimales, sin símbolo de moneda. */
export function formatRate(value: number) {
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 8,
  }).format(Number.isFinite(value) ? value : 0)
}

export function formatMoney(cents: number, currency: 'USD' | 'EUR' | 'VES') {
  return formatAmount(cents / 100, currency)
}

/** Formatea un monto decimal (no centavos) con la moneda indicada. */
export function formatAmount(value: number, currency: 'USD' | 'EUR' | 'VES') {
  const amount = new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0)

  return `${currencySymbol(currency)} ${amount}`
}

export function currencySymbol(currency: 'USD' | 'EUR' | 'VES') {
  if (currency === 'EUR') return '€'
  if (currency === 'VES') return 'Bs.'
  return '$'
}
