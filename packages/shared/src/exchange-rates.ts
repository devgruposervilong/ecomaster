import { z } from 'zod'
import { paginationSchema } from './common'

export const EXCHANGE_RATE_SOURCES = ['bcv'] as const
export type ExchangeRateSource = (typeof EXCHANGE_RATE_SOURCES)[number]
export const exchangeRateSourceSchema = z.enum(EXCHANGE_RATE_SOURCES)

export const EXCHANGE_RATE_SOURCE_LABELS: Record<ExchangeRateSource, string> = {
  bcv: 'BCV',
}

export const businessDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato AAAA-MM-DD')

/**
 * Acepta "848,5458", "848.5458", "1.234,5678" o un número. Las tasas del BCV
 * se publican con hasta 8 decimales, por eso no usamos el esquema de montos de
 * dos decimales.
 */
export const rateInputSchema = z
  .union([z.string(), z.number()])
  .transform((value, ctx) => {
    if (typeof value === 'number') return value

    let normalized = value.replace(/\s+/g, '')
    if (!normalized) {
      ctx.addIssue({ code: 'custom', message: 'Usa una tasa válida' })
      return z.NEVER
    }

    if (normalized.includes(',') && normalized.includes('.')) {
      normalized =
        normalized.lastIndexOf(',') > normalized.lastIndexOf('.')
          ? normalized.replace(/\./g, '').replace(',', '.')
          : normalized.replace(/,/g, '')
    } else if (normalized.includes(',')) {
      const parts = normalized.split(',')
      normalized = parts.length > 2 ? normalized.replace(/,/g, '') : normalized.replace(',', '.')
    } else {
      const parts = normalized.split('.')
      if (parts.length > 2 || (parts.length === 2 && parts[1]?.length === 3)) {
        normalized = normalized.replace(/\./g, '')
      }
    }

    const parsed = Number(normalized)
    if (!Number.isFinite(parsed)) {
      ctx.addIssue({ code: 'custom', message: 'Usa una tasa válida' })
      return z.NEVER
    }

    return parsed
  })
  .pipe(
    z
      .number()
      .finite('Usa una tasa válida')
      .positive('La tasa debe ser mayor a 0')
      .max(1_000_000_000, 'La tasa es demasiado alta'),
  )

export const createExchangeRateSchema = z.object({
  date: businessDateSchema,
  usdRate: rateInputSchema,
  eurRate: rateInputSchema,
})

export const updateExchangeRateSchema = createExchangeRateSchema.partial()

export const listExchangeRatesQuerySchema = paginationSchema.extend({
  from: businessDateSchema.optional(),
  to: businessDateSchema.optional(),
})

export type CreateExchangeRateInput = z.infer<typeof createExchangeRateSchema>
export type UpdateExchangeRateInput = z.infer<typeof updateExchangeRateSchema>
export type ListExchangeRatesQuery = z.infer<typeof listExchangeRatesQuerySchema>

export type ExchangeRate = {
  id: string
  date: string
  usdRate: number
  eurRate: number
  source: ExchangeRateSource
  rawUsd: string
  rawEur: string
  scrapedAt: string
  createdAt: string
  updatedAt: string
}
