import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeftRight,
  ArrowDownToLine,
  ArrowUpFromLine,
  Loader2,
  Minus,
  Plus,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import type { InventoryStockRow, WarehouseOption } from '@ecomaster/shared'
import { ProductPickerGrid, type PickerProduct } from '@/components/products/product-picker-grid'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { apiFetch, errorMessage, jsonBody } from '@/lib/api'
import { formatNumber } from '@/lib/format'
import { inventoryProductOptionsQuery } from '@/lib/queries'

export type StockMovementMode = 'entry' | 'exit' | 'adjustment' | 'transfer'

type DraftLine = { productId: string; quantity: number }

const MODE_META: Record<
  StockMovementMode,
  { title: string; description: string; icon: typeof ArrowDownToLine; action: string; endpoint: string }
> = {
  entry: {
    title: 'Entrada de inventario',
    description: 'Toca los productos y ajusta las unidades que entran al almacén.',
    icon: ArrowDownToLine,
    action: 'Registrar entrada',
    endpoint: '/api/inventory/entries',
  },
  exit: {
    title: 'Salida de inventario',
    description: 'Toca los productos y ajusta las unidades que salen del almacén.',
    icon: ArrowUpFromLine,
    action: 'Registrar salida',
    endpoint: '/api/inventory/exits',
  },
  adjustment: {
    title: 'Ajustar inventario',
    description: 'Fija el conteo real de un producto y su stock mínimo.',
    icon: SlidersHorizontal,
    action: 'Guardar ajuste',
    endpoint: '/api/inventory/adjustments',
  },
  transfer: {
    title: 'Transferir mercancía',
    description: 'Selecciona los productos y muévelos de un almacén a otro.',
    icon: ArrowLeftRight,
    action: 'Transferir',
    endpoint: '/api/inventory/transfers',
  },
}

export function StockMovementDialog({
  open,
  onOpenChange,
  mode,
  warehouses,
  defaultWarehouseId,
  stockRow,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: StockMovementMode
  warehouses: WarehouseOption[]
  defaultWarehouseId: string
  stockRow?: InventoryStockRow | null
}) {
  const queryClient = useQueryClient()
  const products = useQuery(inventoryProductOptionsQuery)
  const meta = MODE_META[mode]
  const Icon = meta.icon

  const [warehouseId, setWarehouseId] = useState(defaultWarehouseId)
  const [toWarehouseId, setToWarehouseId] = useState('')
  const [productId, setProductId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [minQuantity, setMinQuantity] = useState('')
  const [lines, setLines] = useState<DraftLine[]>([])
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setWarehouseId(defaultWarehouseId)
    setToWarehouseId(
      warehouses.find((warehouse) => warehouse.id !== defaultWarehouseId)?.id ?? '',
    )
    setProductId(stockRow?.productId ?? '')
    setQuantity(stockRow ? String(stockRow.quantity) : '1')
    setMinQuantity(stockRow ? String(stockRow.minQuantity) : '')
    setLines([])
    setReference('')
    setNote('')
    setError(null)
  }, [open, defaultWarehouseId, warehouses, stockRow])

  const productOptions = products.data ?? []
  const productById = useMemo(
    () => new Map(productOptions.map((product) => [product.id, product])),
    [productOptions],
  )
  const selectedQuantities = useMemo(
    () => Object.fromEntries(lines.map((line) => [line.productId, line.quantity])),
    [lines],
  )

  const selectedWarehouse = warehouses.find((warehouse) => warehouse.id === warehouseId)

  function addProduct(product: PickerProduct) {
    setLines((current) => {
      const existing = current.find((line) => line.productId === product.id)
      if (existing) {
        return current.map((line) =>
          line.productId === product.id ? { ...line, quantity: line.quantity + 1 } : line,
        )
      }
      return [...current, { productId: product.id, quantity: 1 }]
    })
  }

  function changeLineQuantity(productIdToChange: string, nextQuantity: number) {
    const parsed = Math.trunc(nextQuantity)
    if (!Number.isFinite(parsed) || parsed < 1) return

    setLines((current) =>
      current.map((line) =>
        line.productId === productIdToChange ? { ...line, quantity: parsed } : line,
      ),
    )
  }

  function removeLine(productIdToRemove: string) {
    setLines((current) => current.filter((line) => line.productId !== productIdToRemove))
  }

  const save = useMutation({
    mutationFn: () => {
      if (mode === 'adjustment') {
        const parsedQuantity = Math.trunc(Number(quantity))
        const parsedMin = minQuantity.trim() === '' ? undefined : Math.trunc(Number(minQuantity))

        if (!productId) throw new Error('Selecciona un producto.')
        if (!Number.isFinite(parsedQuantity) || parsedQuantity < 0) {
          throw new Error('Usa un stock válido.')
        }
        if (parsedMin !== undefined && (!Number.isFinite(parsedMin) || parsedMin < 0)) {
          throw new Error('Usa un stock mínimo válido.')
        }

        return apiFetch(meta.endpoint, {
          method: 'POST',
          body: jsonBody({
            warehouseId,
            productId,
            quantity: parsedQuantity,
            minQuantity: parsedMin,
            note: note.trim() || undefined,
          }),
        })
      }

      if (lines.length === 0) throw new Error('Agrega al menos un producto.')

      if (mode === 'transfer') {
        if (!toWarehouseId) throw new Error('Selecciona el almacén de destino.')
        if (toWarehouseId === warehouseId) {
          throw new Error('El almacén de origen y destino deben ser distintos.')
        }

        return apiFetch(meta.endpoint, {
          method: 'POST',
          body: jsonBody({
            fromWarehouseId: warehouseId,
            toWarehouseId,
            items: lines,
            note: note.trim() || undefined,
          }),
        })
      }

      return apiFetch(meta.endpoint, {
        method: 'POST',
        body: jsonBody({
          warehouseId,
          items: lines,
          reference: mode === 'entry' ? reference.trim() || undefined : undefined,
          note: note.trim() || undefined,
        }),
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['inventory-stock'] })
      await queryClient.invalidateQueries({ queryKey: ['inventory-movements'] })
      await queryClient.invalidateQueries({ queryKey: ['inventory-warehouses'] })
      await queryClient.invalidateQueries({ queryKey: ['sales-warehouse-options'] })
      toast.success('Movimiento de inventario registrado')
      onOpenChange(false)
    },
    onError: (mutationError) => setError(errorMessage(mutationError)),
  })

  const totalUnits = lines.reduce((sum, line) => sum + line.quantity, 0)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl border-black/10 sm:max-w-3xl">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-2xl bg-[#BCD86C]">
            <Icon className="size-4 text-[#0A0A0A]" />
          </div>
          <DialogTitle>{meta.title}</DialogTitle>
          <DialogDescription>{meta.description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className={mode === 'transfer' ? 'grid gap-3 sm:grid-cols-2' : 'space-y-1.5'}>
            <div className="space-y-1.5">
              <Label>{mode === 'transfer' ? 'Almacén de origen' : 'Almacén'}</Label>
              <Select value={warehouseId} onValueChange={setWarehouseId}>
                <SelectTrigger className="h-10 w-full rounded-xl border-black/15">
                  <SelectValue placeholder="Selecciona un almacén" />
                </SelectTrigger>
                <SelectContent>
                  {warehouses.map((warehouse) => (
                    <SelectItem key={warehouse.id} value={warehouse.id}>
                      {warehouse.name}
                      {warehouse.isDefault ? ' · principal' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {mode === 'transfer' ? (
              <div className="space-y-1.5">
                <Label>Almacén de destino</Label>
                <Select value={toWarehouseId} onValueChange={setToWarehouseId}>
                  <SelectTrigger className="h-10 w-full rounded-xl border-black/15">
                    <SelectValue placeholder="Selecciona el destino" />
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses
                      .filter((warehouse) => warehouse.id !== warehouseId)
                      .map((warehouse) => (
                        <SelectItem key={warehouse.id} value={warehouse.id}>
                          {warehouse.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>

          {selectedWarehouse?.allowNegativeStock ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] leading-4 text-amber-800">
              {selectedWarehouse.name} permite salir sin stock cargado. El kardex puede quedar en
              negativo hasta que registres la entrada física.
            </p>
          ) : null}

          {mode === 'adjustment' ? (
            <>
              {stockRow ? (
                <div className="rounded-xl border border-black/10 bg-black/[0.02] px-3 py-2.5">
                  <p className="text-[12.5px] font-medium text-[#0A0A0A]">
                    {stockRow.productName}
                  </p>
                  <p className="text-[10.5px] text-black/45">
                    {stockRow.sku} · stock actual {formatNumber(stockRow.quantity)}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <Label>Producto</Label>
                  <ProductPickerGrid
                    products={productOptions}
                    selected={productId ? { [productId]: 1 } : {}}
                    onPick={(product) => setProductId(product.id)}
                    loading={products.isLoading}
                    maxHeightClassName="max-h-[240px]"
                  />
                  {productId ? (
                    <p className="rounded-xl border border-black/10 bg-black/[0.02] px-3 py-2 text-[12px]">
                      {productById.get(productId)?.name ?? productId}
                      <span className="ml-2 text-[10.5px] text-black/40">
                        {productById.get(productId)?.sku}
                      </span>
                    </p>
                  ) : null}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="adjust-quantity">Conteo real</Label>
                  <Input
                    id="adjust-quantity"
                    value={quantity}
                    onChange={(event) => setQuantity(event.target.value)}
                    inputMode="numeric"
                    className="rounded-xl border-black/15 text-right tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="adjust-min">Stock mínimo</Label>
                  <Input
                    id="adjust-min"
                    value={minQuantity}
                    onChange={(event) => setMinQuantity(event.target.value)}
                    inputMode="numeric"
                    placeholder="0"
                    className="rounded-xl border-black/15 text-right tabular-nums"
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-3 rounded-2xl border border-black/10 p-3">
              <div className="flex items-center justify-between gap-2">
                <Label>Productos</Label>
                <p className="text-[10.5px] text-black/40">
                  Toca un producto para sumar una unidad.
                </p>
              </div>

              <ProductPickerGrid
                products={productOptions}
                selected={selectedQuantities}
                onPick={addProduct}
                loading={products.isLoading}
                maxHeightClassName="max-h-[300px]"
              />

              <div className="rounded-xl border border-black/10">
                {lines.length === 0 ? (
                  <p className="px-3 py-4 text-center text-[12px] text-black/45">
                    Aún no hay productos en este movimiento.
                  </p>
                ) : (
                  <ul className="divide-y divide-black/[0.06]">
                    {lines.map((line) => (
                      <li key={line.productId} className="flex items-center gap-2 px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12px] font-medium text-[#0A0A0A]">
                            {productById.get(line.productId)?.name ?? line.productId}
                          </p>
                          <p className="text-[10px] text-black/40">
                            {productById.get(line.productId)?.sku}
                          </p>
                        </div>

                        <div className="inline-flex h-8 shrink-0 items-center rounded-lg border border-black/12">
                          <button
                            type="button"
                            onClick={() =>
                              changeLineQuantity(line.productId, line.quantity - 1)
                            }
                            disabled={line.quantity <= 1}
                            className="flex size-8 items-center justify-center rounded-l-lg text-black/55 transition-colors hover:bg-black/[0.05] hover:text-[#0A0A0A] disabled:opacity-30"
                            aria-label={`Restar una unidad de ${productById.get(line.productId)?.name ?? 'producto'}`}
                          >
                            <Minus className="size-3.5" />
                          </button>
                          <Input
                            value={line.quantity}
                            onChange={(event) =>
                              changeLineQuantity(
                                line.productId,
                                Number(event.target.value),
                              )
                            }
                            inputMode="numeric"
                            aria-label={`Cantidad de ${productById.get(line.productId)?.name ?? 'producto'}`}
                            className="h-8 w-12 rounded-none border-x border-y-0 border-black/10 bg-transparent p-0 text-center text-[12px] font-medium tabular-nums shadow-none focus-visible:ring-0"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              changeLineQuantity(line.productId, line.quantity + 1)
                            }
                            className="flex size-8 items-center justify-center rounded-r-lg text-black/55 transition-colors hover:bg-black/[0.05] hover:text-[#0A0A0A]"
                            aria-label={`Sumar una unidad de ${productById.get(line.productId)?.name ?? 'producto'}`}
                          >
                            <Plus className="size-3.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeLine(line.productId)}
                          className="flex size-7 shrink-0 items-center justify-center rounded-lg text-black/40 hover:bg-black/[0.05] hover:text-red-600"
                          aria-label="Quitar producto"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {lines.length > 0 ? (
                  <div className="flex items-center justify-between border-t border-black/[0.06] px-3 py-2 text-[11px] text-black/50">
                    <span>{lines.length} producto(s)</span>
                    <span className="font-semibold tabular-nums text-[#0A0A0A]">
                      {formatNumber(totalUnits)} unidades
                    </span>
                  </div>
                ) : null}
              </div>
            </div>
          )}

          {mode === 'entry' ? (
            <div className="space-y-1.5">
              <Label htmlFor="entry-reference">Referencia (opcional)</Label>
              <Input
                id="entry-reference"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder="Factura, guía o documento"
                className="rounded-xl border-black/15"
              />
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="movement-note">Nota (opcional)</Label>
            <Textarea
              id="movement-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Motivo o detalle del movimiento"
              className="rounded-xl border-black/15"
            />
          </div>

          {error ? (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="rounded-xl border-black/10"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => save.mutate()}
            disabled={save.isPending}
            className="rounded-xl bg-[#0A0A0A] text-white hover:bg-black/85"
          >
            {save.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            {meta.action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
