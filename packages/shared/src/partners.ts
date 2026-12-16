import { z } from 'zod'
import {
  clientTypeIdSchema,
  currencySchema,
  partnerStatusSchema,
  paginationSchema,
  type ClientTypeId,
} from './common'

export const clientTypeSchema = z.object({
  id: clientTypeIdSchema,
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(240).nullable().optional(),
  sortOrder: z.number().int(),
})

export const partnerContactSchema = z.object({
  name: z.string().trim().max(120).optional().or(z.literal('')),
  phone: z.string().trim().max(40).optional().or(z.literal('')),
  email: z.string().trim().email('Correo inválido').max(160).optional().or(z.literal('')),
})

const partnerFieldsSchema = z.object({
  name: z.string().trim().min(2, 'El nombre es obligatorio').max(120),
  alias: z
    .string()
    .trim()
    .max(60, 'El alias no puede superar 60 caracteres')
    .optional()
    .or(z.literal('')),
  rif: z
    .string()
    .trim()
    .max(20, 'El RIF no puede superar 20 caracteres')
    .optional()
    .or(z.literal('')),
  clientTypeId: clientTypeIdSchema,
  /**
   * Cédula del empleado. Es el dato que se solicita en el portal de ventas y
   * debe coincidir exactamente con el registrado aquí.
   */
  documentId: z
    .string()
    .trim()
    .max(30, 'La cédula no puede superar 30 caracteres')
    .optional()
    .or(z.literal('')),
  currency: currencySchema,
  channelId: z.string().trim().min(1, 'Selecciona un canal de precios'),
  /** Almacén que se propone por defecto al vender a este cliente. */
  defaultWarehouseId: z.string().trim().min(1, 'Selecciona un almacén').optional(),
  contactName: z.string().trim().max(120).optional().or(z.literal('')),
  contactPhone: z.string().trim().max(40).optional().or(z.literal('')),
  contactEmail: z.string().trim().email('Correo inválido').max(160).optional().or(z.literal('')),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
})

export const createPartnerSchema = partnerFieldsSchema.superRefine((value, ctx) => {
  if (value.clientTypeId === 'empleado' && !value.documentId?.trim()) {
    ctx.addIssue({
      code: 'custom',
      path: ['documentId'],
      message: 'La cédula es obligatoria para los clientes de tipo empleado.',
    })
  }
})

export const updatePartnerSchema = partnerFieldsSchema.partial().extend({
  status: partnerStatusSchema.optional(),
})

export const listPartnersQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(120).optional(),
  status: partnerStatusSchema.optional(),
  clientTypeId: clientTypeIdSchema.optional(),
})

export type CreatePartnerInput = z.infer<typeof createPartnerSchema>
export type UpdatePartnerInput = z.infer<typeof updatePartnerSchema>
export type ClientType = z.infer<typeof clientTypeSchema>

export type Partner = {
  id: string
  name: string
  alias: string | null
  rif: string | null
  slug: string
  clientTypeId: ClientTypeId
  clientTypeName: string
  clientTypeDescription: string | null
  documentId: string | null
  currency: 'USD' | 'EUR' | 'VES'
  channelId: string
  channelName: string
  defaultWarehouseId: string
  defaultWarehouseName: string
  status: 'active' | 'inactive'
  contactName: string | null
  contactPhone: string | null
  contactEmail: string | null
  notes: string | null
  userCount: number
  createdAt: string
  updatedAt: string
}
