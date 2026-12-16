import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CalendarRange, Loader2, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import type { ExchangeRate } from '@ecomaster/shared'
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
import { apiFetch, errorMessage, jsonBody } from '@/lib/api'
import { toBusinessDate } from '@/lib/dates'

function parseRate(value: string) {
  const parsed = Number(value.trim().replace(',', '.'))
  return Number.isFinite(parsed) ? parsed : null
}

export function ExchangeRateFormDialog({
  open,
  onOpenChange,
  rate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  rate?: ExchangeRate | null
}) {
  const queryClient = useQueryClient()
  const isEditing = Boolean(rate)
  const [date, setDate] = useState(() => toBusinessDate())
  const [usdRate, setUsdRate] = useState('')
  const [eurRate, setEurRate] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return

    setDate(rate?.date ?? toBusinessDate())
    setUsdRate(rate ? String(rate.usdRate) : '')
    setEurRate(rate ? String(rate.eurRate) : '')
    setError(null)
    setSubmitting(false)
  }, [open, rate?.id])

  async function submit() {
    setError(null)

    const usd = parseRate(usdRate)
    const eur = parseRate(eurRate)

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Selecciona una fecha válida.')
      return
    }
    if (usd === null || usd <= 0) {
      setError('Indica una tasa USD mayor a 0.')
      return
    }
    if (eur === null || eur <= 0) {
      setError('Indica una tasa EUR mayor a 0.')
      return
    }

    setSubmitting(true)

    try {
      await apiFetch(isEditing ? `/api/exchange-rates/${rate!.id}` : '/api/exchange-rates', {
        method: isEditing ? 'PATCH' : 'POST',
        body: jsonBody({
          date,
          usdRate: usd,
          eurRate: eur,
        }),
      })

      await queryClient.invalidateQueries({ queryKey: ['exchange-rates'] })
      await queryClient.invalidateQueries({ queryKey: ['sales-rate'] })
      toast.success(isEditing ? 'Tasa actualizada' : 'Tasa registrada')
      onOpenChange(false)
    } catch (submitError) {
      setError(errorMessage(submitError))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl border-black/10 sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-2xl bg-[#BCD86C]">
            {isEditing ? (
              <Pencil className="size-4 text-[#0A0A0A]" />
            ) : (
              <CalendarRange className="size-4 text-[#0A0A0A]" />
            )}
          </div>
          <DialogTitle>{isEditing ? 'Editar tasa BCV' : 'Nueva tasa BCV'}</DialogTitle>
          <DialogDescription>
            La tasa se aplica a las ventas de esa fecha. Si un día no tiene tasa, se usa la última
            publicada antes de esa fecha.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="exchange-rate-date">Fecha de la tasa</Label>
            <Input
              id="exchange-rate-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="h-11 rounded-xl border-black/15"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="exchange-rate-usd">Tasa USD</Label>
              <Input
                id="exchange-rate-usd"
                value={usdRate}
                onChange={(event) => setUsdRate(event.target.value)}
                placeholder="Ej. 848,5458"
                inputMode="decimal"
                className="h-11 rounded-xl border-black/15 tabular-nums"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="exchange-rate-eur">Tasa EUR</Label>
              <Input
                id="exchange-rate-eur"
                value={eurRate}
                onChange={(event) => setEurRate(event.target.value)}
                placeholder="Ej. 974,4190"
                inputMode="decimal"
                className="h-11 rounded-xl border-black/15 tabular-nums"
              />
            </div>
          </div>

          <p className="rounded-xl bg-black/[0.03] px-3 py-2.5 text-[11px] leading-5 text-black/45">
            Puedes escribir la tasa con coma o con punto decimal. Se guarda como tasa oficial del
            BCV para la fecha indicada.
          </p>

          {error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-[12px] text-red-700">
              {error}
            </div>
          ) : null}
        </div>

        <DialogFooter className="gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
            className="rounded-xl border-black/10"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => void submit()}
            disabled={submitting}
            className="rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85"
          >
            {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
            {isEditing ? 'Guardar cambios' : 'Registrar tasa'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
