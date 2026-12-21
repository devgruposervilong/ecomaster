import { useDeferredValue, useMemo, useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeft,
  Clock,
  FileSpreadsheet,
  FileText,
  FolderTree,
  History,
  Info,
  Loader2,
  Package,
  Search,
  Upload,
  Wallet,
} from 'lucide-react'
import { toast } from 'sonner'
import type { ChannelPriceSheetRow, Product } from '@ecomaster/shared'
import { PRODUCT_UNIT_LABELS } from '@ecomaster/shared'
import { ChannelPriceCell, ChannelPriceStatusToggle } from '@/components/catalog/channel-price-cell'
import { PriceImportDialog } from '@/components/catalog/price-import-dialog'
import { ProductHistoryDialog } from '@/components/catalog/product-history-dialog'
import { EmptyState } from '@/components/empty-state'
import { PageHeader } from '@/components/page-header'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { errorMessage } from '@/lib/api'
import { exportPriceSheetExcel, exportPriceSheetPdf } from '@/lib/catalog-export'
import { formatDateTime } from '@/lib/format'
import {
  channelPriceSheetQuery,
  channelQuery,
  fetchCatalogProductsAll,
  fetchChannelPriceSheetAll,
  meQuery,
} from '@/lib/queries'

export const Route = createFileRoute('/_app/catalogo/$channelId')({
  component: ChannelPriceSheetPage,
})

const PAGE_SIZE = 20

function ChannelPriceSheetPage() {
  const { channelId } = Route.useParams()
  const me = useQuery(meQuery)
  const isAdmin = me.data?.user.role === 'admin'
  const channel = useQuery(channelQuery(channelId))

  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all')
  const [page, setPage] = useState(1)
  const [importOpen, setImportOpen] = useState(false)
  const [historyRow, setHistoryRow] = useState<ChannelPriceSheetRow | null>(null)
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null)

  const sheet = useQuery(
    channelPriceSheetQuery(channelId, {
      search: deferredSearch.trim() || undefined,
      status: isAdmin && status !== 'all' ? status : undefined,
      page,
      pageSize: PAGE_SIZE,
    }),
  )

  const rows = sheet.data?.data ?? []
  const meta = sheet.data?.meta
  const summary = sheet.data?.summary
  const hasFilters = Boolean(deferredSearch.trim()) || (isAdmin && status !== 'all')

  const historyProduct = useMemo<Product | null>(() => {
    if (!historyRow) return null

    return {
      id: historyRow.productId,
      sku: historyRow.sku,
      barcode: historyRow.barcode,
      name: historyRow.name,
      type: historyRow.type,
      unit: historyRow.unit,
      ivaEnabled: historyRow.ivaEnabled,
      status: historyRow.productStatus,
      trackInventory: false,
      categories: historyRow.categories,
      createdAt: historyRow.updatedAt,
      updatedAt: historyRow.updatedAt,
    }
  }, [historyRow])

  async function fetchExportRows() {
    const response = await fetchChannelPriceSheetAll(channelId, {
      search: deferredSearch.trim() || undefined,
      status: isAdmin && status !== 'all' ? status : undefined,
    })
    return response.data
  }

  async function handleExport(kind: 'excel' | 'pdf') {
    if (!channel.data || exporting !== null) return

    setExporting(kind)

    try {
      if (kind === 'excel') {
        const [data, catalogProducts] = await Promise.all([
          fetchExportRows(),
          fetchCatalogProductsAll(),
        ])

        if (data.length === 0) {
          toast.error('No hay productos para exportar con los filtros actuales.')
          return
        }

        await exportPriceSheetExcel({
          channel: channel.data,
          rows: data,
          catalogProducts,
        })
      } else {
        const data = await fetchExportRows()

        if (data.length === 0) {
          toast.error('No hay productos para exportar con los filtros actuales.')
          return
        }

        await exportPriceSheetPdf({ channel: channel.data, rows: data })
      }

      toast.success('Archivo generado')
    } catch (exportError) {
      toast.error(errorMessage(exportError))
    } finally {
      setExporting(null)
    }
  }

  async function handleDownloadTemplate() {
    if (!channel.data) return

    const [response, catalogProducts] = await Promise.all([
      fetchChannelPriceSheetAll(channelId),
      fetchCatalogProductsAll(),
    ])
    await exportPriceSheetExcel({
      channel: channel.data,
      rows: response.data,
      catalogProducts,
    })
  }

  if (channel.isLoading) {
    return (
      <div className="space-y-5">
        <div className="h-4 w-32 animate-pulse rounded bg-black/[0.05]" />
        <div className="h-9 w-72 animate-pulse rounded bg-black/[0.05]" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-28 animate-pulse rounded-2xl bg-black/[0.04]" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-2xl bg-black/[0.04]" />
      </div>
    )
  }

  if (channel.isError || !channel.data) {
    return (
      <div className="space-y-5">
        <Link
          to="/catalogo"
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-black/40 hover:text-[#0A0A0A]"
        >
          <ArrowLeft className="size-3.5" />
          Catálogo
        </Link>
        <div className="rounded-2xl border border-black/10 bg-white px-5 py-12 text-center">
          <p className="text-sm font-medium text-[#0A0A0A]">
            No pudimos abrir esta lista de precios.
          </p>
          <p className="mt-1 text-xs text-black/45">El canal no existe o no tienes acceso a él.</p>
          <Button asChild variant="outline" className="mt-4 rounded-xl border-black/10">
            <Link to="/catalogo">Volver al catálogo</Link>
          </Button>
        </div>
      </div>
    )
  }

  const currentChannel = channel.data

  return (
    <div className="space-y-5">
      <Link
        to="/catalogo"
        className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-black/40 transition-colors hover:text-[#0A0A0A]"
      >
        <ArrowLeft className="size-3.5" />
        Catálogo
      </Link>

      <PageHeader
        eyebrow="Catálogo · Lista de precios"
        title={currentChannel.name}
        description={`${currentChannel.currency} · ${
          currentChannel.description || 'Precios exclusivos de este canal de ventas.'
        }`}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              className="rounded-xl border-black/10"
              onClick={() => void handleExport('excel')}
              disabled={exporting !== null}
            >
              {exporting === 'excel' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="size-4" />
              )}
              Excel
            </Button>
            <Button
              type="button"
              variant="outline"
              className="rounded-xl border-black/10"
              onClick={() => void handleExport('pdf')}
              disabled={exporting !== null}
            >
              {exporting === 'pdf' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <FileText className="size-4" />
              )}
              PDF
            </Button>
            {isAdmin ? (
              <Button
                type="button"
                onClick={() => setImportOpen(true)}
                className="rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85"
              >
                <Upload className="size-4" />
                Importar precios
              </Button>
            ) : null}
          </>
        }
      />

      {currentChannel.status === 'inactive' ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Este canal está inactivo. Los clientes no verán estos precios hasta que lo actives.
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          icon={Package}
          label="Productos"
          value={summary?.total ?? meta?.total ?? 0}
          hint="En esta lista de precios"
        />
        <SummaryCard
          icon={FolderTree}
          label="Precios activos"
          value={summary?.active ?? 0}
          hint="Disponibles para el canal"
        />
        <SummaryCard
          icon={Wallet}
          label="Moneda"
          value={currentChannel.currency}
          hint="Todos los montos de la lista"
        />
        <SummaryCard
          icon={Clock}
          label="Última actualización"
          value={summary?.lastUpdatedAt ? formatDateTime(summary.lastUpdatedAt) : '—'}
          hint="Último cambio registrado"
        />
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-black/10 bg-white p-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-black/35" />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
            placeholder="Buscar por nombre, SKU o código de barras…"
            className="h-10 rounded-xl border-black/15 pl-10"
          />
        </div>

        {isAdmin ? (
          <Select
            value={status}
            onValueChange={(value) => {
              setStatus(value as typeof status)
              setPage(1)
            }}
          >
            <SelectTrigger className="h-10 w-full rounded-xl border-black/15 sm:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos los estados</SelectItem>
              <SelectItem value="active">Precios activos</SelectItem>
              <SelectItem value="inactive">Precios inactivos</SelectItem>
            </SelectContent>
          </Select>
        ) : null}
      </div>

      <div className="overflow-hidden rounded-2xl border border-black/10 bg-white">
        {sheet.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="h-14 animate-pulse rounded-xl bg-black/[0.04]" />
            ))}
          </div>
        ) : sheet.isError ? (
          <div className="px-5 py-10 text-center text-sm text-black/55">
            No pudimos cargar la lista de precios. Intenta de nuevo.
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Package}
            title={hasFilters ? 'No hay resultados' : 'Esta lista todavía no tiene precios'}
            description={
              hasFilters
                ? 'Prueba con otro término de búsqueda o cambia el filtro de estado.'
                : isAdmin
                  ? 'Importa un Excel con los SKU y precios para cargar la lista de este canal.'
                  : 'Ecomaster todavía no cargó precios en tu canal.'
            }
            action={
              hasFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-xl border-black/10"
                  onClick={() => {
                    setSearch('')
                    setStatus('all')
                    setPage(1)
                  }}
                >
                  Limpiar filtros
                </Button>
              ) : isAdmin ? (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    onClick={() => setImportOpen(true)}
                    className="rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85"
                  >
                    <Upload className="size-4" />
                    Importar precios
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-xl border-black/10"
                    onClick={() => void handleDownloadTemplate()}
                  >
                    <FileSpreadsheet className="size-4" />
                    Descargar plantilla
                  </Button>
                </div>
              ) : undefined
            }
            className="border-0"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1120px] text-left">
              <thead className="bg-black/[0.02]">
                <tr>
                  <th className="w-[300px] px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35">
                    Producto
                  </th>
                  <th className="w-[90px] px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35">
                    Unidad
                  </th>
                  <th className="w-[160px] px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35">
                    Categorías
                  </th>
                  <th className="w-[80px] px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35">
                    IVA
                  </th>
                  <th className="w-[140px] px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35">
                    Precio
                  </th>
                  <th className="w-[140px] px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35">
                    Estado del precio
                  </th>
                  <th className="w-[120px] px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35">
                    Actualizado
                  </th>
                  <th className="w-[80px] px-4 py-3 text-right text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.itemId}
                    className="border-t border-black/[0.06] hover:bg-black/[0.015]"
                  >
                    <td className="px-4 py-3 align-top">
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-black/[0.04]">
                          <Package className="size-4 text-black/45" />
                        </div>
                        <div className="min-w-0">
                          <p
                            className="whitespace-normal break-words text-[13px] font-medium leading-[18px] text-[#0A0A0A]"
                            title={row.name}
                          >
                            {row.name}
                          </p>
                          <p className="truncate text-[11px] text-black/40">
                            {row.sku}
                            {row.barcode ? ` · ${row.barcode}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 align-top">
                      <span
                        className="inline-flex items-center rounded-full bg-black/[0.04] px-2.5 py-1 text-[11px] font-medium text-black/60"
                        title={`Unidad de medida: ${PRODUCT_UNIT_LABELS[row.unit]}`}
                      >
                        {row.unit}
                      </span>
                    </td>
                    <td className="px-4 py-3 align-top">
                      {row.categories.length === 0 ? (
                        <span className="text-[11px] text-black/30">Sin categoría</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {row.categories.map((category) => (
                            <span
                              key={category.id}
                              className="inline-block max-w-full truncate rounded-full bg-black/[0.04] px-2 py-0.5 text-[10px] font-medium leading-4 text-black/55"
                              title={category.name}
                            >
                              {category.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 align-top">
                      <div title={row.ivaEnabled ? 'IVA activo (16%)' : 'IVA inactivo (exento)'}>
                        <StatusBadge status={row.ivaEnabled ? 'active' : 'inactive'} />
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <ChannelPriceCell
                        channelId={channelId}
                        row={row}
                        currency={currentChannel.currency}
                        readOnly={!isAdmin}
                      />
                    </td>
                    <td className="px-4 py-3 align-top">
                      <ChannelPriceStatusToggle
                        channelId={channelId}
                        row={row}
                        readOnly={!isAdmin}
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 align-top text-[11px] text-black/45">
                      {formatDateTime(row.updatedAt)}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="rounded-lg text-black/45 hover:text-[#0A0A0A]"
                          onClick={() => setHistoryRow(row)}
                          title="Historial de precios"
                        >
                          <History className="size-4" />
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
              Página {meta.page} de {meta.totalPages} · {meta.total} producto(s)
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

      <p className="flex items-start gap-2 text-[11px] leading-5 text-black/40">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        Descarga el Excel, edita la columna Precio y vuelve a subirlo para actualizar la lista de
        forma automática. Los cambios se aplican solo a este canal y quedan registrados en el
        historial.
      </p>

      <PriceImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        channel={currentChannel}
        onDownloadTemplate={handleDownloadTemplate}
      />

      <ProductHistoryDialog
        open={Boolean(historyRow)}
        onOpenChange={(next) => {
          if (!next) setHistoryRow(null)
        }}
        product={historyProduct}
        channels={[currentChannel]}
        initialChannelId={channelId}
      />
    </div>
  )
}

function SummaryCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Package
  label: string
  value: string | number
  hint: string
}) {
  return (
    <div className="rounded-2xl border border-black/10 bg-white p-4">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-black/35">
          {label}
        </p>
        <Icon className="size-4 text-black/30" />
      </div>
      <p className="mt-3 truncate text-2xl font-semibold tracking-[-0.03em] text-[#0A0A0A]">
        {value}
      </p>
      <p className="mt-1 truncate text-[11px] text-black/40">{hint}</p>
    </div>
  )
}
