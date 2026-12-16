import { z } from 'zod'
import { currencySchema, paginationSchema, type Currency } from './common'
import { moneyInputSchema } from './catalog'

export const SALE_STATUSES = ['confirmed', 'cancelled'] as const
export type SaleStatus = (typeof SALE_STATUSES)[number]
export const saleStatusSchema = z.enum(SALE_STATUSES)

export const PAYMENT_STATUSES = ['unpaid', 'partial', 'paid'] as const
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]
export const paymentStatusSchema = z.enum(PAYMENT_STATUSES)

export const PAYMENT_METHODS = ['cash', 'transfer', 'pago_movil', 'zelle', 'card', 'other'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]
export const paymentMethodSchema = z.enum(PAYMENT_METHODS)

export const PAYMENT_RECORD_STATUSES = ['confirmed', 'voided'] as const
export type PaymentRecordStatus = (typeof PAYMENT_RECORD_STATUSES)[number]

export const DISCOUNT_TYPES = ['none', 'amount', 'percent'] as const
export type DiscountType = (typeof DISCOUNT_TYPES)[number]
export const discountTypeSchema = z.enum(DISCOUNT_TYPES)

export const SALE_CUSTOMER_TYPES = ['final_consumer', 'employee'] as const
export type SaleCustomerType = (typeof SALE_CUSTOMER_TYPES)[number]
export const saleCustomerTypeSchema = z.enum(SALE_CUSTOMER_TYPES)

export const SALE_CUSTOMER_TYPE_LABELS: Record<SaleCustomerType, string> = {
  final_consumer: 'Consumidor final',
  employee: 'Empleado',
}

/**
 * Acepta ISO completo o una fecha AAAA-MM-DD. Las fechas sin hora se anclan al
 * mediodía de Caracas para que no retrocedan un día al convertir la zona.
 */
const businessDateTimeSchema = z.preprocess((value) => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return `${value.trim()}T12:00:00.000-04:00`
  }
  return value
}, z.coerce.date())

export const createSaleItemSchema = z.object({
  productId: z.string().trim().min(1, 'Selecciona un producto'),
  quantity: z.coerce
    .number()
    .int('Usa una cantidad entera')
    .positive('La cantidad debe ser mayor a 0'),
  /**
   * Solo un administrador puede enviarlo. Se usa cuando el producto no tiene
   * precio activo en el canal del aliado («se cobra a mano»).
   */
  unitPrice: moneyInputSchema.optional(),
})

export const createSalePaymentSchema = z.object({
  currency: currencySchema,
  method: paymentMethodSchema,
  reference: z.string().trim().max(120).optional().or(z.literal('')),
  /** Si se envía, el servidor verifica que coincida con el total. */
  amount: moneyInputSchema.optional(),
  paidAt: businessDateTimeSchema.optional(),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
})

export const createSaleSchema = z.object({
  /** Obligatorio para admin; para un cliente se toma de la sesión. */
  partnerId: z.string().trim().min(1).optional(),
  /** Etiqueta opcional para agrupar las ventas de un evento. */
  eventId: z.string().trim().min(1).optional(),
  /** Vendedor de la venta. Por defecto, el usuario que registra. */
  sellerId: z.string().trim().min(1).optional(),
  /** Almacén del que se descuenta el inventario. Por defecto, el principal. */
  warehouseId: z.string().trim().min(1).optional(),
  items: z.array(createSaleItemSchema).min(1, 'Agrega al menos un producto').max(200),
  discountType: discountTypeSchema.default('none'),
  discountValue: moneyInputSchema.default(0),
  payment: createSalePaymentSchema,
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
  soldAt: businessDateTimeSchema.optional(),
})

export const cancelSaleSchema = z.object({
  reason: z.string().trim().max(500).optional().or(z.literal('')),
})

/** Fecha de la venta (AAAA-MM-DD) usada para resolver la tasa aplicable. */
export const salesRateQuerySchema = z.object({
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato AAAA-MM-DD')
    .optional(),
})

export const listSalesQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(120).optional(),
  partnerId: z.string().trim().min(1).optional(),
  eventId: z.string().trim().min(1).optional(),
  sellerId: z.string().trim().min(1).optional(),
  status: saleStatusSchema.optional(),
  paymentStatus: paymentStatusSchema.optional(),
  from: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato AAAA-MM-DD')
    .optional(),
  to: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato AAAA-MM-DD')
    .optional(),
})

const reportDateRange = {
  from: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato AAAA-MM-DD')
    .optional(),
  to: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato AAAA-MM-DD')
    .optional(),
}

export const salesReportQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(120).optional(),
  partnerId: z.string().trim().min(1).optional(),
  eventId: z.string().trim().min(1).optional(),
  sellerId: z.string().trim().min(1).optional(),
  status: saleStatusSchema.optional(),
  ...reportDateRange,
})

export const salesItemsReportQuerySchema = salesReportQuerySchema.extend({
  productId: z.string().trim().min(1).optional(),
})

export const salesProductsReportQuerySchema = salesReportQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
})

export type CreateSaleInput = z.infer<typeof createSaleSchema>
export type CreateSaleItemInput = z.infer<typeof createSaleItemSchema>
export type CreateSalePaymentInput = z.infer<typeof createSalePaymentSchema>
export type CancelSaleInput = z.infer<typeof cancelSaleSchema>
export type SalesReportQuery = z.infer<typeof salesReportQuerySchema>
export type SalesItemsReportQuery = z.infer<typeof salesItemsReportQuerySchema>
export type SalesProductsReportQuery = z.infer<typeof salesProductsReportQuerySchema>

export type CurrencyAmounts = {
  subtotal: number
  discount: number
  iva: number
  total: number
}

/**
 * Importes por moneda. Siempre incluye la moneda base y VES. El EUR (o la
 * tercera moneda) solo se incluye si el usuario puede verlo.
 */
export type SaleAmounts = Partial<Record<Currency, CurrencyAmounts>>

export type Sale = {
  id: string
  partnerId: string
  partnerName: string
  partnerRif: string | null
  customerType: SaleCustomerType
  customerName: string
  eventId: string | null
  eventName: string | null
  channelId: string
  channelName: string
  sellerId: string | null
  sellerName: string
  warehouseId: string | null
  warehouseName: string | null
  currency: Currency
  usdRate: number
  eurRate: number | null
  rateDate: string
  rateSource: 'bcv'
  amounts: SaleAmounts
  discountType: DiscountType
  discountValue: number
  soldAt: string
  status: SaleStatus
  paymentStatus: PaymentStatus
  notes: string | null
  createdBy: string | null
  createdByName: string
  createdAt: string
  updatedAt: string
  cancelledAt: string | null
  cancelledBy: string | null
  cancelledByName: string | null
  cancelReason: string | null
}

export type SaleItem = {
  id: string
  productId: string
  sku: string
  name: string
  type: 'article' | 'service' | 'promotion'
  quantity: number
  unitPrice: number
  subtotal: number
  discount: number
  ivaEnabled: boolean
  ivaRate: number
  iva: number
  total: number
  subtotalVes: number
  discountVes: number
  ivaVes: number
  totalVes: number
  position: number
}

export type SalePayment = {
  id: string
  currency: Currency
  amount: number
  amountVes: number
  usdRate: number
  eurRate: number | null
  rateDate: string
  method: PaymentMethod
  reference: string | null
  paidAt: string
  status: PaymentRecordStatus
  notes: string | null
  createdBy: string | null
  createdByName: string
  createdAt: string
  voidedAt: string | null
  voidedBy: string | null
  voidedByName: string | null
  voidReason: string | null
}

export type SaleDetail = Sale & {
  items: SaleItem[]
  payments: SalePayment[]
  /** Movimientos de inventario generados por la venta (incluye promociones). */
  inventory: SaleInventoryMovement[]
}

export type SaleInventoryMovement = {
  id: string
  productId: string
  sku: string
  name: string
  type: 'sale' | 'sale_cancel'
  quantity: number
  balanceAfter: number
  warehouseName: string
}

/** Vendedor disponible para asignar a una venta. */
export type SaleSellerOption = {
  id: string
  name: string
  role: string
  partnerId: string | null
}

export type SaleReportItem = {
  id: string
  saleId: string
  soldAt: string
  saleStatus: SaleStatus
  paymentStatus: PaymentStatus
  partnerId: string
  partnerName: string
  customerName: string
  eventId: string | null
  eventName: string | null
  sellerId: string | null
  sellerName: string
  warehouseName: string | null
  currency: Currency
  productId: string
  sku: string
  name: string
  type: SaleItem['type']
  quantity: number
  unitPrice: number
  discount: number
  iva: number
  total: number
  totalVes: number
  position: number
}

export type SaleReportHeader = Sale & {
  itemCount: number
  unitCount: number
}

export type CombinedSaleReport = SaleReportHeader & {
  items: SaleReportItem[]
}

export type ProductSalesMovement = {
  productId: string
  sku: string
  name: string
  type: SaleItem['type']
  quantity: number
  lines: number
  salesCount: number
  totalVes: number
  firstSoldAt: string | null
  lastSoldAt: string | null
}

export type SalesReportSummary = {
  sales: number
  lines: number
  units: number
  totalVes: number
}

export const SALE_STATUS_LABELS: Record<SaleStatus, string> = {
  confirmed: 'Confirmada',
  cancelled: 'Anulada',
}

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: 'Sin pagar',
  partial: 'Abonada',
  paid: 'Pagada',
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  transfer: 'Transferencia',
  pago_movil: 'Pago Móvil',
  zelle: 'Zelle',
  card: 'Tarjeta',
  other: 'Otro',
}

export const DISCOUNT_TYPE_LABELS: Record<DiscountType, string> = {
  none: 'Sin descuento',
  amount: 'Monto',
  percent: 'Porcentaje',
}

export const PAYMENT_RECORD_STATUS_LABELS: Record<PaymentRecordStatus, string> = {
  confirmed: 'Confirmado',
  voided: 'Anulado',
}
