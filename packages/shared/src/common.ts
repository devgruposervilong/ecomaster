import { z } from 'zod'

export const ROLES = ['admin', 'partner_admin', 'collaborator', 'partner_collaborator'] as const
export type Role = (typeof ROLES)[number]

/**
 * Tipos de cliente del portal. La fuente de verdad vive en la tabla
 * `client_types`; estos IDs se usan para sembrarla y para la lógica de negocio
 * que necesita distinguir un aliado comercial, un empleado o un evento.
 */
export const CLIENT_TYPE_IDS = ['comercial', 'empleado', 'evento'] as const
export type ClientTypeId = (typeof CLIENT_TYPE_IDS)[number]

export const CLIENT_TYPE_LABELS: Record<ClientTypeId, string> = {
  comercial: 'Aliado comercial',
  empleado: 'Empleado',
  evento: 'Evento',
}

export const CLIENT_TYPE_DESCRIPTIONS: Record<ClientTypeId, string> = {
  comercial: 'Cliente de canal con mercancía bajo consignación.',
  empleado: 'Colaborador con canal de precios especial y acceso al portal de ventas.',
  evento: 'Cliente global para registrar y etiquetar las ventas de eventos.',
}

export const PARTNER_STATUSES = ['active', 'inactive'] as const
export type PartnerStatus = (typeof PARTNER_STATUSES)[number]

export const CURRENCIES = ['USD', 'EUR', 'VES'] as const
export type Currency = (typeof CURRENCIES)[number]

export const USER_STATUSES = ['active', 'invited', 'suspended'] as const
export type UserStatus = (typeof USER_STATUSES)[number]

export const roleSchema = z.enum(ROLES)
export const clientTypeIdSchema = z.enum(CLIENT_TYPE_IDS)
export const partnerStatusSchema = z.enum(PARTNER_STATUSES)
export const currencySchema = z.enum(CURRENCIES)

/**
 * Normaliza un monto escrito a mano o leído de Excel.
 *
 * Acepta "3458,28", "3.458,28", "3,458.28", "3458.28" o un número. Cuando solo
 * hay un punto y el grupo final tiene tres dígitos se interpreta como separador
 * de miles (formato venezolano); con uno o dos decimales se interpreta como
 * punto decimal. Devuelve `undefined` si el valor no es un número válido.
 */
export function parseMoney(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined
  }

  if (typeof value !== 'string') return undefined

  const cleaned = value.trim().replace(/[^\d.,-]/g, '')
  if (!cleaned || cleaned === '-' || cleaned === '.' || cleaned === ',') return undefined

  let normalized = cleaned
  const lastComma = normalized.lastIndexOf(',')
  const lastDot = normalized.lastIndexOf('.')

  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) {
      normalized = normalized.replace(/\./g, '').replace(/,/g, '.')
    } else {
      normalized = normalized.replace(/,/g, '')
    }
  } else if (lastComma >= 0) {
    const parts = normalized.split(',')
    normalized = parts.length > 2 ? parts.join('') : normalized.replace(',', '.')
  } else if (lastDot >= 0) {
    const parts = normalized.split('.')
    const integerPart = parts[0] ?? ''
    const looksLikeThousands =
      parts.length > 2 ||
      (parts.length === 2 &&
        parts[1]?.length === 3 &&
        integerPart.length >= 1 &&
        integerPart.length <= 3 &&
        integerPart !== '0')

    if (looksLikeThousands) normalized = parts.join('')
  }

  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : undefined
}

/** Redondea un monto a dos decimales, como se guarda en la base de datos. */
export function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(20),
})

export type Pagination = z.infer<typeof paginationSchema>

export type Paginated<T> = {
  data: T[]
  meta: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
}

export type ApiErrorBody = {
  error: {
    code: string
    message: string
    details?: unknown
  }
}

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrador',
  partner_admin: 'Admin. del cliente',
  collaborator: 'Colaborador',
  partner_collaborator: 'Colaborador del cliente',
}

export const CURRENCY_LABELS: Record<Currency, string> = {
  USD: 'Dólar (USD)',
  EUR: 'Euro (EUR)',
  VES: 'Bolívar (VES)',
}

export const USER_STATUS_LABELS: Record<UserStatus, string> = {
  active: 'Activo',
  invited: 'Invitado',
  suspended: 'Suspendido',
}
