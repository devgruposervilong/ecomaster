import type { Channel, ChannelPriceSheetRow } from '@ecomaster/shared'
import { Cell, Document, Page, Row, Table } from '@formepdf/react'

import {
  BrandFooter,
  BrandHeader,
  LOGO_ASPECT_RATIO,
  PDF_CONTENT_MARGIN,
  PDF_PAGE_SIZE,
} from '@/components/pdf/documents/chrome'
import { groupByCategory, ivaLabel } from '@/components/pdf/documents/helpers'
import { PdfImage } from '@/components/pdf/pdf-image/pdf-image'
import { Text } from '@/components/pdf/text/text'
import { Heading } from '@/components/pdf/heading/heading'
import { PdfcnThemeProvider } from '@/components/pdf/theme-provider'
import { formatAmount, formatDate } from '@/lib/format'
import { StyleSheet, Text as PDFText, View } from '@/lib/pdf-primitives'
import type { Style } from '@/lib/pdf-primitives'
import { ecoMasterTheme } from '@/lib/pdf-themes/eco-master'

const colors = ecoMasterTheme.colors
const bodyFont = ecoMasterTheme.typography.body.fontFamily

const ROW_BORDER = '#E8E8E8'
const ALT_ROW_BG = '#FAFBF8'
const COLUMN_HEADER_BG = '#F7F9F1'
const COLUMN_HEADER_TEXT = '#5A5A5A'
const COVER_LOGO_HEIGHT = 37
const COVER_BAND_HEIGHT = 182

const styles = StyleSheet.create({
  bodyCell: {
    borderBottomColor: ROW_BORDER,
    borderBottomWidth: 0.5,
    borderRightColor: ROW_BORDER,
    borderRightWidth: 0.5,
    paddingHorizontal: 6,
    paddingVertical: 4.2,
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
  categoryAccent: {
    backgroundColor: colors.primary,
    height: 12,
    marginRight: 8,
    width: 3,
  },
  categoryCell: {
    paddingBottom: 6,
    paddingHorizontal: 6,
    paddingTop: 10,
  },
  categoryRow: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  categoryText: {
    color: colors.foreground,
    fontFamily: bodyFont,
    fontSize: 8.5,
    fontWeight: 700,
    letterSpacing: 0.4,
    lineHeight: 1.2,
  },
  centerText: {
    textAlign: 'center',
  },
  columnHeaderCell: {
    borderBottomColor: ROW_BORDER,
    borderBottomWidth: 0.5,
    borderRightColor: ROW_BORDER,
    borderRightWidth: 0.5,
    paddingHorizontal: 6,
    paddingVertical: 4.5,
  },
  columnHeaderCellLast: {
    borderRightWidth: 0,
  },
  columnHeaderText: {
    color: COLUMN_HEADER_TEXT,
    fontFamily: bodyFont,
    fontSize: 7.5,
    fontWeight: 700,
    lineHeight: 1.2,
  },
  coverBand: {
    backgroundColor: colors.primary,
    height: COVER_BAND_HEIGHT,
    paddingHorizontal: 45,
    paddingTop: 44,
  },
  coverChannel: {
    color: '#2D2D2D',
    fontFamily: bodyFont,
    fontSize: 15,
    lineHeight: 1.35,
    marginBottom: 6,
  },
  coverDisclaimer: {
    color: '#6E6E6E',
    fontFamily: bodyFont,
    fontSize: 9,
    lineHeight: 1.4,
  },
  coverMeta: {
    color: '#6E6E6E',
    fontFamily: bodyFont,
    fontSize: 10,
    lineHeight: 1.4,
    marginBottom: 10,
  },
  coverStripe: {
    backgroundColor: colors.foreground,
    height: 8.5,
  },
  coverTitle: {
    color: colors.foreground,
    fontFamily: bodyFont,
    fontSize: 34,
    fontWeight: 700,
    lineHeight: 1.08,
  },
  coverTitleSecond: {
    color: colors.foreground,
    fontFamily: bodyFont,
    fontSize: 34,
    fontWeight: 700,
    lineHeight: 1.08,
    marginBottom: 20,
  },
  coverContent: {
    paddingHorizontal: 45,
    paddingTop: 80,
  },
  headerLogoFallback: {
    color: colors.foreground,
    fontFamily: bodyFont,
    fontSize: 22,
    fontWeight: 700,
  },
  priceText: {
    color: colors.foreground,
    fontFamily: bodyFont,
    fontSize: 8.5,
    fontWeight: 700,
    lineHeight: 1.25,
    textAlign: 'right',
  },
  table: {
    marginBottom: 18,
  },
})

const COLUMNS = [
  { width: { fraction: 0.65 } },
  { width: { fraction: 0.146 } },
  { width: { fraction: 0.065 } },
  { width: { fraction: 0.139 } },
]

const COLUMN_HEADERS = ['Producto', 'SKU', 'IVA', 'Precio']

interface CatalogCoverProps {
  logo: string | null
  channel: Channel
  rows: ChannelPriceSheetRow[]
  categoryCount: number
  generatedAt: Date
}

function CatalogCover({ logo, channel, rows, categoryCount, generatedAt }: CatalogCoverProps) {
  return (
    <Page size={PDF_PAGE_SIZE} margin={0}>
      <View style={styles.coverBand}>
        {logo ? (
          <PdfImage
            src={logo}
            width={COVER_LOGO_HEIGHT * LOGO_ASPECT_RATIO}
            height={COVER_LOGO_HEIGHT}
            fit="contain"
          />
        ) : (
          <Text style={styles.headerLogoFallback}>ECO MASTER</Text>
        )}
      </View>
      <View style={styles.coverStripe} />
      <View style={styles.coverContent}>
        <Heading level={1} noMargin style={styles.coverTitle}>
          Catálogo
        </Heading>
        <Heading level={1} noMargin style={styles.coverTitleSecond}>
          de productos
        </Heading>
        <Text noMargin style={styles.coverChannel}>
          {channel.name}
        </Text>
        <Text noMargin style={styles.coverMeta}>
          {`${channel.currency} · ${rows.length} producto(s) · ${categoryCount} categoría(s) · ${formatDate(generatedAt)}`}
        </Text>
        <Text noMargin style={styles.coverDisclaimer}>
          Precios sujetos a cambio sin previo aviso.
        </Text>
      </View>
    </Page>
  )
}

function bodyCellStyle(columnIndex: number): Style {
  return columnIndex === COLUMN_HEADERS.length - 1
    ? { ...styles.bodyCell, ...styles.bodyCellLast }
    : styles.bodyCell
}

function columnHeaderCellStyle(columnIndex: number): Style {
  return columnIndex === COLUMN_HEADERS.length - 1
    ? { ...styles.columnHeaderCell, ...styles.columnHeaderCellLast }
    : styles.columnHeaderCell
}

interface CatalogCategoryTableProps {
  category: string
  rows: ChannelPriceSheetRow[]
  currency: Channel['currency']
}

function CatalogCategoryTable({ category, rows, currency }: CatalogCategoryTableProps) {
  return (
    <Table columns={COLUMNS} style={styles.table}>
      <Row header style={{ backgroundColor: colors.background }}>
        <Cell colSpan={4} style={styles.categoryCell}>
          <View style={styles.categoryRow}>
            <View style={styles.categoryAccent} />
            <PDFText style={styles.categoryText}>{category.toUpperCase()}</PDFText>
          </View>
        </Cell>
      </Row>
      <Row header style={{ backgroundColor: COLUMN_HEADER_BG }}>
        {COLUMN_HEADERS.map((header, index) => (
          <Cell key={header} style={columnHeaderCellStyle(index)}>
            <PDFText
              style={
                index === 2
                  ? { ...styles.columnHeaderText, ...styles.centerText }
                  : styles.columnHeaderText
              }
            >
              {header}
            </PDFText>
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
            <PDFText style={{ ...styles.bodyText, ...styles.centerText }}>{ivaLabel(row.ivaEnabled)}</PDFText>
          </Cell>
          <Cell style={bodyCellStyle(3)}>
            <PDFText style={styles.priceText}>{formatAmount(row.price, currency)}</PDFText>
          </Cell>
        </Row>
      ))}
    </Table>
  )
}

export interface CatalogDocumentProps {
  channel: Channel
  rows: ChannelPriceSheetRow[]
  generatedAt: Date
  logo?: string | null
}

/**
 * Catálogo completo de productos de un canal.
 *
 * Primera página de portada con la banda verde de marca y páginas de contenido
 * agrupadas por categoría. Cada grupo usa una tabla nativa de Forme para que el
 * encabezado de categoría y las columnas se repitan al saltar de página.
 */
export function CatalogDocument({
  channel,
  rows,
  generatedAt,
  logo = null,
}: CatalogDocumentProps) {
  const groups = groupByCategory(rows)

  return (
    <PdfcnThemeProvider theme={ecoMasterTheme}>
      <Document
        title={`Catálogo de productos · ${channel.name}`}
        author="Eco Master"
        creator="Eco Master"
        lang="es-VE"
      >
        <CatalogCover
          logo={logo}
          channel={channel}
          rows={rows}
          categoryCount={groups.length}
          generatedAt={generatedAt}
        />
        <Page size={PDF_PAGE_SIZE} margin={PDF_CONTENT_MARGIN}>
          <BrandHeader
            logo={logo}
            title="Catálogo de productos"
            channelName={channel.name}
            meta={`${channel.currency} · ${formatDate(generatedAt)}`}
          />
          <BrandFooter generatedAt={generatedAt} />
          {groups.map(([category, group]) => (
            <CatalogCategoryTable key={category} category={category} rows={group} currency={channel.currency} />
          ))}
        </Page>
      </Document>
    </PdfcnThemeProvider>
  )
}
