import { z } from 'zod'
import { paginationSchema } from './common'

export const WAREHOUSE_STATUSES = ['active', 'inactive'] as const
export type WarehouseStatus = (typeof WAREHOUSE_STATUSES)[number]
export const warehouseStatusSchema = z.enum(WAREHOUSE_STATUSES)

export const INVENTORY_MOVEMENT_TYPES = [
  'entry',
  'exit',
  'adjustment',
  'sale',
  'sale_cancel',
  'transfer_in',
  'transfer_out',
] as const
export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number]
export const inventoryMovementTypeSchema = z.enum(INVENTORY_MOVEMENT_TYPES)

export const INVENTORY_REFERENCE_TYPES = ['manual', 'sale', 'transfer'] as const
export type InventoryReferenceType = (typeof INVENTORY_REFERENCE_TYPES)[number]

export const STOCK_STATUSES = ['ok', 'low', 'out'] as const
export type StockStatus = (typeof STOCK_STATUSES)[number]
export const stockStatusSchema = z.enum(STOCK_STATUSES)

const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(''))

export const createWarehouseSchema = z.object({
  name: z.string().trim().min(2, 'El nombre es obligatorio').max(80),
  code: z.string().trim().max(30).optional().or(z.literal('')),
  description: optionalText(300),
  status: warehouseStatusSchema.default('active'),
  isDefault: z.boolean().default(false),
  /**
   * Permite vender y sacar mercancía aunque el saldo quede negativo. Se usa en
   * el almacén principal cuando el inventario físico aún no se ha cargado.
   */
  allowNegativeStock: z.boolean().default(false),
})

export const updateWarehouseSchema = createWarehouseSchema.partial()

export const listWarehousesQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(120).optional(),
  status: warehouseStatusSchema.optional(),
})

export const stockLineSchema = z.object({
  productId: z.string().trim().min(1, 'Selecciona un producto'),
  quantity: z.coerce
    .number()
    .int('Usa una cantidad entera')
    .positive('La cantidad debe ser mayor a 0')
    .max(1_000_000, 'La cantidad es demasiado grande'),
})

export const createStockEntrySchema = z.object({
  warehouseId: z.string().trim().min(1, 'Selecciona un almacén'),
  items: z.array(stockLineSchema).min(1, 'Agrega al menos un producto').max(200),
  reference: optionalText(80),
  note: optionalText(500),
})

export const createStockExitSchema = z.object({
  warehouseId: z.string().trim().min(1, 'Selecciona un almacén'),
  items: z.array(stockLineSchema).min(1, 'Agrega al menos un producto').max(200),
  note: optionalText(500),
})

export const createStockAdjustmentSchema = z.object({
  warehouseId: z.string().trim().min(1, 'Selecciona un almacén'),
  productId: z.string().trim().min(1, 'Selecciona un producto'),
  quantity: z.coerce
    .number()
    .int('Usa una cantidad entera')
    .min(0, 'El stock no puede ser negativo')
    .max(1_000_000, 'La cantidad es demasiado grande')
    .optional(),
  minQuantity: z.coerce
    .number()
    .int('Usa una cantidad entera')
    .min(0, 'El mínimo no puede ser negativo')
    .max(1_000_000, 'La cantidad es demasiado grande')
    .optional(),
  note: optionalText(500),
})

export const createStockTransferSchema = z.object({
  fromWarehouseId: z.string().trim().min(1, 'Selecciona el almacén de origen'),
  toWarehouseId: z.string().trim().min(1, 'Selecciona el almacén de destino'),
  items: z.array(stockLineSchema).min(1, 'Agrega al menos un producto').max(200),
  note: optionalText(500),
})

export const listStockQuerySchema = paginationSchema.extend({
  warehouseId: z.string().trim().min(1).optional(),
  search: z.string().trim().max(120).optional(),
  status: stockStatusSchema.optional(),
})

export const listInventoryMovementsQuerySchema = paginationSchema.extend({
  warehouseId: z.string().trim().min(1).optional(),
  productId: z.string().trim().min(1).optional(),
  type: inventoryMovementTypeSchema.optional(),
  search: z.string().trim().max(120).optional(),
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

export type CreateWarehouseInput = z.infer<typeof createWarehouseSchema>
export type UpdateWarehouseInput = z.infer<typeof updateWarehouseSchema>
export type CreateStockEntryInput = z.infer<typeof createStockEntrySchema>
export type CreateStockExitInput = z.infer<typeof createStockExitSchema>
export type CreateStockAdjustmentInput = z.infer<typeof createStockAdjustmentSchema>
export type CreateStockTransferInput = z.infer<typeof createStockTransferSchema>

export type Warehouse = {
  id: string
  name: string
  code: string | null
  description: string | null
  status: WarehouseStatus
  isDefault: boolean
  allowNegativeStock: boolean
  productCount: number
  unitCount: number
  createdAt: string
  updatedAt: string
}

export type WarehouseOption = Pick<
  Warehouse,
  'id' | 'name' | 'code' | 'status' | 'isDefault' | 'allowNegativeStock'
>

export type InventoryStockRow = {
  productId: string
  sku: string
  barcode: string | null
  productName: string
  productType: 'article' | 'service' | 'promotion'
  trackInventory: boolean
  warehouseId: string
  warehouseName: string
  quantity: number
  minQuantity: number
  status: StockStatus
  updatedAt: string | null
}

export type InventoryMovement = {
  id: string
  warehouseId: string
  warehouseName: string
  productId: string
  sku: string
  productName: string
  type: InventoryMovementType
  quantity: number
  balanceAfter: number
  referenceType: InventoryReferenceType
  referenceId: string | null
  partnerId: string | null
  partnerName: string | null
  note: string | null
  createdBy: string | null
  createdByName: string
  createdAt: string
}

export const WAREHOUSE_STATUS_LABELS: Record<WarehouseStatus, string> = {
  active: 'Activo',
  inactive: 'Inactivo',
}

export const STOCK_STATUS_LABELS: Record<StockStatus, string> = {
  ok: 'Disponible',
  low: 'Stock bajo',
  out: 'Agotado',
}

export const INVENTORY_MOVEMENT_LABELS: Record<InventoryMovementType, string> = {
  entry: 'Entrada',
  exit: 'Salida',
  adjustment: 'Ajuste',
  sale: 'Venta',
  sale_cancel: 'Anulación de venta',
  transfer_in: 'Transferencia entrada',
  transfer_out: 'Transferencia salida',
}
