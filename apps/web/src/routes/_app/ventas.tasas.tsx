import { useState } from 'react'
import { Link, Navigate, createFileRoute } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CalendarRange, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { ExchangeRate } from '@ecomaster/shared'
import { EXCHANGE_RATE_SOURCE_LABELS } from '@ecomaster/shared'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { EmptyState } from '@/components/empty-state'
import { PageHeader } from '@/components/page-header'
import { ExchangeRateFormDialog } from '@/components/sales/exchange-rate-form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { apiFetch, errorMessage } from '@/lib/api'
import { useMe } from '@/lib/auth-context'
import { formatDate, formatDateTime, formatRate } from '@/lib/format'
import { exchangeRatesQuery } from '@/lib/queries'

export const Route = createFileRoute('/_app/ventas/tasas')({
  component: ExchangeRatesPage,
})

const PAGE_SIZE = 20

function ExchangeRatesPage() {
  const me = useMe()
  if (me.user.role !== 'admin') return <Navigate to="/ventas" replace />
  return <ExchangeRatesPageContent />
}

function ExchangeRatesPageContent() {
  const queryClient = useQueryClient()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ExchangeRate | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ExchangeRate | null>(null)

  const rates = useQuery(
    exchangeRatesQuery({
      from: from || undefined,
      to: to || undefined,
      page,
      pageSize: PAGE_SIZE,
    }),
  )
  const latestRates = useQuery(exchangeRatesQuery({ page: 1, pageSize: 1 }))

  const remove = useMutation({
    mutationFn: (rate: ExchangeRate) =>
      apiFetch(`/api/exchange-rates/${rate.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['exchange-rates'] })
      await queryClient.invalidateQueries({ queryKey: ['sales-rate'] })
      toast.success('Tasa eliminada')
      setDeleteTarget(null)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const rows = rates.data?.data ?? []
  const meta = rates.data?.meta
  const latest = latestRates.data?.data[0] ?? null

  function openCreate() {
    setEditing(null)
    setFormOpen(true)
  }

  function openEdit(rate: ExchangeRate) {
    setEditing(rate)
    setFormOpen(true)
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Ventas"
        title="Tasas BCV"
        description="La tasa del día se congela en cada venta. Si una fecha no tiene tasa, se usa la última publicada antes de ese día."
        actions={
          <>
            <Button asChild variant="outline" className="rounded-xl border-black/15">
              <Link to="/ventas">
                <ArrowLeft className="size-4" />
                Punto de venta
              </Link>
            </Button>
            <Button
              type="button"
              onClick={openCreate}
              className="rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85"
            >
              <Plus className="size-4" />
              Nueva tasa
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-black/10 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-black/35">
              Tasa USD más reciente
            </p>
            <CalendarRange className="size-4 text-black/30" />
          </div>
          <p className="mt-3 text-2xl font-semibold tabular-nums tracking-[-0.03em] text-[#0A0A0A]">
            {latest ? formatRate(latest.usdRate) : '—'}
          </p>
          <p className="mt-1 text-[11px] text-black/40">
            {latest ? formatDate(latest.date) : 'Sin tasas registradas'}
          </p>
        </div>

        <div className="rounded-2xl border border-black/10 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-black/35">
              Tasa EUR más reciente
            </p>
            <CalendarRange className="size-4 text-black/30" />
          </div>
          <p className="mt-3 text-2xl font-semibold tabular-nums tracking-[-0.03em] text-[#0A0A0A]">
            {latest ? formatRate(latest.eurRate) : '—'}
          </p>
          <p className="mt-1 text-[11px] text-black/40">
            {latest ? formatDate(latest.date) : 'Sin tasas registradas'}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-black/10 bg-white p-3 sm:flex-row sm:items-center">
        {' '}
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <Input
            type="date"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value)
              setPage(1)
            }}
            className="h-10 rounded-xl border-black/15 sm:w-44"
            aria-label="Desde"
          />
          <Input
            type="date"
            value={to}
            onChange={(event) => {
              setTo(event.target.value)
              setPage(1)
            }}
            className="h-10 rounded-xl border-black/15 sm:w-44"
            aria-label="Hasta"
          />
        </div>
        <p className="text-[11px] text-black/40">
          {meta ? `${meta.total} tasa(s) registrada(s)` : 'Cargando tasas…'}
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-black/10 bg-white">
        {rates.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="h-14 animate-pulse rounded-xl bg-black/[0.04]" />
            ))}
          </div>
        ) : rates.isError ? (
          <div className="px-5 py-10 text-center text-sm text-black/55">
            No pudimos cargar las tasas. Intenta de nuevo.
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={CalendarRange}
            title="Todavía no hay tasas para este período"
            description="Registra la tasa BCV para que las ventas de esa fecha puedan calcular sus totales en bolívares."
            action={
              <Button
                type="button"
                onClick={openCreate}
                className="rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85"
              >
                <Plus className="size-4" />
                Registrar tasa
              </Button>
            }
            className="border-0"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead className="bg-black/[0.02]">
                <tr>
                  <th className="px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35">
                    Fecha
                  </th>
                  <th className="px-4 py-3 text-right text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35">
                    Tasa USD
                  </th>
                  <th className="px-4 py-3 text-right text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35">
                    Tasa EUR
                  </th>
                  <th className="px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35">
                    Origen
                  </th>
                  <th className="px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35">
                    Actualizada
                  </th>
                  <th className="px-4 py-3 text-right text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((rate) => (
                  <tr key={rate.id} className="border-t border-black/[0.06] hover:bg-black/[0.015]">
                    <td className="px-4 py-3">
                      <p className="text-[12.5px] font-medium text-[#0A0A0A]">
                        {formatDate(rate.date)}
                      </p>
                      <p className="text-[10.5px] tabular-nums text-black/35">{rate.date}</p>
                    </td>
                    <td className="px-4 py-3 text-right text-[12.5px] font-semibold tabular-nums text-[#0A0A0A]">
                      {formatRate(rate.usdRate)}
                    </td>
                    <td className="px-4 py-3 text-right text-[12.5px] tabular-nums text-black/65">
                      {formatRate(rate.eurRate)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded-full bg-black/[0.04] px-2.5 py-1 text-[10.5px] font-medium text-black/55">
                        {EXCHANGE_RATE_SOURCE_LABELS[rate.source]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-black/45">
                      {formatDateTime(rate.updatedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="rounded-lg text-black/45 hover:text-[#0A0A0A]"
                          onClick={() => openEdit(rate)}
                          title="Editar tasa"
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="rounded-lg text-black/45 hover:text-red-600"
                          onClick={() => setDeleteTarget(rate)}
                          title="Eliminar tasa"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {meta && meta.totalPages > 1 ? (
          <div className="flex items-center justify-between border-t border-black/[0.06] px-4 py-3">
            <p className="text-xs text-black/45">
              Página {meta.page} de {meta.totalPages} · {meta.total} tasa(s)
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-lg border-black/10"
                disabled={meta.page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                Anterior
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-lg border-black/10"
                disabled={meta.page >= meta.totalPages}
                onClick={() => setPage((current) => current + 1)}
              >
                Siguiente
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      <p className="text-[11px] leading-5 text-black/40">
        Las ventas guardan su propia copia de la tasa, así que editar o eliminar una tasa no cambia
        los totales de ventas ya registradas.
      </p>

      <ExchangeRateFormDialog
        open={formOpen}
        onOpenChange={(next) => {
          setFormOpen(next)
          if (!next) setEditing(null)
        }}
        rate={editing}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(next) => {
          if (!next) setDeleteTarget(null)
        }}
        title="Eliminar tasa"
        description={
          deleteTarget
            ? `Se eliminará la tasa BCV del ${formatDate(deleteTarget.date)}. Las ventas ya registradas conservarán la tasa con la que se cobraron.`
            : ''
        }
        confirmLabel="Eliminar"
        destructive
        isPending={remove.isPending}
        onConfirm={() => {
          if (deleteTarget) remove.mutate(deleteTarget)
        }}
      />
    </div>
  )
}
