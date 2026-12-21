import type { ReactNode } from 'react'

import { PageNumber } from '@/components/pdf/page-number/page-number'
import { PdfImage } from '@/components/pdf/pdf-image/pdf-image'
import { Text } from '@/components/pdf/text/text'
import { Fixed, StyleSheet, View } from '@/lib/pdf-primitives'
import { ecoMasterTheme } from '@/lib/pdf-themes/eco-master'
import { formatDateTime } from '@/lib/format'

/** A4 horizontal en puntos (297 × 210 mm). */
export const PDF_PAGE_SIZE = { width: 841.89, height: 595.28 } as const

/** A4 vertical en puntos (210 × 297 mm). */
export const PDF_PORTRAIT_PAGE_SIZE = { width: 595.28, height: 841.89 } as const

/** Márgenes de las páginas de contenido. El encabezado y pie fijos viven dentro. */
export const PDF_CONTENT_MARGIN = { top: 30, right: 34, bottom: 26, left: 34 } as const

/** Relación de aspecto del logo recortado (`logo-eco-master-black-trimmed.png`). */
export const LOGO_ASPECT_RATIO = 690 / 179

const colors = ecoMasterTheme.colors
const bodyFont = ecoMasterTheme.typography.body.fontFamily

const styles = StyleSheet.create({
  footerCenter: {
    alignItems: 'center',
    width: 220,
  },
  footerContainer: {
    alignItems: 'center',
    borderTopColor: colors.border,
    borderTopWidth: 0.5,
    flexDirection: 'row',
    paddingTop: 7,
  },
  footerSide: {
    flex: 1,
  },
  footerSideRight: {
    alignItems: 'flex-end',
    flex: 1,
  },
  footerText: {
    color: colors.mutedForeground,
    fontFamily: bodyFont,
    fontSize: 7,
    lineHeight: 1.3,
  },
  headerContainer: {
    alignItems: 'center',
    borderBottomColor: colors.primary,
    borderBottomWidth: 1.4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 9,
  },
  headerLogoFallback: {
    color: colors.foreground,
    fontFamily: bodyFont,
    fontSize: 15,
    fontWeight: 700,
  },
  headerMeta: {
    color: colors.mutedForeground,
    fontSize: 8,
    lineHeight: 1.35,
  },
  headerRight: {
    alignItems: 'flex-end',
  },
  headerTitle: {
    color: colors.mutedForeground,
    fontSize: 7.5,
    fontWeight: 700,
    letterSpacing: 0.8,
    lineHeight: 1.35,
    textTransform: 'uppercase',
  },
  headerChannel: {
    color: colors.foreground,
    fontSize: 12.5,
    fontWeight: 700,
    lineHeight: 1.3,
  },
})

const HEADER_LOGO_HEIGHT = 26

interface BrandHeaderProps {
  logo: string | null
  title: string
  channelName: string
  meta?: string
}

/**
 * Encabezado de marca fijo para las páginas de contenido.
 *
 * Se construye a medida en lugar de usar `PageHeader` porque el logo de Eco
 * Master es horizontal (690 × 179) y el slot de logo de `PageHeader` es fijo
 * de 48 × 48.
 */
export function BrandHeader({ logo, title, channelName, meta }: BrandHeaderProps) {
  return (
    <Fixed position="header" style={{ marginBottom: 12 }}>
      <View style={styles.headerContainer}>
        {logo ? (
          <PdfImage
            src={logo}
            width={HEADER_LOGO_HEIGHT * LOGO_ASPECT_RATIO}
            height={HEADER_LOGO_HEIGHT}
            fit="contain"
          />
        ) : (
          <Text style={styles.headerLogoFallback}>ECO MASTER</Text>
        )}
        <View style={styles.headerRight}>
          <Text noMargin style={styles.headerTitle}>
            {title}
          </Text>
          <Text noMargin style={styles.headerChannel}>
            {channelName}
          </Text>
          {meta ? (
            <Text noMargin style={styles.headerMeta}>
              {meta}
            </Text>
          ) : null}
        </View>
      </View>
    </Fixed>
  )
}

interface BrandFooterProps {
  generatedAt: Date
  leftText?: ReactNode
}

/** Pie de página fijo con marca, fecha de generación y numeración. */
export function BrandFooter({
  generatedAt,
  leftText = 'Eco Master · Catálogo de productos y precios',
}: BrandFooterProps) {
  return (
    <Fixed position="footer">
      <View style={styles.footerContainer}>
        <View style={styles.footerSide}>
          <Text noMargin style={styles.footerText}>
            {leftText}
          </Text>
        </View>
        <View style={styles.footerCenter}>
          <Text noMargin style={styles.footerText} align="center">
            {`Generado el ${formatDateTime(generatedAt)}`}
          </Text>
        </View>
        <View style={styles.footerSideRight}>
          <PageNumber
            format="Página {page} de {total}"
            align="right"
            size="xs"
            style={styles.footerText as never}
          />
        </View>
      </View>
    </Fixed>
  )
}
