import type { Workbook } from 'exceljs'
import type { Channel, ChannelPriceSheetRow, Product } from '@ecomaster/shared'
import { PRODUCT_STATUS_LABELS, PRODUCT_TYPE_LABELS } from '@ecomaster/shared'
import formeWasmUrl from '@formepdf/core/pkg-web/forme_bg.wasm?url'
import { createElement } from 'react'
import { formatDateTime } from '@/lib/format'

type ExportInput = {
  channel: Channel
  rows: ChannelPriceSheetRow[]
  generatedAt?: Date
}

type ExcelExportInput = ExportInput & {
  catalogProducts: Product[]
}

function fileStamp(date: Date) {
  return date.toISOString().slice(0, 10)
}

function slugify(value: string) {
  const slug = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  return slug || 'canal'
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

function categoriesLabel(row: ChannelPriceSheetRow) {
  const names = row.categories.map((category) => category.name)
  return names.length > 0 ? names.join(', ') : 'Sin categoría'
}

function ivaLabel(enabled: boolean) {
  return enabled ? '16%' : 'Exento'
}

function productCategoriesLabel(product: Product) {
  const names = product.categories.map((category) => category.name)
  return names.length > 0 ? names.join(', ') : 'Sin categoría'
}

function sortCatalogProducts(products: Product[]) {
  const groups = new Map<string, Product[]>()

  for (const product of products) {
    const category = product.categories[0]?.name ?? 'Sin categoría'
    const group = groups.get(category) ?? []
    group.push(product)
    groups.set(category, group)
  }

  return [...groups.entries()]
    .sort(([left], [right]) => {
      if (left === 'Sin categoría') return 1
      if (right === 'Sin categoría') return -1
      return left.localeCompare(right, 'es')
    })
    .flatMap(([, group]) =>
      group.sort(
        (left, right) =>
          left.name.localeCompare(right.name, 'es') || left.sku.localeCompare(right.sku, 'es'),
      ),
    )
}

function addCatalogWorksheet(
  workbook: Workbook,
  {
    products,
    title,
    hint,
    generatedAt,
  }: {
    products: Product[]
    title: string
    hint: string
    generatedAt: Date
  },
) {
  const catalog = workbook.addWorksheet('Catálogo', {
    views: [{ state: 'frozen', ySplit: 4 }],
  })

  catalog.columns = [
    { key: 'categories', width: 32 },
    { key: 'sku', width: 18 },
    { key: 'name', width: 48 },
    { key: 'barcode', width: 22 },
    { key: 'unit', width: 16 },
    { key: 'type', width: 14 },
    { key: 'iva', width: 10 },
    { key: 'status', width: 12 },
    { key: 'trackInventory', width: 20 },
  ]

  catalog.mergeCells('A1:I1')
  const catalogTitle = catalog.getCell('A1')
  catalogTitle.value = title
  catalogTitle.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FF0A0A0A' } }
  catalogTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFBCD86C' } }
  catalogTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
  catalog.getRow(1).height = 30

  catalog.mergeCells('A2:I2')
  const catalogSubtitle = catalog.getCell('A2')
  catalogSubtitle.value = `${products.length} producto(s) · ${formatDateTime(generatedAt)}`
  catalogSubtitle.font = { name: 'Calibri', size: 10, color: { argb: 'FF666666' } }
  catalogSubtitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }

  catalog.mergeCells('A3:I3')
  const catalogHint = catalog.getCell('A3')
  catalogHint.value = hint
  catalogHint.font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF777777' } }
  catalogHint.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }

  const catalogHeaders = [
    'Categorías',
    'SKU',
    'Producto',
    'Código de barras',
    'Unidad de medida',
    'Tipo',
    'IVA',
    'Estado',
    'Controla inventario',
  ]
  const catalogHeaderRow = catalog.getRow(4)
  catalogHeaderRow.values = catalogHeaders
  catalogHeaderRow.height = 22
  catalogHeaderRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0A0A0A' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFBCD86C' } }
    cell.alignment = { vertical: 'middle', horizontal: 'left' }
    cell.border = { bottom: { style: 'thin', color: { argb: 'FF0A0A0A' } } }
  })

  const catalogRows = sortCatalogProducts(products)

  catalogRows.forEach((product, index) => {
    const excelRow = catalog.getRow(index + 5)
    excelRow.values = [
      productCategoriesLabel(product),
      product.sku,
      product.name,
      product.barcode ?? '',
      product.unit,
      PRODUCT_TYPE_LABELS[product.type],
      ivaLabel(product.ivaEnabled),
      PRODUCT_STATUS_LABELS[product.status],
      product.trackInventory ? 'Sí' : 'No',
    ]
    excelRow.height = 18

    excelRow.eachCell((cell) => {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF222222' } }
      cell.alignment = { vertical: 'middle', horizontal: 'left' }
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFE5E5E5' } } }
      if (index % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F9F1' } }
      }
    })
  })

  catalog.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: 4 + Math.max(catalogRows.length, 1), column: 9 },
  }
}

async function loadLogo() {
  try {
    const response = await fetch('/logo-eco-master-black-trimmed.png')
    if (!response.ok) return null

    const blob = await response.blob()
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null)
      reader.onerror = () => resolve(null)
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

export async function exportPriceSheetExcel({
  channel,
  rows,
  catalogProducts,
  generatedAt = new Date(),
}: ExcelExportInput) {
  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Eco Master'
  workbook.created = generatedAt

  const sheet = workbook.addWorksheet('Precios', {
    views: [{ state: 'frozen', ySplit: 4 }],
  })

  sheet.columns = [
    { key: 'sku', width: 18 },
    { key: 'name', width: 48 },
    { key: 'categories', width: 32 },
    { key: 'iva', width: 10 },
    { key: 'price', width: 17 },
    { key: 'status', width: 12 },
    { key: 'updatedAt', width: 20 },
  ]

  sheet.mergeCells('A1:G1')
  const title = sheet.getCell('A1')
  title.value = `Lista de precios · ${channel.name}`
  title.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FF0A0A0A' } }
  title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFBCD86C' } }
  title.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
  sheet.getRow(1).height = 30

  sheet.mergeCells('A2:G2')
  const subtitle = sheet.getCell('A2')
  subtitle.value = `${channel.currency} · ${rows.length} producto(s) · ${formatDateTime(generatedAt)}`
  subtitle.font = { name: 'Calibri', size: 10, color: { argb: 'FF666666' } }
  subtitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }

  sheet.mergeCells('A3:G3')
  const hint = sheet.getCell('A3')
  hint.value =
    'Edita la columna Precio y vuelve a subir este archivo desde la lista de precios del canal. Las demás columnas son informativas.'
  hint.font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF777777' } }
  hint.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }

  const headers = [
    'SKU',
    'Producto',
    'Categorías',
    'IVA',
    `Precio (${channel.currency})`,
    'Estado',
    'Actualizado',
  ]
  const headerRow = sheet.getRow(4)
  headerRow.values = headers
  headerRow.height = 22
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0A0A0A' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFBCD86C' } }
    cell.alignment = { vertical: 'middle', horizontal: 'left' }
    cell.border = { bottom: { style: 'thin', color: { argb: 'FF0A0A0A' } } }
  })

  rows.forEach((row, index) => {
    const excelRow = sheet.getRow(index + 5)
    excelRow.values = [
      row.sku,
      row.name,
      categoriesLabel(row),
      ivaLabel(row.ivaEnabled),
      row.price,
      row.status === 'active' ? 'Activo' : 'Inactivo',
      formatDateTime(row.updatedAt),
    ]
    excelRow.height = 18

    excelRow.eachCell((cell) => {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF222222' } }
      cell.alignment = { vertical: 'middle', horizontal: 'left' }
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFE5E5E5' } } }
      if (index % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F9F1' } }
      }
    })

    const priceCell = excelRow.getCell(5)
    priceCell.numFmt = '#,##0.00'
    priceCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0A0A0A' } }
    priceCell.alignment = { vertical: 'middle', horizontal: 'right' }

    const statusCell = excelRow.getCell(6)
    statusCell.font = {
      name: 'Calibri',
      size: 10,
      color: { argb: row.status === 'active' ? 'FF3F6212' : 'FF777777' },
    }
  })

  sheet.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: 4 + Math.max(rows.length, 1), column: 7 },
  }

  const instructions = workbook.addWorksheet('Instrucciones')
  instructions.columns = [{ width: 110 }]
  instructions.getCell('A1').value = 'Cómo actualizar los precios'
  instructions.getCell('A1').font = { name: 'Calibri', size: 14, bold: true }
  instructions.getCell('A3').value = '1. Edita únicamente la columna Precio de la hoja "Precios".'
  instructions.getCell('A4').value =
    '2. Usa punto o coma decimal. También se aceptan montos como 1.234,56.'
  instructions.getCell('A5').value =
    '3. Guarda el archivo como .xlsx y súbelo desde la lista de precios del canal.'
  instructions.getCell('A6').value =
    '4. Los cambios se aplican solo a este canal y quedan registrados en el historial.'
  instructions.getCell('A8').value =
    'Los SKU que no existan en el catálogo, los productos inactivos o los precios inválidos se muestran como error y no se aplican.'
  instructions.getCell('A8').font = { italic: true, color: { argb: 'FF777777' } }

  for (const row of [3, 4, 5, 6, 8]) {
    instructions.getCell(`A${row}`).font = {
      name: 'Calibri',
      size: 11,
      italic: row === 8,
      color: { argb: row === 8 ? 'FF777777' : 'FF222222' },
    }
  }

  addCatalogWorksheet(workbook, {
    products: catalogProducts,
    title: `Catálogo de productos · ${channel.name}`,
    hint: 'Productos del catálogo ordenados por categoría y nombre. Los precios de este canal están en la hoja Precios.',
    generatedAt,
  })

  const buffer = await workbook.xlsx.writeBuffer()
  const blob = new Blob([buffer as unknown as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })

  downloadBlob(blob, `lista-precios-${slugify(channel.name)}-${fileStamp(generatedAt)}.xlsx`)
}

export async function exportCatalogExcel({
  products,
  generatedAt = new Date(),
}: {
  products: Product[]
  generatedAt?: Date
}) {
  if (products.length === 0) throw new Error('No hay productos para exportar.')

  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Eco Master'
  workbook.created = generatedAt

  addCatalogWorksheet(workbook, {
    products,
    title: 'Catálogo de productos · Eco Master',
    hint: 'Productos del catálogo ordenados por categoría y nombre. Incluye los datos del artículo, sin precios.',
    generatedAt,
  })

  const buffer = await workbook.xlsx.writeBuffer()
  const blob = new Blob([buffer as unknown as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })

  downloadBlob(blob, `catalogo-productos-${fileStamp(generatedAt)}.xlsx`)
}

async function loadPdfRenderer() {
  const core = await import('@formepdf/core/worker')
  await core.init(formeWasmUrl)
  return core
}

export async function exportPriceSheetPdf({
  channel,
  rows,
  generatedAt = new Date(),
}: ExportInput) {
  if (rows.length === 0) throw new Error('No hay precios para exportar.')

  const [core, documentModule, logo] = await Promise.all([
    loadPdfRenderer(),
    import('@/components/pdf/documents/price-sheet-document'),
    loadLogo(),
  ])

  const element = createElement(documentModule.PriceSheetDocument, {
    channel,
    rows,
    generatedAt,
    logo,
  })
  const pdf = await core.renderDocument(element)
  const blob = new Blob([pdf as unknown as BlobPart], { type: 'application/pdf' })

  downloadBlob(blob, `lista-precios-${slugify(channel.name)}-${fileStamp(generatedAt)}.pdf`)
}

export async function exportCatalogPdf({
  channel,
  rows,
  generatedAt = new Date(),
}: ExportInput) {
  if (rows.length === 0) throw new Error('No hay productos para exportar.')

  const [core, documentModule, logo] = await Promise.all([
    loadPdfRenderer(),
    import('@/components/pdf/documents/catalog-document'),
    loadLogo(),
  ])

  const element = createElement(documentModule.CatalogDocument, {
    channel,
    rows,
    generatedAt,
    logo,
  })
  const pdf = await core.renderDocument(element)
  const blob = new Blob([pdf as unknown as BlobPart], { type: 'application/pdf' })

  downloadBlob(blob, `catalogo-${slugify(channel.name)}-${fileStamp(generatedAt)}.pdf`)
}
