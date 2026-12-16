import type { PdfcnTheme } from '@/types/pdf-themes'
import { defaultPrimitives } from './primitives'

/**
 * Tema de marca de Eco Master para los documentos PDF.
 *
 * Mantiene el verde corporativo (#BCD86C) como color primario sobre una base
 * neutra, con tipografía Helvetica para conservar la lectura de los documentos
 * comerciales y márgenes amplios para las páginas A4 horizontales.
 */
export const ecoMasterTheme: PdfcnTheme = {
  colors: {
    accent: '#3F6212',
    background: '#FFFFFF',
    border: '#E4E7DE',
    destructive: '#B91C1C',
    foreground: '#0A0A0A',
    info: '#0369A1',
    muted: '#F5F8EC',
    mutedForeground: '#6B7280',
    primary: '#BCD86C',
    primaryForeground: '#0A0A0A',
    success: '#3F6212',
    warning: '#B45309',
  },
  name: 'eco-master',
  page: {
    orientation: 'landscape',
    size: 'A4',
  },
  primitives: defaultPrimitives,
  spacing: {
    componentGap: 12,
    page: {
      marginBottom: 26,
      marginLeft: 34,
      marginRight: 34,
      marginTop: 30,
    },
    paragraphGap: 8,
    sectionGap: 22,
  },
  typography: {
    body: {
      fontFamily: 'Helvetica',
      fontSize: 9.5,
      lineHeight: 1.45,
    },
    heading: {
      fontFamily: 'Helvetica',
      fontSize: {
        h1: 30,
        h2: 22,
        h3: 16,
        h4: 13,
        h5: 11,
        h6: 10,
      },
      fontWeight: 700,
      lineHeight: 1.15,
    },
  },
}
