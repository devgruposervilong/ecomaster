import { useEffect, useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Boxes,
  History,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
  Warehouse as WarehouseIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import type { InventoryStockRow, Warehouse } from '@ecomaster/shared'
import {
  INVENTORY_MOVEMENT_LABELS,
  INVENTORY_MOVEMENT_TYPES,
  STOCK_STATUS_LABELS,
  WAREHOUSE_STATUS_LABELS,
} from '@ecomaster/shared'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { EmptyState } from '@/components/empty-state'
import { PageHeader } from '@/components/page-header'
import {
  StockMovementDialog,
  type StockMovementMode,
} from '@/components/inventory/stock-movement-dialog'
import { WarehouseFormDialog } from '@/components/inventory/warehouse-form-dialog'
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
import { apiFetch, errorMessage } from '@/lib/api'
import { formatDateTime, formatNumber } from '@/lib/format'
import {
  inventoryMovementsQuery,
  inventoryStockQuery,
  inventoryWarehouseOptionsQuery,
  inventoryWarehousesQuery,
  meQuery,
} from '@/lib/queries'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/_app/inventario')({
  component: InventoryPage,
})

const PAGE_SIZE = 20

function stockStatusClass(status: InventoryStockRow['status']) {
  if (status === 'out') return 'bg-red-100 text-red-700'
  if (status === 'low') return 'bg-amber-100 text-amber-800'
  return 'bg-[#BCD86C] text-[#0A0A0A]'
}

function movementClass(type: string) {
  if (type === 'entry' || type === 'transfer_in' || type === 'sale_cancel') {
    return 'bg-emerald-100 text-emerald-800'
  }
  if (type === 'sale' || type === 'transfer_out') return 'bg-blue-100 text-blue-800'
  if (type === 'exit') return 'bg-rose-100 text-rose-700'
  return 'bg-amber-100 text-amber-800'
}

function InventoryPage() {
  const queryClient = useQueryClient()
  const me = useQuery(meQuery)
  const isAdmin = me.data?.user.role === 'admin'
  const canWrite =
    me.data?.user.role === 'admin' || me.data?.user.role === 'collaborator'

  const [tab, setTab] = useState<'stock' | 'movements' | 'warehouses'>('stock')
  const [warehouseId, setWarehouseId] = useState('')
  const [stockSearch, setStockSearch] = useState('')
  const [stockStatus, setStockStatus] = useState<'all' | 'ok' | 'low' | 'out'>('all')
  const [stockPage, setStockPage] = useState(1)
  const [movementType, setMovementType] = useState('all')
  const [movementSearch, setMovementSearch] = useState('')
  const [movementFrom, setMovementFrom] = useState('')
  const [movementTo, setMovementTo] = useState('')
  const [movementPage, setMovementPage] = useState(1)
  const [warehousePage, setWarehousePage] = useState(1)
  const [warehouseDialogOpen, setWarehouseDialogOpen] = useState(false)
  const [editingWarehouse, setEditingWarehouse] = useState<Warehouse | null>(null)
  const [deletingWarehouse, setDeletingWarehouse] = useState<Warehouse | null>(null)
  const [movementMode, setMovementMode] = useState<StockMovementMode | null>(null)
  const [adjustingRow, setAdjustingRow] = useState<InventoryStockRow | null>(null)

  const warehouseOptions = useQuery(inventoryWarehouseOptionsQuery)
  const options = warehouseOptions.data ?? []

  useEffect(() => {
    if (options.length === 0) return
    if (warehouseId && options.some((warehouse) => warehouse.id === warehouseId)) return
    const preferred = options.find((warehouse) => warehouse.isDefault) ?? options[0]
    if (preferred) setWarehouseId(preferred.id)
  }, [warehouseId, options])

  const stock = useQuery(
    inventoryStockQuery({
      warehouseId: warehouseId || undefined,
      search: stockSearch.trim() || undefined,
      status: stockStatus === 'all' ? undefined : stockStatus,
      page: stockPage,
      pageSize: PAGE_SIZE,
    }),
  )
  const movements = useQuery({
    ...inventoryMovementsQuery({
      warehouseId: warehouseId || undefined,
      type: movementType === 'all' ? undefined : (movementType as never),
      search: movementSearch.trim() || undefined,
      from: movementFrom || undefined,
      to: movementTo || undefined,
      page: movementPage,
      pageSize: PAGE_SIZE,
    }),
    enabled: tab === 'movements',
  })
  const warehouses = useQuery({
    ...inventoryWarehousesQuery({ page: warehousePage, pageSize: PAGE_SIZE }),
    enabled: tab === 'warehouses',
  })

  const deleteWarehouse = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/inventory/warehouses/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['inventory-warehouses'] })
      await queryClient.invalidateQueries({ queryKey: ['inventory-warehouse-options'] })
      toast.success('Almacén eliminado')
      setDeletingWarehouse(null)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const currentWarehouse = options.find((warehouse) => warehouse.id === warehouseId)
  const pageRows = stock.data?.data ?? []
  const lowCount = pageRows.filter((row) => row.status === 'low').length
  const outCount = pageRows.filter((row) => row.status === 'out').length
  const pageUnits = pageRows.reduce((sum, row) => sum + row.quantity, 0)

  function openMovement(mode: StockMovementMode, row?: InventoryStockRow) {
    setAdjustingRow(row ?? null)
    setMovementMode(mode)
  }

  function closeMovement(open: boolean) {
    if (!open) {
      setMovementMode(null)
      setAdjustingRow(null)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Operación"
        title="Inventario"
        description="Stock por almacén, entradas, salidas, transferencias y el kardex de cada producto. Las ventas descuentan automáticamente sus artículos y los componentes de las promociones."
        actions={
          canWrite ? (
            <>
              <Button
                type="button"
                variant="outline"
                className="rounded-xl border-black/15"
                onClick={() => openMovement('entry')}
              >
                <ArrowDownToLine className="size-4" />
                Entrada
              </Button>
              <Button
                type="button"
                variant="outline"
                className="rounded-xl border-black/15"
                onClick={() => openMovement('exit')}
              >
                <ArrowUpFromLine className="size-4" />
                Salida
              </Button>
              <Button
                type="button"
                variant="outline"
                className="rounded-xl border-black/15"
                onClick={() => openMovement('transfer')}
              >
                <ArrowLeftRight className="size-4" />
                Transferir
              </Button>
              {isAdmin ? (
                <Button
                  type="button"
                  className="rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85"
                  onClick={() => {
                    setEditingWarehouse(null)
                    setWarehouseDialogOpen(true)
                  }}
                >
                  <Plus className="size-4" />
                  Almacén
                </Button>
              ) : null}
            </>
          ) : null
        }
      />

      <div className="flex flex-col gap-3 rounded-2xl border border-black/10 bg-white p-3 lg:flex-row lg:items-center">
        <div className="flex items-center gap-2 lg:min-w-[260px]">
          <WarehouseIcon className="size-4 shrink-0 text-black/40" />
          <Select value={warehouseId} onValueChange={(value) => {
            setWarehouseId(value)
            setStockPage(1)
            setMovementPage(1)
          }}>
            <SelectTrigger className="h-10 w-full rounded-xl border-black/15">
              <SelectValue placeholder="Selecciona un almacén" />
            </SelectTrigger>
            <SelectContent>
              {options.map((warehouse) => (
                <SelectItem key={warehouse.id} value={warehouse.id}>
                  {warehouse.name}
                  {warehouse.isDefault ? ' · principal' : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-black/35" />
          <Input
            value={tab === 'stock' ? stockSearch : movementSearch}
            onChange={(event) => {
              if (tab === 'stock') {
                setStockSearch(event.target.value)
                setStockPage(1)
              } else {
                setMovementSearch(event.target.value)
                setMovementPage(1)
              }
            }}
            placeholder={
              tab === 'stock'
                ? 'Buscar producto por nombre, SKU o código…'
                : 'Buscar producto, venta o cliente…'
            }
            className="h-10 rounded-xl border-black/15 pl-10"
            disabled={tab === 'warehouses'}
          />
        </div>

        {tab === 'stock' ? (
          <Select
            value={stockStatus}
            onValueChange={(value) => {
              setStockStatus(value as typeof stockStatus)
              setStockPage(1)
            }}
          >
            <SelectTrigger className="h-10 w-full rounded-xl border-black/15 lg:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todo el stock</SelectItem>
              <SelectItem value="ok">Disponible</SelectItem>
              <SelectItem value="low">Stock bajo</SelectItem>
              <SelectItem value="out">Agotado</SelectItem>
            </SelectContent>
          </Select>
        ) : null}

        {tab === 'movements' ? (
          <>
            <Select
              value={movementType}
              onValueChange={(value) => {
                setMovementType(value)
                setMovementPage(1)
              }}
            >
              <SelectTrigger className="h-10 w-full rounded-xl border-black/15 lg:w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los movimientos</SelectItem>
                {INVENTORY_MOVEMENT_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {INVENTORY_MOVEMENT_LABELS[type]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="date"
              value={movementFrom}
              onChange={(event) => {
                setMovementFrom(event.target.value)
                setMovementPage(1)
              }}
              className="h-10 rounded-xl border-black/15 lg:w-40"
              aria-label="Desde"
            />
            <Input
              type="date"
              value={movementTo}
              onChange={(event) => {
                setMovementTo(event.target.value)
                setMovementPage(1)
              }}
              className="h-10 rounded-xl border-black/15 lg:w-40"
              aria-label="Hasta"
            />
          </>
        ) : null}
      </div>

      {tab === 'stock' ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              label: 'Productos con control',
              value: stock.data?.meta.total ?? 0,
              icon: Boxes,
            },
            { label: 'Stock bajo', value: lowCount, icon: TriangleAlert },
            { label: 'Agotados', value: outCount, icon: TriangleAlert },
            { label: 'Unidades en página', value: pageUnits, icon: WarehouseIcon },
          ].map((card) => (
            <div
              key={card.label}
              className="flex items-center gap-3 rounded-2xl border border-black/10 bg-white px-4 py-3"
            >
              <div className="flex size-9 items-center justify-center rounded-xl bg-black/[0.04]">
                <card.icon className="size-4 text-black/50" />
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35">
                  {card.label}
                </p>
                <p className="text-[17px] font-semibold tabular-nums text-[#0A0A0A]">
                  {formatNumber(Number(card.value))}
                </p>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value as typeof tab)}
      >
        <TabsList className="h-10 w-full justify-start rounded-xl border border-black/10 bg-black/[0.02] p-1 sm:w-fit">
          <TabsTrigger value="stock" className="rounded-lg px-3 text-[12px]">
            Stock actual
          </TabsTrigger>
          <TabsTrigger value="movements" className="rounded-lg px-3 text-[12px]">
            Movimientos
          </TabsTrigger>
          <TabsTrigger value="warehouses" className="rounded-lg px-3 text-[12px]">
            Almacenes
          </TabsTrigger>
        </TabsList>

        <TabsContent value="stock" className="mt-3">
          <div className="overflow-hidden rounded-2xl border border-black/10 bg-white">
            {stock.isLoading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div key={index} className="h-14 animate-pulse rounded-xl bg-black/[0.04]" />
                ))}
              </div>
            ) : stock.isError ? (
              <div className="px-5 py-10 text-center text-sm text-black/55">
                No pudimos cargar el stock. Intenta de nuevo.
              </div>
            ) : (stock.data?.data.length ?? 0) === 0 ? (
              <EmptyState
                icon={Boxes}
                title="Sin productos en este almacén"
                description="Registra una entrada de inventario para empezar a controlar el stock."
                action={
                  canWrite ? (
                    <Button
                      type="button"
                      onClick={() => openMovement('entry')}
                      className="rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85"
                    >
                      <ArrowDownToLine className="size-4" />
                      Registrar entrada
                    </Button>
                  ) : undefined
                }
                className="border-0"
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[940px] text-left">
                  <thead className="bg-black/[0.02]">
                    <tr>
                      {['Producto', 'SKU', 'Stock', 'Mínimo', 'Estado', 'Actualizado', ''].map(
                        (label, index) => (
                          <th
                            key={`${label}-${index}`}
                            className={cn(
                              'px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35',
                              index >= 2 && index <= 3 ? 'text-right' : '',
                              index === 6 ? 'text-right' : '',
                            )}
                          >
                            {label}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {stock.data?.data.map((row) => (
                      <tr key={row.productId} className="border-t border-black/[0.06]">
                        <td className="px-4 py-3">
                          <p className="text-[12.5px] font-medium text-[#0A0A0A]">
                            {row.productName}
                          </p>
                          {row.barcode ? (
                            <p className="text-[10.5px] text-black/40">{row.barcode}</p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-[11px] text-black/55">{row.sku}</td>
                        <td className="px-4 py-3 text-right text-[13px] font-semibold tabular-nums">
                          {formatNumber(row.quantity)}
                        </td>
                        <td className="px-4 py-3 text-right text-[12px] tabular-nums text-black/55">
                          {formatNumber(row.minQuantity)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-[10.5px] font-medium ${stockStatusClass(row.status)}`}
                          >
                            {STOCK_STATUS_LABELS[row.status]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[11px] text-black/50">
                          {row.updatedAt ? formatDateTime(row.updatedAt) : '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canWrite ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="rounded-lg border-black/10 text-[11px]"
                              onClick={() => openMovement('adjustment', row)}
                            >
                              <SlidersHorizontal className="size-3.5" />
                              Ajustar
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {stock.data && stock.data.meta.totalPages > 1 ? (
              <div className="flex items-center justify-between border-t border-black/[0.06] px-4 py-3">
                <p className="text-xs text-black/45">
                  Página {stock.data.meta.page} de {stock.data.meta.totalPages} ·{' '}
                  {stock.data.meta.total} producto(s)
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-lg border-black/10"
                    disabled={stock.data.meta.page <= 1}
                    onClick={() => setStockPage((page) => Math.max(1, page - 1))}
                  >
                    Anterior
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-lg border-black/10"
                    disabled={stock.data.meta.page >= stock.data.meta.totalPages}
                    onClick={() => setStockPage((page) => page + 1)}
                  >
                    Siguiente
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </TabsContent>

        <TabsContent value="movements" className="mt-3">
          <div className="overflow-hidden rounded-2xl border border-black/10 bg-white">
            {movements.isLoading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div key={index} className="h-14 animate-pulse rounded-xl bg-black/[0.04]" />
                ))}
              </div>
            ) : movements.isError ? (
              <div className="px-5 py-10 text-center text-sm text-black/55">
                No pudimos cargar los movimientos.
              </div>
            ) : (movements.data?.data.length ?? 0) === 0 ? (
              <EmptyState
                icon={History}
                title="Todavía no hay movimientos"
                description="Cada venta, entrada, salida, ajuste o transferencia aparecerá aquí."
                className="border-0"
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1080px] text-left">
                  <thead className="bg-black/[0.02]">
                    <tr>
                      {[
                        'Fecha',
                        'Producto',
                        'Tipo',
                        'Cantidad',
                        'Saldo',
                        'Almacén',
                        'Referencia',
                        'Usuario',
                      ].map((label, index) => (
                        <th
                          key={label}
                          className={cn(
                            'px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35',
                            index === 3 || index === 4 ? 'text-right' : '',
                          )}
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {movements.data?.data.map((movement) => (
                      <tr key={movement.id} className="border-t border-black/[0.06]">
                        <td className="px-4 py-3 text-[11.5px] text-black/60">
                          {formatDateTime(movement.createdAt)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-[12.5px] font-medium text-[#0A0A0A]">
                            {movement.productName}
                          </p>
                          <p className="text-[10.5px] text-black/40">{movement.sku}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-medium ${movementClass(movement.type)}`}
                          >
                            {INVENTORY_MOVEMENT_LABELS[movement.type]}
                          </span>
                        </td>
                        <td
                          className={cn(
                            'px-4 py-3 text-right text-[12.5px] font-semibold tabular-nums',
                            movement.quantity > 0 ? 'text-emerald-700' : 'text-rose-700',
                          )}
                        >
                          {movement.quantity > 0 ? '+' : ''}
                          {formatNumber(movement.quantity)}
                        </td>
                        <td className="px-4 py-3 text-right text-[12px] tabular-nums text-black/60">
                          {formatNumber(movement.balanceAfter)}
                        </td>
                        <td className="px-4 py-3 text-[11.5px] text-black/60">
                          {movement.warehouseName}
                        </td>
                        <td className="px-4 py-3">
                          {movement.referenceId ? (
                            <span className="text-[11px] text-black/60">
                              {movement.referenceType === 'sale'
                                ? `Venta #${movement.referenceId.slice(-8).toUpperCase()}`
                                : movement.referenceType === 'transfer'
                                  ? `Transferencia #${movement.referenceId.slice(-6).toUpperCase()}`
                                  : movement.referenceId}
                              {movement.partnerName ? (
                                <span className="block text-[10.5px] text-black/40">
                                  {movement.partnerName}
                                </span>
                              ) : null}
                            </span>
                          ) : (
                            <span className="text-[11px] text-black/25">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-[11.5px] text-black/60">{movement.createdByName}</p>
                          {movement.note ? (
                            <p className="max-w-[200px] truncate text-[10.5px] text-black/35">
                              {movement.note}
                            </p>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {movements.data && movements.data.meta.totalPages > 1 ? (
              <div className="flex items-center justify-between border-t border-black/[0.06] px-4 py-3">
                <p className="text-xs text-black/45">
                  Página {movements.data.meta.page} de {movements.data.meta.totalPages} ·{' '}
                  {movements.data.meta.total} movimiento(s)
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-lg border-black/10"
                    disabled={movements.data.meta.page <= 1}
                    onClick={() => setMovementPage((page) => Math.max(1, page - 1))}
                  >
                    Anterior
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-lg border-black/10"
                    disabled={movements.data.meta.page >= movements.data.meta.totalPages}
                    onClick={() => setMovementPage((page) => page + 1)}
                  >
                    Siguiente
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </TabsContent>

        <TabsContent value="warehouses" className="mt-3">
          <div className="overflow-hidden rounded-2xl border border-black/10 bg-white">
            {warehouses.isLoading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="h-14 animate-pulse rounded-xl bg-black/[0.04]" />
                ))}
              </div>
            ) : warehouses.isError ? (
              <div className="px-5 py-10 text-center text-sm text-black/55">
                No pudimos cargar los almacenes.
              </div>
            ) : (warehouses.data?.data.length ?? 0) === 0 ? (
              <EmptyState
                icon={WarehouseIcon}
                title="No hay almacenes"
                description="Crea el primer almacén para empezar a controlar el inventario."
                action={
                  isAdmin ? (
                    <Button
                      type="button"
                      onClick={() => {
                        setEditingWarehouse(null)
                        setWarehouseDialogOpen(true)
                      }}
                      className="rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85"
                    >
                      <Plus className="size-4" />
                      Crear almacén
                    </Button>
                  ) : undefined
                }
                className="border-0"
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left">
                  <thead className="bg-black/[0.02]">
                    <tr>
                      {[
                        'Almacén',
                        'Código',
                        'Productos',
                        'Unidades',
                        'Estado',
                        'Predeterminado',
                        '',
                      ].map((label, index) => (
                        <th
                          key={`${label}-${index}`}
                          className={cn(
                            'px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/35',
                            index >= 2 && index <= 3 ? 'text-right' : '',
                            index === 6 ? 'text-right' : '',
                          )}
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {warehouses.data?.data.map((warehouse) => (
                      <tr key={warehouse.id} className="border-t border-black/[0.06]">
                        <td className="px-4 py-3">
                          <p className="text-[12.5px] font-medium text-[#0A0A0A]">
                            {warehouse.name}
                          </p>
                          {warehouse.description ? (
                            <p className="max-w-[280px] truncate text-[10.5px] text-black/40">
                              {warehouse.description}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-[11px] text-black/55">
                          {warehouse.code ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-right text-[12px] tabular-nums">
                          {formatNumber(warehouse.productCount)}
                        </td>
                        <td className="px-4 py-3 text-right text-[12px] tabular-nums">
                          {formatNumber(warehouse.unitCount)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={cn(
                              'inline-flex rounded-full px-2.5 py-1 text-[10.5px] font-medium',
                              warehouse.status === 'active'
                                ? 'bg-[#BCD86C] text-[#0A0A0A]'
                                : 'bg-black/[0.06] text-black/55',
                            )}
                          >
                            {WAREHOUSE_STATUS_LABELS[warehouse.status]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[11px]">
                          {warehouse.isDefault || warehouse.allowNegativeStock ? (
                            <div className="flex flex-wrap gap-1">
                              {warehouse.isDefault ? (
                                <span className="inline-flex rounded-full bg-black/[0.06] px-2.5 py-1 text-[10.5px] font-medium text-black/60">
                                  Principal
                                </span>
                              ) : null}
                              {warehouse.allowNegativeStock ? (
                                <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-1 text-[10.5px] font-medium text-amber-800">
                                  Vende sin stock
                                </span>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-black/25">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {isAdmin ? (
                            <div className="flex justify-end gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className="rounded-lg text-black/45 hover:text-[#0A0A0A]"
                                onClick={() => {
                                  setEditingWarehouse(warehouse)
                                  setWarehouseDialogOpen(true)
                                }}
                                aria-label={`Editar ${warehouse.name}`}
                              >
                                <Pencil className="size-4" />
                              </Button>
                              {!warehouse.isDefault ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  className="rounded-lg text-black/45 hover:text-red-600"
                                  onClick={() => setDeletingWarehouse(warehouse)}
                                  aria-label={`Eliminar ${warehouse.name}`}
                                >
                                  <Trash2 className="size-4" />
                                </Button>
                              ) : null}
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {warehouses.data && warehouses.data.meta.totalPages > 1 ? (
              <div className="flex items-center justify-between border-t border-black/[0.06] px-4 py-3">
                <p className="text-xs text-black/45">
                  Página {warehouses.data.meta.page} de {warehouses.data.meta.totalPages} ·{' '}
                  {warehouses.data.meta.total} almacén(es)
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-lg border-black/10"
                    disabled={warehouses.data.meta.page <= 1}
                    onClick={() => setWarehousePage((page) => Math.max(1, page - 1))}
                  >
                    Anterior
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-lg border-black/10"
                    disabled={warehouses.data.meta.page >= warehouses.data.meta.totalPages}
                    onClick={() => setWarehousePage((page) => page + 1)}
                  >
                    Siguiente
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </TabsContent>
      </Tabs>

      <WarehouseFormDialog
        open={warehouseDialogOpen}
        onOpenChange={setWarehouseDialogOpen}
        warehouse={editingWarehouse}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: ['inventory-warehouses'] })
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingWarehouse)}
        onOpenChange={(open) => {
          if (!open) setDeletingWarehouse(null)
        }}
        title="Eliminar almacén"
        description={`¿Eliminar ${deletingWarehouse?.name ?? 'este almacén'}? Solo se puede eliminar si no tiene stock, movimientos ni ventas.`}
        confirmLabel="Eliminar"
        destructive
        isPending={deleteWarehouse.isPending}
        onConfirm={() => {
          if (deletingWarehouse) deleteWarehouse.mutate(deletingWarehouse.id)
        }}
      />

      {movementMode ? (
        <StockMovementDialog
          open={Boolean(movementMode)}
          onOpenChange={closeMovement}
          mode={movementMode}
          warehouses={options}
          defaultWarehouseId={warehouseId}
          stockRow={movementMode === 'adjustment' ? adjustingRow : null}
        />
      ) : null}

      {currentWarehouse ? (
        <p className="text-center text-[11px] text-black/35">
          Mostrando inventario de {currentWarehouse.name}
        </p>
      ) : null}
    </div>
  )
}
