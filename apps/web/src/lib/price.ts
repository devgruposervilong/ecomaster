import { parseMoney, roundMoney } from '@ecomaster/shared'

/** Valor que se muestra en un input de precio (coma decimal, sin miles). */
export function toPriceInput(price: number | null) {
  return price === null ? '' : price.toFixed(2).replace('.', ',')
}

/**
 * Convierte el texto de un input en un precio.
 * - `null` cuando el campo está vacío.
 * - `undefined` cuando el monto no es válido.
 */
export function parsePriceInput(value: string): number | null | undefined {
  const trimmed = value.trim()
  if (!trimmed) return null

  const parsed = parseMoney(trimmed)
  if (parsed === undefined || parsed < 0) return undefined

  return roundMoney(parsed)
}
