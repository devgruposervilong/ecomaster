import { useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Save } from 'lucide-react'
import { toast } from 'sonner'
import type { CatalogProduct, Product, ProductType, ProductUnit } from '@ecomaster/shared'
import {
  PRODUCT_TYPE_LABELS,
  PRODUCT_TYPES,
  PRODUCT_UNIT_LABELS,
  PRODUCT_UNITS,
} from '@ecomaster/shared'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { apiFetch, errorMessage, jsonBody } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { categoryOptionsQuery, productQuery } from '@/lib/queries'

export function ProductForm({ product }: { product?: CatalogProduct | null }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const isEditing = Boolean(product)
  const categoryOptions = useQuery(categoryOptionsQuery)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [sku, setSku] = useState(product?.sku ?? '')
  const [barcode, setBarcode] = useState(product?.barcode ?? '')
  const [name, setName] = useState(product?.name ?? '')
  const [type, setType] = useState<ProductType>(product?.type ?? 'article')
  const [unit, setUnit] = useState<ProductUnit>(product?.unit ?? 'UND')
  const [ivaEnabled, setIvaEnabled] = useState(product?.ivaEnabled ?? true)
  const [status, setStatus] = useState<'active' | 'inactive'>(product?.status ?? 'active')
  const [trackInventory, setTrackInventory] = useState(product?.trackInventory ?? true)
  const [categoryIds, setCategoryIds] = useState<string[]>(
    product?.categories.map((category) => category.id) ?? [],
  )

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setIsSubmitting(true)

    try {
      const response = await apiFetch<{ data: Product }>(
        product ? `/api/catalog/products/${product.id}` : '/api/catalog/products',
        {
          method: product ? 'PATCH' : 'POST',
          body: jsonBody({
            sku: sku.trim(),
            barcode: barcode.trim(),
            name: name.trim(),
            type,
            unit,
            ivaEnabled,
            status,
            trackInventory,
            categoryIds,
          }),
        },
      )

      const updated = response.data

      if (product) {
        setSku(updated.sku)
        setBarcode(updated.barcode ?? '')
        setName(updated.name)
        setType(updated.type)
        setUnit(updated.unit)
        setIvaEnabled(updated.ivaEnabled)
        setStatus(updated.status)
        setTrackInventory(updated.trackInventory)
        setCategoryIds(updated.categories.map((category) => category.id))

        queryClient.setQueryData<CatalogProduct | undefined>(
          productQuery(product.id).queryKey,
          (current) => (current ? { ...current, ...updated } : current),
        )

        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['products'] }),
          queryClient.invalidateQueries({ queryKey: ['categories'] }),
          queryClient.invalidateQueries({ queryKey: ['channel-prices'] }),
          queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        ])

        toast.success('Producto actualizado')
        return
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['products'] }),
        queryClient.invalidateQueries({ queryKey: ['categories'] }),
        queryClient.invalidateQueries({ queryKey: ['channel-prices'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ])

      toast.success(
        updated.type === 'promotion'
          ? 'Promoción creada. Agrega sus componentes para poder venderla.'
          : 'Producto creado',
      )
      void navigate({
        to: '/catalogo/productos/$productId',
        params: { productId: updated.id },
      })
    } catch (submitError) {
      setError(errorMessage(submitError))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      <section className="rounded-2xl border border-black/10 bg-white p-4 sm:p-6">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#0A0A0A]">Datos del artículo</h2>
            <p className="mt-1 text-[11px] leading-5 text-black/45">
              El producto es global. El precio y la disponibilidad se definen por canal de precios.
            </p>
          </div>
          {product ? <StatusBadge status={product.status} /> : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="product-sku">SKU / código Profit</Label>
            <Input
              id="product-sku"
              value={sku}
              onChange={(event) => setSku(event.target.value)}
              placeholder="Ej. 1228R"
              className="h-10 rounded-xl border-black/15"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="product-barcode">Código de barras (opcional)</Label>
            <Input
              id="product-barcode"
              value={barcode}
              onChange={(event) => setBarcode(event.target.value)}
              placeholder="Ej. 7591234567890"
              className="h-10 rounded-xl border-black/15"
            />
          </div>
        </div>

        <div className="mt-4 space-y-2">
          <Label htmlFor="product-name">Nombre</Label>
          <Input
            id="product-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ej. Shampoo de coco 500 ml"
            className="h-10 rounded-xl border-black/15"
            required
          />
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label>Tipo</Label>
            <Select value={type} onValueChange={(value) => setType(value as ProductType)}>
              <SelectTrigger className="h-10 w-full rounded-xl border-black/15">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRODUCT_TYPES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {PRODUCT_TYPE_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Unidad de medida</Label>
            <Select value={unit} onValueChange={(value) => setUnit(value as ProductUnit)}>
              <SelectTrigger className="h-10 w-full rounded-xl border-black/15">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRODUCT_UNITS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {value} · {PRODUCT_UNIT_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Estado</Label>
            <Select
              value={status}
              onValueChange={(value) => setStatus(value as 'active' | 'inactive')}
            >
              <SelectTrigger className="h-10 w-full rounded-xl border-black/15">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Activo</SelectItem>
                <SelectItem value="inactive">Inactivo</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="mt-5 space-y-2">
          <div className="flex items-center justify-between">
            <Label>Categorías</Label>
            <span className="text-[11px] text-black/40">
              {categoryIds.length} seleccionada{categoryIds.length === 1 ? '' : 's'}
            </span>
          </div>
          {categoryOptions.isLoading ? (
            <div className="h-20 animate-pulse rounded-xl bg-black/[0.04]" />
          ) : categoryOptions.data && categoryOptions.data.length > 0 ? (
            <div className="grid max-h-56 grid-cols-1 gap-1 overflow-y-auto rounded-xl border border-black/10 p-2 min-[480px]:grid-cols-2 min-[720px]:grid-cols-3">
              {categoryOptions.data.map((category) => {
                const checked = categoryIds.includes(category.id)

                return (
                  <label
                    key={category.id}
                    className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1 hover:bg-black/[0.03]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) =>
                        setCategoryIds((current) =>
                          event.target.checked
                            ? [...current, category.id]
                            : current.filter((id) => id !== category.id),
                        )
                      }
                      className="size-4 shrink-0 accent-[#0A0A0A]"
                    />
                    <span className="truncate text-[13px] text-[#0A0A0A]" title={category.name}>
                      {category.name}
                    </span>
                    {category.status === 'inactive' ? (
                      <span className="shrink-0 rounded-full border border-black/10 px-2 py-0.5 text-[10px] text-black/45">
                        Inactiva
                      </span>
                    ) : null}
                  </label>
                )
              })}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-black/15 px-3.5 py-3 text-[11px] leading-5 text-black/45">
              Todavía no hay categorías. Créalas desde la pestaña Categorías del catálogo.
            </p>
          )}
        </div>

        <div className="mt-5 divide-y divide-black/[0.06] rounded-2xl border border-black/10">
          <div className="flex items-center justify-between gap-4 p-3">
            <div className="min-w-0">
              <Label htmlFor="edit-ivaEnabled" className="text-sm font-medium text-[#0A0A0A]">
                Cobra IVA (16%)
              </Label>
              <p className="mt-1 text-[11px] leading-4 text-black/40">
                Se aplica sobre la línea después del descuento global.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
              <span
                className={
                  ivaEnabled
                    ? 'text-[11px] font-medium text-[#0A0A0A]'
                    : 'text-[11px] font-medium text-black/40'
                }
              >
                {ivaEnabled ? 'Activo' : 'Inactivo'}
              </span>
              <Switch
                id="edit-ivaEnabled"
                checked={ivaEnabled}
                onCheckedChange={setIvaEnabled}
                aria-label="Activar IVA"
              />
            </div>
          </div>
          <div className="flex items-center justify-between gap-4 p-3">
            <div className="min-w-0">
              <Label htmlFor="edit-trackInventory" className="text-sm font-medium text-[#0A0A0A]">
                Controlar inventario
              </Label>
              <p className="mt-1 text-[11px] leading-4 text-black/40">
                En promociones, el inventario se descuenta de sus componentes.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
              <span
                className={
                  trackInventory
                    ? 'text-[11px] font-medium text-[#0A0A0A]'
                    : 'text-[11px] font-medium text-black/40'
                }
              >
                {trackInventory ? 'Activo' : 'Inactivo'}
              </span>
              <Switch
                id="edit-trackInventory"
                checked={trackInventory}
                onCheckedChange={setTrackInventory}
                aria-label="Controlar inventario"
              />
            </div>
          </div>
        </div>

        {error ? (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}
      </section>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[11px] text-black/40">
          {product
            ? `Última actualización: ${formatDateTime(product.updatedAt)}`
            : 'Después de crearlo podrás activarlo y asignarle precio en tus canales.'}
        </p>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button asChild variant="outline" className="rounded-xl border-black/10">
            <Link to="/catalogo">Cancelar</Link>
          </Button>
          <Button
            type="submit"
            disabled={isSubmitting || !sku.trim() || !name.trim()}
            className="rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85"
          >
            {isSubmitting ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Save className="size-4" />
            )}
            {isEditing ? 'Guardar cambios' : 'Crear producto'}
          </Button>
        </div>
      </div>
    </form>
  )
}
