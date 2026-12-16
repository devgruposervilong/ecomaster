import { z } from 'zod'
import { paginationSchema } from './common'

export const EVENT_STATUSES = ['active', 'closed'] as const
export type EventStatus = (typeof EVENT_STATUSES)[number]
export const eventStatusSchema = z.enum(EVENT_STATUSES)

export const createEventSchema = z.object({
  name: z.string().trim().min(2, 'El nombre del evento es obligatorio').max(120),
  startsAt: z.coerce.date().optional(),
  endsAt: z.coerce.date().optional(),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
})

export const updateEventSchema = createEventSchema.partial().extend({
  status: eventStatusSchema.optional(),
})

export const listEventsQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(120).optional(),
  status: eventStatusSchema.optional(),
})

export type CreateEventInput = z.infer<typeof createEventSchema>
export type UpdateEventInput = z.infer<typeof updateEventSchema>

export type SalesEvent = {
  id: string
  name: string
  status: EventStatus
  startsAt: string | null
  endsAt: string | null
  notes: string | null
  salesCount: number
  createdAt: string
  updatedAt: string
}

export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  active: 'Activo',
  closed: 'Cerrado',
}
