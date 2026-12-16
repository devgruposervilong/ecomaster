import { useMemo, useState } from 'react'
import { Search, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { formatNumber, initials } from '@/lib/format'
import { normalizeSearch } from '@/lib/sale-preview'
import { cn } from '@/lib/utils'

export type PickerProduct = {
  id: string
  sku: string
  name: string
  barcode?: string | null
}

const CARD_TINTS = [
  { background: 'bg-[#FEF2F2]', text: 'text-[#DC2626]' },
  { background: 'bg-[#EFF6FF]', text: 'text-[#2563EB]' },
  { background: 'bg-[#FFFBEB]', text: 'text-[#D97706]' },
  { background: 'bg-[#F0FDF4]', text: 'text-[#16A34A]' },
  { background: 'bg-[#FAF5FF]', text: 'text-[#9333EA]' },
  { background: 'bg-[#F0F9FF]', text: 'text-[#0284C7]' },
]

function cardTint(product: PickerProduct) {
  let hash = 0
  for (let index = 0; index < product.id.length; index += 1) {
    hash = (hash * 31 + product.id.charCodeAt(index)) >>> 0
  }
  return CARD_TINTS[hash % CARD_TINTS.length]!
}

export function ProductPickerGrid({
  products,
  selected,
  onPick,
  loading = false,
  emptyMessage = 'No hay productos disponibles.',
  className,
  maxHeightClassName = 'max-h-[320px]',
}: {
  products: PickerProduct[]
  /** Cantidad ya incluida en el movimiento, por producto. */
  selected: Record<string, number>
  onPick: (product: PickerProduct) => void
  loading?: boolean
  emptyMessage?: string
  className?: string
  maxHeightClassName?: string
}) {
  const [search, setSearch] = useState('')

  const visibleProducts = useMemo(() => {
    const term = normalizeSearch(search)
    if (!term) return products
    return products.filter(
      (product) =>
        normalizeSearch(product.name).includes(term) ||
        normalizeSearch(product.sku).includes(term) ||
        normalizeSearch(product.barcode ?? '').includes(term),
    )
  }, [products, search])

  return (
    <div className={cn('space-y-2.5', className)}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-black/35" />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar por nombre, SKU o código…"
          aria-label="Buscar producto"
          autoComplete="off"
          spellCheck={false}
          className={cn(
            'h-10 rounded-xl border-black/12 bg-white pl-10 text-[12.5px]',
            search ? 'pr-10' : '',
          )}
        />
        {search ? (
          <button
            type="button"
            onClick={() => setSearch('')}
            className="absolute right-2.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-black/35 transition-colors hover:bg-black/[0.06] hover:text-black/70"
            aria-label="Limpiar búsqueda"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-[132px] animate-pulse rounded-xl border border-black/[0.06] bg-black/[0.03]"
            />
          ))}
        </div>
      ) : visibleProducts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-black/12 px-4 py-10 text-center">
          <p className="text-[12.5px] font-medium text-[#0A0A0A]">Sin resultados</p>
          <p className="mt-1 text-[11.5px] text-black/45">
            {search ? `No encontramos productos para «${search.trim()}».` : emptyMessage}
          </p>
        </div>
      ) : (
        <div className={cn('overflow-y-auto pr-0.5', maxHeightClassName)}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {visibleProducts.map((product) => {
              const quantity = selected[product.id] ?? 0
              const tint = cardTint(product)

              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => onPick(product)}
                  aria-pressed={quantity > 0}
                  aria-label={`Agregar ${product.name}`}
                  title={product.name}
                  className={cn(
                    'group relative flex min-w-0 flex-col rounded-xl border bg-white p-2 text-left transition-all',
                    'hover:-translate-y-0.5 hover:border-black/25 hover:shadow-[0_10px_24px_-20px_rgba(10,10,10,0.45)]',
                    quantity > 0
                      ? 'border-[#BCD86C] bg-[#FAFDEF] ring-1 ring-[#BCD86C]/60'
                      : 'border-black/10',
                  )}
                >
                  {quantity > 0 ? (
                    <span className="absolute right-1.5 top-1.5 z-10 inline-flex min-w-5 items-center justify-center rounded-full bg-[#0A0A0A] px-1 py-0.5 text-[9.5px] font-semibold tabular-nums text-white">
                      {formatNumber(quantity)}
                    </span>
                  ) : null}

                  <div
                    className={cn(
                      'flex h-14 items-center justify-center rounded-lg',
                      tint.background,
                    )}
                  >
                    <span
                      className={cn(
                        'text-[18px] font-bold leading-none tracking-[-0.02em]',
                        tint.text,
                      )}
                    >
                      {initials(product.name)}
                    </span>
                  </div>

                  <p className="mt-1.5 line-clamp-2 min-h-[30px] text-[10.5px] font-medium uppercase leading-[1.35] tracking-[0.01em] text-[#0A0A0A]">
                    {product.name}
                  </p>
                  <p className="mt-0.5 truncate text-[9px] text-black/35">SKU {product.sku}</p>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
