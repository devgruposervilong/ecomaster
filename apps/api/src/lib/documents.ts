/** Normaliza cédulas y documentos para compararlos sin formato. */
export function normalizeDocumentId(value: string | undefined | null) {
  const normalized = value
    ?.trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')

  return normalized ? normalized : null
}
