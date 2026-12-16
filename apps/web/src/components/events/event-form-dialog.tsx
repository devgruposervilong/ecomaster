import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useForm } from '@tanstack/react-form'
import { CalendarPlus, Loader2, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import type { SalesEvent } from '@ecomaster/shared'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { apiFetch, errorMessage, jsonBody } from '@/lib/api'

function toLocalInput(value: string | null) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function fromLocalInput(value: string) {
  const trimmed = value.trim()
  return trimmed ? new Date(trimmed).toISOString() : undefined
}

export function EventFormDialog({
  open,
  onOpenChange,
  event,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  event?: SalesEvent | null
  onCreated?: (event: SalesEvent) => void
}) {
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const isEditing = Boolean(event)

  const form = useForm({
    defaultValues: {
      name: event?.name ?? '',
      startsAt: toLocalInput(event?.startsAt ?? null),
      endsAt: toLocalInput(event?.endsAt ?? null),
      notes: event?.notes ?? '',
    },
    onSubmit: async ({ value }) => {
      setError(null)

      const payload = {
        name: value.name.trim(),
        startsAt: fromLocalInput(value.startsAt),
        endsAt: fromLocalInput(value.endsAt),
        notes: value.notes.trim(),
      }

      try {
        const response = await apiFetch<{ data: SalesEvent }>(
          isEditing ? `/api/events/${event!.id}` : '/api/events',
          {
            method: isEditing ? 'PATCH' : 'POST',
            body: jsonBody(payload),
          },
        )

        await queryClient.invalidateQueries({ queryKey: ['events'] })
        toast.success(isEditing ? 'Evento actualizado' : 'Evento creado')
        onCreated?.(response.data)
        onOpenChange(false)
      } catch (submitError) {
        setError(errorMessage(submitError))
      }
    },
  })

  useEffect(() => {
    if (!open) return

    setError(null)
    form.reset({
      name: event?.name ?? '',
      startsAt: toLocalInput(event?.startsAt ?? null),
      endsAt: toLocalInput(event?.endsAt ?? null),
      notes: event?.notes ?? '',
    })
  }, [open, event?.id])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl border-black/10 sm:max-w-lg">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-2xl bg-[#BCD86C]">
            {isEditing ? (
              <Pencil className="size-4 text-[#0A0A0A]" />
            ) : (
              <CalendarPlus className="size-4 text-[#0A0A0A]" />
            )}
          </div>
          <DialogTitle>{isEditing ? 'Editar evento' : 'Nuevo evento'}</DialogTitle>
          <DialogDescription>
            Los eventos agrupan y etiquetan las ventas de un mismo día o actividad. Puedes
            seleccionarlo al cobrar en el punto de venta.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-5"
          onSubmit={(submitEvent) => {
            submitEvent.preventDefault()
            submitEvent.stopPropagation()
            void form.handleSubmit()
          }}
        >
          <form.Field
            name="name"
            children={(field) => (
              <div className="space-y-2">
                <Label htmlFor={field.name}>Nombre del evento</Label>
                <Input
                  id={field.name}
                  name={field.name}
                  placeholder="Ej. Bazar de Navidad"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(changeEvent) => field.handleChange(changeEvent.target.value)}
                  className="h-11 rounded-xl border-black/15"
                  maxLength={120}
                  required
                />
              </div>
            )}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <form.Field
              name="startsAt"
              children={(field) => (
                <div className="space-y-2">
                  <Label htmlFor={field.name}>Inicio (opcional)</Label>
                  <Input
                    id={field.name}
                    name={field.name}
                    type="datetime-local"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(changeEvent) => field.handleChange(changeEvent.target.value)}
                    className="h-11 rounded-xl border-black/15"
                  />
                </div>
              )}
            />

            <form.Field
              name="endsAt"
              children={(field) => (
                <div className="space-y-2">
                  <Label htmlFor={field.name}>Cierre (opcional)</Label>
                  <Input
                    id={field.name}
                    name={field.name}
                    type="datetime-local"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(changeEvent) => field.handleChange(changeEvent.target.value)}
                    className="h-11 rounded-xl border-black/15"
                  />
                </div>
              )}
            />
          </div>

          <form.Field
            name="notes"
            children={(field) => (
              <div className="space-y-2">
                <Label htmlFor={field.name}>Notas (opcional)</Label>
                <Textarea
                  id={field.name}
                  name={field.name}
                  placeholder="Lugar, responsables o detalles del evento."
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(changeEvent) => field.handleChange(changeEvent.target.value)}
                />
              </div>
            )}
          />

          {error ? (
            <div className="rounded-xl border border-black/10 bg-black/[0.03] px-3.5 py-3 text-sm">
              {error}
            </div>
          ) : null}

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="rounded-xl border-black/10"
            >
              Cancelar
            </Button>
            <form.Subscribe
              selector={(state) => [state.canSubmit, state.isSubmitting] as const}
              children={([canSubmit, isSubmitting]) => (
                <Button
                  type="submit"
                  disabled={!canSubmit || isSubmitting}
                  className="rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85"
                >
                  {isSubmitting ? <Loader2 className="size-4 animate-spin" /> : null}
                  {isEditing ? 'Guardar cambios' : 'Crear evento'}
                </Button>
              )}
            />
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
