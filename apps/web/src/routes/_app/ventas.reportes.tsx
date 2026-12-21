import { useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import {
  BarChart3,
  CalendarRange,
  ChevronDown,
  ChevronRight,
  Eye,
  PackageSearch,
  ReceiptText,
  Search,
  ShoppingCart,
} from 'lucide-react'
import type {
  CombinedSaleReport,
  ProductSalesMovement,
  SalesReportSummary,
} from '@ecomaster/shared'
import {
  PAYMENT_STATUS_LABELS,
  PRODUCT_TYPE_LABELS,
  SALE_STATUS_LABELS,
} from '@ecomaster/shared'
import { EmptyState } from '@/components/empty-state'
import { PageHeader } from '@/components/page-header'
import { SaleDetailDialog } from '@/components/sales/sale-detail-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatAmount, formatDateTime } from '@/lib/format'
import {
  combinedSalesReportQuery,
  meQuery,
  productSalesReportQuery,
  salesHeadersReportQuery,
  salesItemsReportQuery,
  salesSellerOptionsQuery,
} from '@/lib/queries'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/_app/ventas/reportes')({
  component: SalesReportsPage,
})

const PAGE_SIZE = 20

type ReportTab = 'sales' | 'items' | 'combined' | 'products'

function statusClass(status: string) {
  if (status === 'confirmed' || status === 'paid') return 'bg-[#BCD86C] text-[#0A0A0A]'
  if (status === 'cancelled') return 'bg-black/[0.06] text-black/55'
  if (status === 'partial') return 'bg-amber-100 text-amber-800'
  return 'bg-black/[0.04] text-black/55'
}

function SummaryCards({ summary }: { summary: SalesReportSummary }) {
  const items = [
    { label: 'Ventas', value: summary.sales.toLocaleString('es-VE') },
    { label: 'Líneas', value: summary.lines.toLocaleString('es-VE') },
    { label: 'Unidades', value: summary.units.toLocaleString('es-VE') },
    { label: 'Total Bs.', value: formatAmount(summary.totalVes, 'VES') },
  ]

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="rounded-2xl border border-black/10 bg-white px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35">
            {item.label}
          </p>
          <p className="mt-1 text-[18px] font-semibold tabular-nums text-[#0A0A0A]">
            {item.value}
          </p>
        </div>
      ))}
    </div>
  )
}

function Pagination({
  page,
  totalPages,
  total,
  onChange,
}: {
  page: number
  totalPages: number
  total: number
  onChange: (page: number) => void
}) {
  if (totalPages <= 1) return null

  return (
    <div className="flex items-center justify-between border-t border-black/[0.06] px-4 py-3">
      <p className="text-xs text-black/45">
        Página {page} de {totalPages} · {total} registro(s)
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-lg border-black/10"
          disabled={page <= 1}
          onClick={() => onChange(Math.max(1, page - 1))}
        >
          Anterior
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-lg border-black/10"
          disabled={page >= totalPages}
          onClick={() => onChange(page + 1)}
        >
          Siguiente
        </Button>
      </div>
    </div>
  )
}

function SalesReportsPage() {
  const me = useQuery(meQuery)
  const sellers = useQuery(salesSellerOptionsQuery)
  const [tab, setTab] = useState<ReportTab>('sales')
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [sellerId, setSellerId] = useState('all')
  const [status, setStatus] = useState<'confirmed' | 'all'>('confirmed')
  const [page, setPage] = useState(1)
  const [productId, setProductId] = useState<string | null>(null)
  const [productName, setProductName] = useState<string | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})

  const params = {
    search: search.trim() || undefined,
    from: from || undefined,
    to: to || undefined,
    sellerId: sellerId === 'all' ? undefined : sellerId,
    status: status === 'all' ? undefined : status,
    page,
    pageSize: PAGE_SIZE,
  }

  const headers = useQuery({ ...salesHeadersReportQuery(params), enabled: tab === 'sales' })
  const items = useQuery({
    ...salesItemsReportQuery({ ...params, productId: productId ?? undefined }),
    enabled: tab === 'items',
  })
  const combined = useQuery({ ...combinedSalesReportQuery(params), enabled: tab === 'combined' })
  const products = useQuery({ ...productSalesReportQuery(params), enabled: tab === 'products' })

  const active =
    tab === 'sales' ? headers : tab === 'items' ? items : tab === 'combined' ? combined : products
  const summary = active.data?.summary ?? { sales: 0, lines: 0, units: 0, totalVes: 0 }
  const showEur = headers.data?.showEur ?? false

  function changeTab(value: string) {
    setTab(value as ReportTab)
    setPage(1)
  }

  function resetFilters() {
    setSearch('')
    setFrom('')
    setTo('')
    setSellerId('all')
    setStatus('confirmed')
    setProductId(null)
    setProductName(null)
    setPage(1)
  }

  function seeProductMovement(product: ProductSalesMovement) {
    setProductId(product.productId)
    setProductName(`${product.name} (${product.sku})`)
    setPage(1)
    setTab('items')
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Operación"
        title="Reporte"
        description="Consulta las ventas por cabecera, por artículo o juntas, y revisa el movimiento de cada producto."
        actions={
          <>
            {me.data?.user.role === 'admin' ? (
              <Button asChild variant="outline" className="rounded-xl border-black/15">
                <Link to="/ventas/tasas">
                  <CalendarRange className="size-4" />
                  Tasas BCV
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline" className="rounded-xl border-black/15">
              <Link to="/ventas/historial">
                <ReceiptText className="size-4" />
                Historial
              </Link>
            </Button>
            <Button asChild className="rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85">
              <Link to="/ventas">
                <ShoppingCart className="size-4" />
                Nueva venta
              </Link>
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-3 rounded-2xl border border-black/10 bg-white p-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-black/35" />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
            placeholder="Buscar por venta, cliente, vendedor, producto o SKU…"
            className="h-10 rounded-xl border-black/15 pl-10"
          />
        </div>

        <Input
          type="date"
          value={from}
          onChange={(event) => {
            setFrom(event.target.value)
            setPage(1)
          }}
          className="h-10 rounded-xl border-black/15 lg:w-40"
          aria-label="Desde"
        />
        <Input
          type="date"
          value={to}
          onChange={(event) => {
            setTo(event.target.value)
            setPage(1)
          }}
          className="h-10 rounded-xl border-black/15 lg:w-40"
          aria-label="Hasta"
        />
        <Select
          value={sellerId}
          onValueChange={(value) => {
            setSellerId(value)
            setPage(1)
          }}
        >
          <SelectTrigger className="h-10 w-full rounded-xl border-black/15 lg:w-44">
            <SelectValue placeholder="Vendedor" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los vendedores</SelectItem>
            {(sellers.data ?? []).map((seller) => (
              <SelectItem key={seller.id} value={seller.id}>
                {seller.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={status}
          onValueChange={(value) => {
            setStatus(value as typeof status)
            setPage(1)
          }}
        >
          <SelectTrigger className="h-10 w-full rounded-xl border-black/15 lg:w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="confirmed">Confirmadas</SelectItem>
            <SelectItem value="all">Todas</SelectItem>
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="outline"
          onClick={resetFilters}
          className="h-10 rounded-xl border-black/15"
        >
          Limpiar
        </Button>
      </div>

      <SummaryCards summary={summary} />

      {productId && tab === 'items' ? (
        <div className="flex items-center gap-2 rounded-xl border border-[#BCD86C]/50 bg-[#BCD86C]/15 px-3 py-2 text-[12px] text-[#3F4D1F]">
          <PackageSearch className="size-4" />
          <span className="flex-1">
            Movimiento del producto: <strong>{productName ?? productId}</strong>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 rounded-lg text-[11px]"
            onClick={() => {
              setProductId(null)
              setProductName(null)
            }}
          >
            Quitar filtro
          </Button>
        </div>
      ) : null}

      <Tabs value={tab} onValueChange={changeTab}>
        <TabsList className="h-10 w-full justify-start overflow-x-auto rounded-xl border border-black/10 bg-black/[0.02] p-1 sm:w-fit">
          <TabsTrigger value="sales" className="rounded-lg px-3 text-[12px]">
            Por venta
          </TabsTrigger>
          <TabsTrigger value="items" className="rounded-lg px-3 text-[12px]">
            Por artículo
          </TabsTrigger>
          <TabsTrigger value="combined" className="rounded-lg px-3 text-[12px]">
            Cabecera + artículos
          </TabsTrigger>
          <TabsTrigger value="products" className="rounded-lg px-3 text-[12px]">
            Movimiento por producto
          </TabsTrigger>
        </TabsList>

        <TabsContent value="sales" className="mt-3">
          <ReportShell
            loading={headers.isLoading}
            error={headers.isError}
            empty={(headers.data?.data.length ?? 0) === 0}
            emptyTitle="No hay ventas en el período"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1080px] text-left">
                <thead className="bg-black/[0.02]">
                  <tr>
                    {[
                      'Venta',
                      'Cliente',
                      'Vendedor',
                      'Artículos',
                      'Unidades',
                      'Total',
                      'Total VES',
                      ...(showEur ? ['Total EUR'] : []),
                      'Pago',
                      'Estado',
                      'Ver',
                    ].map((label, index) => (
                      <th
                        key={label}
                        className={cn(
                          'px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35',
                          index >= 3 && index <= (showEur ? 7 : 6) ? 'text-right' : '',
                          index === 9 || index === 10 ? 'text-right' : '',
                        )}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {headers.data?.data.map((sale) => (
                    <tr
                      key={sale.id}
                      className="border-t border-black/[0.06] hover:bg-black/[0.015]"
                    >
                      <td className="px-4 py-3">
                        <p className="text-[12.5px] font-medium text-[#0A0A0A]">
                          {formatDateTime(sale.soldAt)}
                        </p>
                        <p className="text-[10.5px] text-black/35">
                          #{sale.id.slice(-8).toUpperCase()}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[12.5px] font-medium text-[#0A0A0A]">
                          {sale.customerName}
                        </p>
                        <p className="text-[10.5px] text-black/40">
                          {sale.partnerName} · {sale.channelName}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[12px] text-[#0A0A0A]">{sale.sellerName || '—'}</p>
                        <p className="text-[10.5px] text-black/40">
                          {sale.warehouseName ?? 'Sin almacén'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right text-[12px] tabular-nums">
                        {sale.itemCount}
                      </td>
                      <td className="px-4 py-3 text-right text-[12px] tabular-nums">
                        {sale.unitCount}
                      </td>
                      <td className="px-4 py-3 text-right text-[12.5px] font-semibold tabular-nums">
                        {formatAmount(sale.amounts[sale.currency]?.total ?? 0, sale.currency)}
                      </td>
                      <td className="px-4 py-3 text-right text-[12px] tabular-nums text-black/60">
                        {formatAmount(sale.amounts.VES?.total ?? 0, 'VES')}
                      </td>
                      {showEur ? (
                        <td className="px-4 py-3 text-right text-[12px] tabular-nums text-black/60">
                          {sale.amounts.EUR ? formatAmount(sale.amounts.EUR.total, 'EUR') : '—'}
                        </td>
                      ) : null}
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-[10.5px] font-medium ${statusClass(sale.paymentStatus)}`}
                        >
                          {PAYMENT_STATUS_LABELS[sale.paymentStatus]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-[10.5px] font-medium ${statusClass(sale.status)}`}
                        >
                          {SALE_STATUS_LABELS[sale.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="rounded-lg text-black/45 hover:text-[#0A0A0A]"
                          onClick={() => setDetailId(sale.id)}
                        >
                          <Eye className="size-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={headers.data?.meta.page ?? 1}
              totalPages={headers.data?.meta.totalPages ?? 1}
              total={headers.data?.meta.total ?? 0}
              onChange={setPage}
            />
          </ReportShell>
        </TabsContent>

        <TabsContent value="items" className="mt-3">
          <ReportShell
            loading={items.isLoading}
            error={items.isError}
            empty={(items.data?.data.length ?? 0) === 0}
            emptyTitle="No hay artículos vendidos en el período"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-left">
                <thead className="bg-black/[0.02]">
                  <tr>
                    {[
                      'Venta',
                      'Producto',
                      'Cliente / vendedor',
                      'Cant.',
                      'Precio',
                      'Total',
                      'Total VES',
                    ].map((label, index) => (
                      <th
                        key={label}
                        className={cn(
                          'px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35',
                          index >= 3 ? 'text-right' : '',
                        )}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {items.data?.data.map((item) => (
                    <tr key={item.id} className="border-t border-black/[0.06]">
                      <td className="px-4 py-3">
                        <p className="text-[12px] font-medium text-[#0A0A0A]">
                          {formatDateTime(item.soldAt)}
                        </p>
                        <p className="text-[10.5px] text-black/35">
                          #{item.saleId.slice(-8).toUpperCase()}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[12.5px] font-medium text-[#0A0A0A]">{item.name}</p>
                        <p className="text-[10.5px] text-black/40">
                          {item.sku}
                          {item.type !== 'article' ? (
                            <span className="ml-1.5 rounded bg-black/[0.05] px-1 py-px text-[9px] text-black/45">
                              {PRODUCT_TYPE_LABELS[item.type]}
                            </span>
                          ) : null}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[11.5px] text-black/70">{item.partnerName}</p>
                        <p className="text-[10.5px] text-black/40">
                          {item.sellerName || 'Sin vendedor'}
                          {item.warehouseName ? ` · ${item.warehouseName}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right text-[12px] tabular-nums">
                        {item.quantity}
                      </td>
                      <td className="px-4 py-3 text-right text-[12px] tabular-nums text-black/60">
                        {formatAmount(item.unitPrice, item.currency)}
                      </td>
                      <td className="px-4 py-3 text-right text-[12.5px] font-semibold tabular-nums">
                        {formatAmount(item.total, item.currency)}
                      </td>
                      <td className="px-4 py-3 text-right text-[12px] tabular-nums text-black/60">
                        {formatAmount(item.totalVes, 'VES')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={items.data?.meta.page ?? 1}
              totalPages={items.data?.meta.totalPages ?? 1}
              total={items.data?.meta.total ?? 0}
              onChange={setPage}
            />
          </ReportShell>
        </TabsContent>

        <TabsContent value="combined" className="mt-3">
          <ReportShell
            loading={combined.isLoading}
            error={combined.isError}
            empty={(combined.data?.data.length ?? 0) === 0}
            emptyTitle="No hay ventas en el período"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1120px] text-left">
                <thead className="bg-black/[0.02]">
                  <tr>
                    {[
                      '',
                      'Venta',
                      'Cliente',
                      'Vendedor',
                      'Ítems',
                      'Unidades',
                      'Total',
                      'Total VES',
                      'Estado',
                    ].map((label, index) => (
                      <th
                        key={`${label}-${index}`}
                        className={cn(
                          'px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35',
                          index >= 4 && index <= 7 ? 'text-right' : '',
                        )}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {combined.data?.data.map((sale) => (
                    <CombinedSaleRows
                      key={sale.id}
                      sale={sale}
                      expanded={Boolean(expanded[sale.id])}
                      onToggle={() =>
                        setExpanded((current) => ({ ...current, [sale.id]: !current[sale.id] }))
                      }
                      onOpen={() => setDetailId(sale.id)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={combined.data?.meta.page ?? 1}
              totalPages={combined.data?.meta.totalPages ?? 1}
              total={combined.data?.meta.total ?? 0}
              onChange={setPage}
            />
          </ReportShell>
        </TabsContent>

        <TabsContent value="products" className="mt-3">
          <ReportShell
            loading={products.isLoading}
            error={products.isError}
            empty={(products.data?.data.length ?? 0) === 0}
            emptyTitle="No hay movimiento de productos en el período"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] text-left">
                <thead className="bg-black/[0.02]">
                  <tr>
                    {[
                      'Producto',
                      'Tipo',
                      'Unidades',
                      'Líneas',
                      'Ventas',
                      'Total VES',
                      'Primera venta',
                      'Última venta',
                      'Movimientos',
                    ].map((label, index) => (
                      <th
                        key={label}
                        className={cn(
                          'px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35',
                          index >= 2 && index <= 5 ? 'text-right' : '',
                          index === 8 ? 'text-right' : '',
                        )}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {products.data?.data.map((product) => (
                    <tr key={product.productId} className="border-t border-black/[0.06]">
                      <td className="px-4 py-3">
                        <p className="text-[12.5px] font-medium text-[#0A0A0A]">{product.name}</p>
                        <p className="text-[10.5px] text-black/40">{product.sku}</p>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-black/55">
                        {PRODUCT_TYPE_LABELS[product.type]}
                      </td>
                      <td className="px-4 py-3 text-right text-[12.5px] font-semibold tabular-nums">
                        {product.quantity}
                      </td>
                      <td className="px-4 py-3 text-right text-[12px] tabular-nums text-black/60">
                        {product.lines}
                      </td>
                      <td className="px-4 py-3 text-right text-[12px] tabular-nums text-black/60">
                        {product.salesCount}
                      </td>
                      <td className="px-4 py-3 text-right text-[12px] tabular-nums">
                        {formatAmount(product.totalVes, 'VES')}
                      </td>
                      <td className="px-4 py-3 text-[11px] text-black/55">
                        {product.firstSoldAt ? formatDateTime(product.firstSoldAt) : '—'}
                      </td>
                      <td className="px-4 py-3 text-[11px] text-black/55">
                        {product.lastSoldAt ? formatDateTime(product.lastSoldAt) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="rounded-lg border-black/10 text-[11px]"
                          onClick={() => seeProductMovement(product)}
                        >
                          Ver movimientos
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ReportShell>
        </TabsContent>
      </Tabs>

      <SaleDetailDialog
        open={Boolean(detailId)}
        onOpenChange={(next) => {
          if (!next) setDetailId(null)
        }}
        saleId={detailId}
        showEur={showEur || me.data?.user.role === 'admin'}
      />
    </div>
  )
}

function ReportShell({
  loading,
  error,
  empty,
  emptyTitle,
  children,
}: {
  loading: boolean
  error: boolean
  empty: boolean
  emptyTitle: string
  children: React.ReactNode
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-black/10 bg-white">
      {loading ? (
        <div className="space-y-2 p-4">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="h-14 animate-pulse rounded-xl bg-black/[0.04]" />
          ))}
        </div>
      ) : error ? (
        <div className="px-5 py-10 text-center text-sm text-black/55">
          No pudimos cargar el reporte. Intenta de nuevo.
        </div>
      ) : empty ? (
        <EmptyState icon={BarChart3} title={emptyTitle} description="Ajusta los filtros o registra ventas para ver datos aquí." className="border-0" />
      ) : (
        children
      )}
    </div>
  )
}

function CombinedSaleRows({
  sale,
  expanded,
  onToggle,
  onOpen,
}: {
  sale: CombinedSaleReport
  expanded: boolean
  onToggle: () => void
  onOpen: () => void
}) {
  return (
    <>
      <tr className="border-t border-black/[0.06] hover:bg-black/[0.015]">
        <td className="px-2 py-3">
          <button
            type="button"
            onClick={onToggle}
            className="flex size-7 items-center justify-center rounded-lg text-black/45 hover:bg-black/[0.05] hover:text-[#0A0A0A]"
            aria-label={expanded ? 'Contraer artículos' : 'Expandir artículos'}
          >
            {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          </button>
        </td>
        <td className="px-4 py-3">
          <p className="text-[12.5px] font-medium text-[#0A0A0A]">
            {formatDateTime(sale.soldAt)}
          </p>
          <p className="text-[10.5px] text-black/35">#{sale.id.slice(-8).toUpperCase()}</p>
        </td>
        <td className="px-4 py-3">
          <p className="text-[12.5px] font-medium text-[#0A0A0A]">{sale.customerName}</p>
          <p className="text-[10.5px] text-black/40">
            {sale.partnerName} · {sale.channelName}
          </p>
        </td>
        <td className="px-4 py-3 text-[12px]">
          {sale.sellerName || '—'}
          <p className="text-[10.5px] text-black/40">{sale.warehouseName ?? 'Sin almacén'}</p>
        </td>
        <td className="px-4 py-3 text-right text-[12px] tabular-nums">{sale.itemCount}</td>
        <td className="px-4 py-3 text-right text-[12px] tabular-nums">{sale.unitCount}</td>
        <td className="px-4 py-3 text-right text-[12.5px] font-semibold tabular-nums">
          {formatAmount(sale.amounts[sale.currency]?.total ?? 0, sale.currency)}
        </td>
        <td className="px-4 py-3 text-right text-[12px] tabular-nums text-black/60">
          {formatAmount(sale.amounts.VES?.total ?? 0, 'VES')}
        </td>
        <td className="px-4 py-3">
          <span
            className={`inline-flex rounded-full px-2.5 py-1 text-[10.5px] font-medium ${statusClass(sale.status)}`}
          >
            {SALE_STATUS_LABELS[sale.status]}
          </span>
        </td>
        <td className="px-4 py-3 text-right">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="rounded-lg text-black/45 hover:text-[#0A0A0A]"
            onClick={onOpen}
          >
            <Eye className="size-4" />
          </Button>
        </td>
      </tr>
      {expanded ? (
        <tr className="border-t border-black/[0.04] bg-black/[0.015]">
          <td />
          <td colSpan={9} className="px-4 py-3">
            <div className="overflow-hidden rounded-xl border border-black/10 bg-white">
              <table className="w-full min-w-[720px] text-left">
                <thead className="bg-black/[0.02]">
                  <tr>
                    {['Artículo', 'SKU', 'Tipo', 'Cant.', 'Precio', 'Total', 'Total VES'].map(
                      (label, index) => (
                        <th
                          key={label}
                          className={cn(
                            'px-3 py-2 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-black/35',
                            index >= 3 ? 'text-right' : '',
                          )}
                        >
                          {label}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {sale.items.map((item) => (
                    <tr key={item.id} className="border-t border-black/[0.05]">
                      <td className="px-3 py-2 text-[12px] text-[#0A0A0A]">{item.name}</td>
                      <td className="px-3 py-2 text-[10.5px] text-black/40">{item.sku}</td>
                      <td className="px-3 py-2 text-[10.5px] text-black/55">
                        {PRODUCT_TYPE_LABELS[item.type]}
                      </td>
                      <td className="px-3 py-2 text-right text-[12px] tabular-nums">
                        {item.quantity}
                      </td>
                      <td className="px-3 py-2 text-right text-[12px] tabular-nums text-black/60">
                        {formatAmount(item.unitPrice, item.currency)}
                      </td>
                      <td className="px-3 py-2 text-right text-[12px] font-medium tabular-nums">
                        {formatAmount(item.total, item.currency)}
                      </td>
                      <td className="px-3 py-2 text-right text-[12px] tabular-nums text-black/60">
                        {formatAmount(item.totalVes, 'VES')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  )
}
