import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Product } from '@ecomaster/shared'
import { ProductPickerGrid, type PickerProduct } from '@/components/products/product-picker-grid'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { apiFetch, errorMessage, jsonBody } from '@/lib/api'
import { productComponentsQuery, productsQuery } from '@/lib/queries'

type ComponentRow = {
  componentProductId: string
  quantity: string
}

export function ProductComponentsEditor({
  product,
  active,
  onSaved,
  onCancel,
  cancelLabel = 'Cancelar',
  saveLabel = 'Guardar componentes',
  successMessage = 'Componentes actualizados',
}: {
  product: Pick<Product, 'id' | 'name'> | null
  active: boolean
  onSaved?: () => void
  onCancel?: () => void
  cancelLabel?: string
  saveLabel?: string
  successMessage?: string
}) {
  const queryClient = useQueryClient()
  const [rows, setRows] = useState<ComponentRow[]>([])
  const [isSaving, setIsSaving] = useState(false)

  const existing = useQuery({
    ...productComponentsQuery(product?.id ?? ''),
    enabled: active && Boolean(product),
  })
  const products = useQuery({
    ...productsQuery({ pageSize: 500 }),
    enabled: active,
  })

  useEffect(() => {
    if (!active) return

    setRows(
      (existing.data ?? []).map((component) => ({
        componentProductId: component.componentProductId,
        quantity: String(component.quantity),
      })),
    )
  }, [active, existing.data])

  const allProducts = products.data?.data ?? []
  const productById = useMemo(
    () => new Map(allProducts.map((item) => [item.id, item])),
    [allProducts],
  )
  const options = useMemo(() => {
    return allProducts.filter(
      (item) => item.id !== product?.id && item.type !== 'promotion' && item.status === 'active',
    )
  }, [allProducts, product?.id])
  const selectedQuantities = useMemo(
    () =>
      Object.fromEntries(
        rows
          .filter((row) => row.componentProductId)
          .map((row) => [row.componentProductId, Number(row.quantity) || 0]),
      ),
    [rows],
  )

  function addComponent(item: PickerProduct) {
    setRows((current) => {
      const existingRow = current.find((row) => row.componentProductId === item.id)
      if (existingRow) {
        return current.map((row) =>
          row.componentProductId === item.id
            ? { ...row, quantity: String((Number(row.quantity) || 0) + 1) }
            : row,
        )
      }
      return [...current, { componentProductId: item.id, quantity: '1' }]
    })
  }

  async function save() {
    if (!product) return
    setIsSaving(true)

    try {
      await apiFetch(`/api/catalog/products/${product.id}/components`, {
        method: 'PUT',
        body: jsonBody({
          components: rows.map((row, index) => ({
            componentProductId: row.componentProductId,
            quantity: Number(row.quantity) || 0,
            position: index,
          })),
        }),
      })
      await queryClient.invalidateQueries({ queryKey: ['product-components', product.id] })
      await queryClient.invalidateQueries({ queryKey: ['products'] })
      await queryClient.invalidateQueries({ queryKey: ['product', product.id] })
      toast.success(successMessage)
      onSaved?.()
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-black/10">
        <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] px-3 py-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-black/35">
            Componentes de la promoción
          </p>
          <span className="text-[10.5px] text-black/40">
            {rows.length} producto(s)
          </span>
        </div>

        {rows.length === 0 ? (
          <p className="px-3 py-5 text-center text-[12px] text-black/45">
            Toca los productos de la grilla para agregarlos.
          </p>
        ) : (
          <ul className="divide-y divide-black/[0.06]">
            {rows.map((row) => {
              const item = productById.get(row.componentProductId)

              return (
                <li key={row.componentProductId} className="flex items-center gap-2 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-medium text-[#0A0A0A]">
                      {item?.name ?? row.componentProductId}
                    </p>
                    <p className="text-[10px] text-black/40">{item?.sku ?? '—'}</p>
                  </div>
                  <div className="w-20">
                    <Input
                      value={row.quantity}
                      onChange={(event) =>
                        setRows((current) =>
                          current.map((currentRow) =>
                            currentRow.componentProductId === row.componentProductId
                              ? { ...currentRow, quantity: event.target.value }
                              : currentRow,
                          ),
                        )
                      }
                      inputMode="numeric"
                      aria-label={`Cantidad de ${item?.name ?? 'componente'}`}
                      className="h-8 rounded-lg border-black/12 text-right text-[12px] tabular-nums"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setRows((current) =>
                        current.filter(
                          (currentRow) =>
                            currentRow.componentProductId !== row.componentProductId,
                        ),
                      )
                    }
                    className="flex size-7 shrink-0 items-center justify-center rounded-lg text-black/40 hover:bg-black/[0.05] hover:text-red-600"
                    aria-label="Quitar componente"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <Label>Agregar componentes</Label>
        <ProductPickerGrid
          products={options}
          selected={selectedQuantities}
          onPick={addComponent}
          loading={products.isLoading}
          maxHeightClassName="max-h-[280px]"
          emptyMessage="No hay productos activos disponibles para esta promoción."
        />
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[12px] leading-5 text-amber-800">
          Una promoción debe tener al menos un componente para poder venderse.
        </p>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2 pt-1">
        {onCancel ? (
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            className="rounded-xl border-black/10"
          >
            {cancelLabel}
          </Button>
        ) : null}
        <Button
          type="button"
          onClick={save}
          disabled={isSaving || rows.length === 0 || rows.some((row) => !row.componentProductId)}
          className="rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85"
        >
          {isSaving ? <Loader2 className="size-4 animate-spin" /> : null}
          {saveLabel}
        </Button>
      </div>
    </div>
  )
}
