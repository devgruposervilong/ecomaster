import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowRight,
  Download,
  FileSpreadsheet,
  FileUp,
  Loader2,
  Upload,
} from 'lucide-react'
import { toast } from 'sonner'
import type { Channel, ChannelPriceImportResult } from '@ecomaster/shared'
import { CHANNEL_PRICE_IMPORT_STATUS_LABELS } from '@ecomaster/shared'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ApiError, apiFetch, errorMessage, jsonBody } from '@/lib/api'
import { parsePriceImportFile, type ParsedPriceImport } from '@/lib/catalog-import'
import { formatAmount } from '@/lib/format'
import { cn } from '@/lib/utils'

export function PriceImportDialog({
  open,
  onOpenChange,
  channel,
  onDownloadTemplate,
  onImported,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  channel: Channel
  onDownloadTemplate: () => Promise<void>
  onImported?: (result: ChannelPriceImportResult) => void
}) {
  const queryClient = useQueryClient()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [parsed, setParsed] = useState<ParsedPriceImport | null>(null)
  const [preview, setPreview] = useState<ChannelPriceImportResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [parsing, setParsing] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [applying, setApplying] = useState(false)
  const [downloading, setDownloading] = useState(false)

  const busy = parsing || previewing
  const canApply =
    preview !== null &&
    preview.summary.errors === 0 &&
    preview.summary.create + preview.summary.update > 0 &&
    !busy &&
    !applying

  useEffect(() => {
    if (open) return

    setDragging(false)
    setParsed(null)
    setPreview(null)
    setError(null)
    setParsing(false)
    setPreviewing(false)
    setApplying(false)
  }, [open])

  async function runPreview(file: ParsedPriceImport) {
    setPreviewing(true)
    setError(null)

    try {
      const response = await apiFetch<{ data: ChannelPriceImportResult }>(
        `/api/catalog/channels/${channel.id}/prices/import`,
        {
          method: 'POST',
          body: jsonBody({
            items: file.items,
            dryRun: true,
            fileName: file.fileName,
          }),
        },
      )
      setPreview(response.data)
    } catch (previewError) {
      setError(errorMessage(previewError))
    } finally {
      setPreviewing(false)
    }
  }

  async function handleFile(file: File) {
    setError(null)
    setPreview(null)
    setParsed(null)
    setParsing(true)

    try {
      const result = await parsePriceImportFile(file)
      setParsed(result)
      await runPreview(result)
    } catch (parseError) {
      setError(errorMessage(parseError))
    } finally {
      setParsing(false)
    }
  }

  async function handleApply() {
    if (!parsed || !preview || preview.summary.errors > 0) return

    setApplying(true)
    setError(null)

    try {
      const response = await apiFetch<{ data: ChannelPriceImportResult }>(
        `/api/catalog/channels/${channel.id}/prices/import`,
        {
          method: 'POST',
          body: jsonBody({
            items: parsed.items,
            dryRun: false,
            fileName: parsed.fileName,
          }),
        },
      )

      const updated = response.data.summary.create + response.data.summary.update

      await queryClient.invalidateQueries({ queryKey: ['channel-price-sheet', channel.id] })
      await queryClient.invalidateQueries({ queryKey: ['products'] })
      await queryClient.invalidateQueries({ queryKey: ['channel-prices', channel.id] })
      await queryClient.invalidateQueries({ queryKey: ['channels'] })
      await queryClient.invalidateQueries({ queryKey: ['product-history'] })

      toast.success(
        updated === 1
          ? 'Se actualizó 1 precio del canal'
          : `Se actualizaron ${updated} precios del canal`,
      )
      onImported?.(response.data)
      onOpenChange(false)
    } catch (applyError) {
      if (applyError instanceof ApiError && applyError.code === 'IMPORT_HAS_ERRORS') {
        await runPreview(parsed)
      } else {
        setError(errorMessage(applyError))
      }
    } finally {
      setApplying(false)
    }
  }

  async function handleDownloadTemplate() {
    setDownloading(true)
    setError(null)

    try {
      await onDownloadTemplate()
    } catch (downloadError) {
      setError(errorMessage(downloadError))
    } finally {
      setDownloading(false)
    }
  }

  const errorRows = preview?.rows.filter((row) => row.status === 'error') ?? []
  const previewRows = (
    preview && preview.summary.errors > 0 ? errorRows : (preview?.rows ?? [])
  ).slice(0, 200)
  const previewTotal =
    preview && preview.summary.errors > 0 ? preview.summary.errors : (preview?.rows.length ?? 0)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl border-black/10 sm:max-w-3xl">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-2xl bg-[#BCD86C]">
            <FileUp className="size-4 text-[#0A0A0A]" />
          </div>
          <DialogTitle>Importar cambios de precios</DialogTitle>
          <DialogDescription>
            Canal <span className="font-medium text-[#0A0A0A]">{channel.name}</span> ·{' '}
            {channel.currency}. El archivo se valida antes de aplicar los cambios y solo afecta a
            este canal.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-xl border border-black/10 bg-black/[0.02] px-3.5 py-3 text-[12px] leading-5 text-black/55">
          El Excel debe tener las columnas <strong className="text-[#0A0A0A]">SKU</strong> y{' '}
          <strong className="text-[#0A0A0A]">Precio</strong>. Descarga la plantilla para conservar
          el formato y editar solo los montos.
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              inputRef.current?.click()
            }
          }}
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            const file = event.dataTransfer.files?.[0]
            if (file) void handleFile(file)
          }}
          className={cn(
            'flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-8 text-center transition-colors',
            dragging
              ? 'border-[#BCD86C] bg-[#BCD86C]/10'
              : 'border-black/15 bg-white hover:border-black/25 hover:bg-black/[0.015]',
          )}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xlsm"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void handleFile(file)
            }}
          />
          {busy ? (
            <Loader2 className="size-6 animate-spin text-black/35" />
          ) : (
            <FileSpreadsheet className="size-6 text-black/35" />
          )}
          <p className="mt-2 text-[13px] font-medium text-[#0A0A0A]">
            {busy ? 'Validando archivo…' : 'Arrastra el Excel aquí o haz clic para seleccionarlo'}
          </p>
          <p className="mt-1 text-[11px] text-black/40">.xlsx o .xlsm · máximo 5000 filas</p>
        </div>

        {parsed ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/10 bg-white px-3.5 py-2.5 text-[12px]">
            <div className="min-w-0">
              <p className="truncate font-medium text-[#0A0A0A]">{parsed.fileName}</p>
              <p className="text-[11px] text-black/40">
                Hoja {parsed.sheetName} · {parsed.items.length} fila(s)
                {parsed.ignoredRows > 0 ? ` · ${parsed.ignoredRows} fila(s) vacía(s)` : ''}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-lg border-black/10"
              onClick={() => inputRef.current?.click()}
              disabled={busy || applying}
            >
              Cambiar archivo
            </Button>
          </div>
        ) : null}

        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-[12px] leading-5 text-red-700">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <p>{error}</p>
          </div>
        ) : null}

        {previewing ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-black/10 bg-white py-6 text-sm text-black/45">
            <Loader2 className="size-4 animate-spin" />
            Comparando precios…
          </div>
        ) : null}

        {preview && !previewing ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <SummaryChip label="Filas" value={preview.summary.total} />
              <SummaryChip label="Nuevos" value={preview.summary.create} tone="blue" />
              <SummaryChip label="Actualiza" value={preview.summary.update} tone="amber" />
              <SummaryChip label="Sin cambios" value={preview.summary.unchanged} tone="gray" />
            </div>

            {preview.summary.errors > 0 ? (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[12px] leading-5 text-amber-800">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <p>
                  Hay {preview.summary.errors} fila(s) con error. Corrige el archivo y vuelve a
                  subirlo: no se aplicará ningún cambio hasta que todas las filas sean válidas.
                </p>
              </div>
            ) : preview.summary.create + preview.summary.update === 0 ? (
              <div className="rounded-xl border border-black/10 bg-black/[0.02] px-3.5 py-3 text-[12px] text-black/55">
                No hay cambios de precio para aplicar. Los montos del archivo coinciden con los
                actuales.
              </div>
            ) : null}

            {preview.summary.errors > 0 ? (
              <p className="text-[11px] font-medium text-amber-800">
                Filas con error para corregir en el Excel:
              </p>
            ) : null}

            <div className="max-h-[300px] overflow-auto rounded-xl border border-black/10 bg-white">
              <table className="w-full min-w-[720px] text-left text-[12px]">
                <thead className="sticky top-0 bg-black/[0.03]">
                  <tr>
                    <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-black/40">
                      Fila
                    </th>
                    <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-black/40">
                      SKU
                    </th>
                    <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-black/40">
                      Producto
                    </th>
                    <th className="px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.12em] text-black/40">
                      Actual
                    </th>
                    <th className="px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.12em] text-black/40">
                      Nuevo
                    </th>
                    <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-black/40">
                      Estado
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {previewRows.map((row, index) => (
                    <tr
                      key={`${row.row ?? index}-${row.sku}`}
                      className="border-t border-black/[0.05] align-top"
                    >
                      <td className="px-3 py-2 tabular-nums text-black/40">{row.row ?? '—'}</td>
                      <td className="px-3 py-2 font-medium text-[#0A0A0A]">{row.sku || '—'}</td>
                      <td className="max-w-[240px] px-3 py-2 text-black/65">
                        <p className="truncate" title={row.productName ?? undefined}>
                          {row.productName ?? '—'}
                        </p>
                        {row.message ? (
                          <p className="mt-0.5 text-[10px] leading-4 text-red-600">{row.message}</p>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-black/45">
                        {row.currentPrice === null
                          ? '—'
                          : formatAmount(row.currentPrice, channel.currency)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums font-semibold text-[#0A0A0A]">
                        {row.newPrice === null ? (
                          '—'
                        ) : row.status === 'update' ? (
                          <span className="inline-flex items-center gap-1.5">
                            <ArrowRight className="size-3 text-black/30" />
                            {formatAmount(row.newPrice, channel.currency)}
                          </span>
                        ) : (
                          formatAmount(row.newPrice, channel.currency)
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <StatusChip status={row.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {previewTotal > previewRows.length ? (
              <p className="text-[11px] text-black/40">
                Mostrando las primeras {previewRows.length} de {previewTotal}{' '}
                {preview.summary.errors > 0 ? 'filas con error' : 'filas'}.
              </p>
            ) : null}
          </div>
        ) : null}

        <DialogFooter className="gap-2 pt-2 sm:justify-between">
          <Button
            type="button"
            variant="outline"
            className="rounded-xl border-black/10"
            onClick={() => void handleDownloadTemplate()}
            disabled={downloading || applying}
          >
            {downloading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Download className="size-4" />
            )}
            Descargar plantilla
          </Button>

          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              className="rounded-xl border-black/10"
              onClick={() => onOpenChange(false)}
              disabled={applying}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              className="rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85"
              onClick={() => void handleApply()}
              disabled={!canApply}
            >
              {applying ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Upload className="size-4" />
              )}
              {applying
                ? 'Aplicando…'
                : preview
                  ? `Aplicar ${preview.summary.create + preview.summary.update} cambio(s)`
                  : 'Aplicar cambios'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function SummaryChip({
  label,
  value,
  tone = 'default',
}: {
  label: string
  value: number
  tone?: 'default' | 'blue' | 'amber' | 'gray'
}) {
  return (
    <div
      className={cn(
        'rounded-xl border px-3 py-2',
        tone === 'blue'
          ? 'border-sky-200 bg-sky-50'
          : tone === 'amber'
            ? 'border-amber-200 bg-amber-50'
            : tone === 'gray'
              ? 'border-black/10 bg-black/[0.03]'
              : 'border-black/10 bg-white',
      )}
    >
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-black/40">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums text-[#0A0A0A]">{value}</p>
    </div>
  )
}

function StatusChip({ status }: { status: ChannelPriceImportResult['rows'][number]['status'] }) {
  const className =
    status === 'create'
      ? 'bg-sky-100 text-sky-800'
      : status === 'update'
        ? 'bg-amber-100 text-amber-800'
        : status === 'unchanged'
          ? 'bg-black/[0.06] text-black/55'
          : 'bg-red-100 text-red-700'

  return (
    <span
      className={cn('inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold', className)}
    >
      {CHANNEL_PRICE_IMPORT_STATUS_LABELS[status]}
    </span>
  )
}
