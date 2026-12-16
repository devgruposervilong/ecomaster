import { describe, expect, it } from 'vitest'
import { parseMoney, roundMoney } from '@ecomaster/shared'

describe('parseMoney', () => {
  it('interpreta formatos venezolanos y estadounidenses', () => {
    expect(parseMoney('1.234,56')).toBe(1234.56)
    expect(parseMoney('1,234.56')).toBe(1234.56)
    expect(parseMoney('3458,28')).toBe(3458.28)
    expect(parseMoney('3458.28')).toBe(3458.28)
  })

  it('distingue decimales de separadores de miles', () => {
    expect(parseMoney('0,500')).toBe(0.5)
    expect(parseMoney('0.500')).toBe(0.5)
    expect(parseMoney('1.000')).toBe(1000)
    expect(parseMoney('12.345.678,90')).toBe(12345678.9)
  })

  it('limpia símbolos y rechaza valores inválidos', () => {
    expect(parseMoney('$ 12,50')).toBe(12.5)
    expect(parseMoney('Bs. 1.234,56')).toBe(1234.56)
    expect(parseMoney('')).toBeUndefined()
    expect(parseMoney('abc')).toBeUndefined()
    expect(parseMoney(Number.NaN)).toBeUndefined()
  })

  it('redondea a dos decimales', () => {
    expect(roundMoney(1.005)).toBe(1.01)
    expect(roundMoney(1234.567)).toBe(1234.57)
  })
})
