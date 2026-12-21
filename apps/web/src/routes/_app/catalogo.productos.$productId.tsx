import { useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Package, ShieldAlert } from 'lucide-react'
import { PRODUCT_UNIT_LABELS } from '@ecomaster/shared'
import { ProductChannelPrices } from '@/components/catalog/channel-price-editor'
import { ProductComponentsEditor } from '@/components/catalog/product-components-editor'
import { ProductEditForm } from '@/components/catalog/product-edit-form'
import { ProductHistoryDialog } from '@/components/catalog/product-history-dialog'
import { PageHeader } from '@/components/page-header'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { useMe } from '@/lib/auth-context'
import { channelsQuery, productQuery } from '@/lib/queries'

export const Route = createFileRoute('/_app/catalogo/productos/$productId')({
  component: ProductDetailPage,
})

function BackToCatalog() {
  return (
    <Link
      to="/catalogo"
      className="inline-flex items-center gap-1.5 text-xs font-medium text-black/50 transition-colors hover:text-[#0A0A0A]"
    >
      <ArrowLeft className="size-3.5" />
      Volver al catálogo
    </Link>
  )
}

function ProductDetailPage() {
  const { productId } = Route.useParams()
  const me = useMe()
  const navigate = useNavigate()
  const isAdmin = me.user.role === 'admin'
  const [historyChannelId, setHistoryChannelId] = useState<string | null>(null)

  const productResult = useQuery({
    ...productQuery(productId),
    enabled: isAdmin && Boolean(productId),
  })
  const channels = useQuery({
    ...channelsQuery({ pageSize: 100 }),
    enabled: isAdmin,
  })

  if (!isAdmin) {
    return (
      <div className="space-y-5">
        <BackToCatalog />
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-black/15 px-6 py-14 text-center">
          <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-black/[0.04]">
            <ShieldAlert className="size-5 text-black/45" />
          </div>
          <p className="text-base font-medium text-[#0A0A0A]">Edición no disponible</p>
          <p className="mt-1 max-w-md text-sm leading-6 text-black/50">
            Solo los administradores pueden editar los artículos del catálogo global.
          </p>
          <Button asChild variant="outline" className="mt-5 rounded-xl border-black/10">
            <Link to="/catalogo">Volver al catálogo</Link>
          </Button>
        </div>
      </div>
    )
  }

  if (productResult.isLoading) {
    return (
      <div className="space-y-5">
        <BackToCatalog />
        <div className="h-20 animate-pulse rounded-2xl bg-black/[0.04]" />
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]">
          <div className="h-[520px] animate-pulse rounded-2xl bg-black/[0.04]" />
          <div className="h-[280px] animate-pulse rounded-2xl bg-black/[0.04]" />
        </div>
      </div>
    )
  }

  if (productResult.isError || !productResult.data) {
    return (
      <div className="space-y-5">
        <BackToCatalog />
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-black/15 px-6 py-14 text-center">
          <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-black/[0.04]">
            <Package className="size-5 text-black/45" />
          </div>
          <p className="text-base font-medium text-[#0A0A0A]">No encontramos este producto</p>
          <p className="mt-1 max-w-md text-sm leading-6 text-black/50">
            Puede que haya sido eliminado o que el enlace no sea válido.
          </p>
          <Button asChild variant="outline" className="mt-5 rounded-xl border-black/10">
            <Link to="/catalogo">Volver al catálogo</Link>
          </Button>
        </div>
      </div>
    )
  }

  const product = productResult.data
  const allChannels = channels.data?.data ?? []

  return (
    <div className="space-y-5">
      <BackToCatalog />

      <PageHeader
        eyebrow="Catálogo · Edición de producto"
        title={product.name}
        description={`${product.sku}${product.barcode ? ` · ${product.barcode}` : ''} · ${product.unit} (${PRODUCT_UNIT_LABELS[product.unit]})`}
        actions={<StatusBadge status={product.status} />}
      />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,440px)]">
        <ProductEditForm key={product.id} product={product} />

        <div className="space-y-5">
          <section className="rounded-2xl border border-black/10 bg-white p-4 sm:p-5">
            <div className="mb-3">
              <h2 className="text-sm font-semibold text-[#0A0A0A]">Canales y precios</h2>
              <p className="mt-1 text-[11px] leading-5 text-black/45">
                Activa el artículo por canal y edita su precio. El historial conserva cada cambio
                registrado.
              </p>
            </div>
            <ProductChannelPrices
              product={product}
              onHistory={setHistoryChannelId}
              onOpenChannel={(channelId) =>
                navigate({
                  to: '/catalogo/$channelId',
                  params: { channelId },
                })
              }
            />
          </section>

          {product.type === 'promotion' ? (
            <section className="rounded-2xl border border-black/10 bg-white p-4 sm:p-5">
              <div className="mb-3">
                <h2 className="text-sm font-semibold text-[#0A0A0A]">Armado de la promoción</h2>
                <p className="mt-1 text-[11px] leading-5 text-black/45">
                  Define los productos y cantidades que descuenta esta promoción al venderse.
                </p>
              </div>
              <ProductComponentsEditor
                product={product}
                active
                saveLabel="Guardar componentes"
                successMessage="Componentes actualizados"
              />
            </section>
          ) : null}
        </div>
      </div>

      <ProductHistoryDialog
        open={historyChannelId !== null}
        onOpenChange={(open) => {
          if (!open) setHistoryChannelId(null)
        }}
        product={product}
        channels={allChannels}
        initialChannelId={historyChannelId}
      />
    </div>
  )
}
