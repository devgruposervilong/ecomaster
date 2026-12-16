export const CARACAS_TIMEZONE = 'America/Caracas'

/** Fecha de negocio (AAAA-MM-DD) en la zona horaria de Venezuela. */
export function toBusinessDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CARACAS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)

  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

/**
 * Convierte una fecha de venta (AAAA-MM-DD) a ISO. Para el día en curso se usa
 * la hora actual; para fechas anteriores, el mediodía de Caracas para que el
 * backend resuelva la misma fecha sin cruces de zona horaria.
 */
export function saleDateToIso(date: string, now = new Date()) {
  if (date === toBusinessDate(now)) return now.toISOString()
  return new Date(`${date}T12:00:00.000-04:00`).toISOString()
}
