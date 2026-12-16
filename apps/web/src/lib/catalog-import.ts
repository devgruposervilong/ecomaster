import type { CellValue } from 'exceljs'
import type { ImportChannelPriceItemInput } from '@ecomaster/shared'

export type ParsedPriceImport = {
  fileName: string
  sheetName: string
  items: ImportChannelPriceItemInput[]
  ignoredRows: number
}

const SKU_HEADERS = new Set([
  'sku',
  'codigo',
  'codigo de barras',
  'codigo producto',
  'codigo de producto',
  'barcode',
])

const PRICE_HEADERS = new Set([
  'precio',
  'precio unitario',
  'precio de venta',
  'precio venta',
  'price',
])

const NEW_PRICE_HEADERS = new Set([
  'precio nuevo',
  'nuevo precio',
  'precio actualizado',
  'nuevo valor',
  'new price',
])

function headerKey(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function cellRawValue(value: CellValue): string | number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number' || typeof value === 'string') return value
  if (typeof value === 'boolean') return value ? 1 : 0
  if (value instanceof Date) return value.toISOString()

  if ('result' in value) return cellRawValue(value.result ?? null)
  if ('richText' in value) return value.richText.map((part) => part.text).join('')
  if ('text' in value) return value.text
  if ('error' in value) return value.error

  return null
}

function cellText(value: CellValue) {
  const raw = cellRawValue(value)
  return raw === null ? '' : String(raw)
}

export async function parsePriceImportFile(file: File): Promise<ParsedPriceImport> {
  if (!/\.(xlsx|xlsm)$/i.test(file.name)) {
    throw new Error('Usa un archivo de Excel con extensión .xlsx o .xlsm.')
  }

  if (file.size > 10 * 1024 * 1024) {
    throw new Error('El archivo supera los 10 MB. Divide la lista en partes más pequeñas.')
  }

  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()

  await workbook.xlsx.load((await file.arrayBuffer()) as never)

  const sheets = workbook.worksheets.filter(
    (candidate) => candidate.state === 'visible' && candidate.rowCount > 1,
  )

  if (sheets.length === 0) {
    throw new Error('El archivo no tiene hojas con datos.')
  }

  let sheet: (typeof sheets)[number] | undefined
  let headerRow = -1
  let skuColumn = -1
  let priceColumn = -1

  for (const candidate of sheets) {
    const lastHeaderCandidate = Math.min(20, candidate.rowCount)

    for (let rowNumber = 1; rowNumber <= lastHeaderCandidate; rowNumber += 1) {
      const row = candidate.getRow(rowNumber)
      let rowSkuColumn = -1
      let rowPriceColumn = -1
      let rowNewPriceColumn = -1

      row.eachCell({ includeEmpty: false }, (cell, columnNumber) => {
        const key = headerKey(cellText(cell.value))

        if (SKU_HEADERS.has(key)) rowSkuColumn = columnNumber
        if (PRICE_HEADERS.has(key)) rowPriceColumn = columnNumber
        if (NEW_PRICE_HEADERS.has(key)) rowNewPriceColumn = columnNumber
      })

      if (rowSkuColumn > 0 && (rowPriceColumn > 0 || rowNewPriceColumn > 0)) {
        sheet = candidate
        headerRow = rowNumber
        skuColumn = rowSkuColumn
        priceColumn = rowNewPriceColumn > 0 ? rowNewPriceColumn : rowPriceColumn
        break
      }
    }

    if (sheet) break
  }

  if (!sheet || headerRow < 0 || skuColumn < 0 || priceColumn < 0) {
    throw new Error(
      'No encontramos las columnas «SKU» y «Precio». Descarga la plantilla del canal para usar el formato correcto.',
    )
  }

  const items: ImportChannelPriceItemInput[] = []
  let ignoredRows = 0

  for (let rowNumber = headerRow + 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber)
    const sku = cellText(row.getCell(skuColumn).value).trim()
    const price = cellRawValue(row.getCell(priceColumn).value)

    if (!sku && (price === null || String(price).trim() === '')) {
      ignoredRows += 1
      continue
    }

    items.push({ row: rowNumber, sku, price })
  }

  if (items.length === 0) {
    throw new Error('El archivo no tiene filas con SKU y precio.')
  }

  if (items.length > 5000) {
    throw new Error('El archivo supera las 5000 filas. Divide la lista en partes más pequeñas.')
  }

  return {
    fileName: file.name,
    sheetName: sheet.name,
    items,
    ignoredRows,
  }
}
