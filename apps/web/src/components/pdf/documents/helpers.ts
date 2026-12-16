import type { ChannelPriceSheetRow } from '@ecomaster/shared'

/** Nombres de las categorías de una fila, separados por coma. */
export function categoriesLabel(row: ChannelPriceSheetRow) {
  const names = row.categories.map((category) => category.name)
  return names.length > 0 ? names.join(', ') : 'Sin categoría'
}

/** Etiqueta del IVA aplicable al producto dentro del canal. */
export function ivaLabel(enabled: boolean) {
  return enabled ? '16%' : 'Exento'
}

/**
 * Agrupa las filas por su primera categoría. Las categorías se ordenan
 * alfabéticamente y «Sin categoría» siempre queda al final.
 */
export function groupByCategory(rows: ChannelPriceSheetRow[]) {
  const groups = new Map<string, ChannelPriceSheetRow[]>()

  for (const row of rows) {
    const category = row.categories[0]?.name ?? 'Sin categoría'
    const list = groups.get(category) ?? []
    list.push(row)
    groups.set(category, list)
  }

  return [...groups.entries()].sort(([left], [right]) => {
    if (left === 'Sin categoría') return 1
    if (right === 'Sin categoría') return -1
    return left.localeCompare(right, 'es')
  })
}
