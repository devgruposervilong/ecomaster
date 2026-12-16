import type { Channel, ChannelPriceSheetRow } from '@ecomaster/shared'
import { Cell, Document, Page, Row, Table } from '@formepdf/react'

import { BrandFooter, BrandHeader, PDF_CONTENT_MARGIN, PDF_PAGE_SIZE } from '@/components/pdf/documents/chrome'
import { categoriesLabel } from '@/components/pdf/documents/helpers'
import { PdfcnThemeProvider } from '@/components/pdf/theme-provider'
import { formatAmount, formatDate } from '@/lib/format'
import { StyleSheet, Text as PDFText } from '@/lib/pdf-primitives'
import type { Style } from '@/lib/pdf-primitives'
import { ecoMasterTheme } from '@/lib/pdf-themes/eco-master'

const colors = ecoMasterTheme.colors
const bodyFont = ecoMasterTheme.typography.body.fontFamily

const ROW_BORDER = '#E8E8E8'
const HEADER_RULE = '#A9C45F'
const ALT_ROW_BG = '#F9FAF7'

const styles = StyleSheet.create({
  bodyCell: {
    borderBottomColor: ROW_BORDER,
    borderBottomWidth: 0.5,
    borderRightColor: ROW_BORDER,
    borderRightWidth: 0.5,
    paddingHorizontal: 6,
    paddingVertical: 4.5,
  },
  bodyCellLast: {
    borderRightWidth: 0,
  },
  bodyText: {
    color: '#1E1E1E',
    fontFamily: bodyFont,
    fontSize: 8,
    lineHeight: 1.25,
  },
  headerCell: {
    borderRightColor: HEADER_RULE,
    borderRightWidth: 0.5,
    paddingHorizontal: 6,
    paddingVertical: 5.5,
  },
  headerCellLast: {
    borderRightWidth: 0,
  },
  headerText: {
    color: colors.foreground,
    fontFamily: bodyFont,
    fontSize: 8,
    fontWeight: 700,
    lineHeight: 1.2,
  },
  priceText: {
    color: colors.foreground,
    fontFamily: bodyFont,
    fontSize: 8.5,
    fontWeight: 700,
    lineHeight: 1.25,
    textAlign: 'right',
  },
})

const COLUMNS = [
  { width: { fraction: 0.53 } },
  { width: { fraction: 0.13 } },
  { width: { fraction: 0.21 } },
  { width: { fraction: 0.13 } },
]

const HEADERS = ['Producto', 'SKU', 'Categoría', 'Precio']

function cellStyle(columnIndex: number): Style {
  const base = styles.headerCell
  return columnIndex === HEADERS.length - 1 ? { ...base, ...styles.headerCellLast } : base
}

function bodyCellStyle(columnIndex: number): Style {
  return columnIndex === HEADERS.length - 1
    ? { ...styles.bodyCell, ...styles.bodyCellLast }
    : styles.bodyCell
}

interface PriceSheetTableProps {
  rows: ChannelPriceSheetRow[]
  currency: Channel['currency']
}

function PriceSheetTable({ rows, currency }: PriceSheetTableProps) {
  return (
    <Table columns={COLUMNS}>
      <Row header style={{ backgroundColor: colors.primary }}>
        {HEADERS.map((header, index) => (
          <Cell key={header} style={cellStyle(index)}>
            <PDFText style={styles.headerText}>{header}</PDFText>
          </Cell>
        ))}
      </Row>
      {rows.map((row, rowIndex) => (
        <Row
          key={row.itemId}
          style={{
            backgroundColor: rowIndex % 2 === 1 ? ALT_ROW_BG : colors.background,
          }}
        >
          <Cell style={bodyCellStyle(0)}>
            <PDFText style={styles.bodyText}>{row.name}</PDFText>
          </Cell>
          <Cell style={bodyCellStyle(1)}>
            <PDFText style={styles.bodyText}>{row.sku}</PDFText>
          </Cell>
          <Cell style={bodyCellStyle(2)}>
            <PDFText style={styles.bodyText}>{categoriesLabel(row)}</PDFText>
          </Cell>
          <Cell style={bodyCellStyle(3)}>
            <PDFText style={styles.priceText}>{formatAmount(row.price, currency)}</PDFText>
          </Cell>
        </Row>
      ))}
    </Table>
  )
}

export interface PriceSheetDocumentProps {
  channel: Channel
  rows: ChannelPriceSheetRow[]
  generatedAt: Date
  logo?: string | null
}

/**
 * Lista de precios de un canal en A4 horizontal.
 *
 * Conserva la estructura del documento anterior: encabezado fijo con logo y
 * datos del canal, tabla con encabezado verde repetido en cada página, y pie
 * con fecha y numeración.
 */
export function PriceSheetDocument({
  channel,
  rows,
  generatedAt,
  logo = null,
}: PriceSheetDocumentProps) {
  return (
    <PdfcnThemeProvider theme={ecoMasterTheme}>
      <Document
        title={`Lista de precios · ${channel.name}`}
        author="Eco Master"
        creator="Eco Master"
        lang="es-VE"
      >
        <Page size={PDF_PAGE_SIZE} margin={PDF_CONTENT_MARGIN}>
          <BrandHeader
            logo={logo}
            title="Lista de precios"
            channelName={channel.name}
            meta={`${channel.currency} · ${formatDate(generatedAt)}`}
          />
          <BrandFooter generatedAt={generatedAt} />
          <PriceSheetTable rows={rows} currency={channel.currency} />
        </Page>
      </Document>
    </PdfcnThemeProvider>
  )
}
