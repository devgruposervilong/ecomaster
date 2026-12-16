import { z } from 'zod'

/** Dominio reservado para los usuarios técnicos del portal de empleados. */
export const EMPLOYEE_PORTAL_EMAIL_DOMAIN = 'portal.ecomaster.local'

export const employeeLoginSchema = z.object({
  documentId: z
    .string()
    .trim()
    .min(5, 'Escribe tu cédula')
    .max(30, 'La cédula no puede superar 30 caracteres'),
})

export type EmployeeLoginInput = z.infer<typeof employeeLoginSchema>

export type EmployeePortalPartner = {
  id: string
  name: string
  alias: string | null
  documentId: string
  currency: 'USD' | 'EUR' | 'VES'
  channelId: string
  channelName: string
}

export type EmployeePortalSession = {
  token: string
  expiresAt: string
  employee: {
    id: string
    name: string
  }
  partner: EmployeePortalPartner
}
