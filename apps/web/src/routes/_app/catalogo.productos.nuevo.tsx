import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowLeft, ShieldAlert } from 'lucide-react'
import { ProductForm } from '@/components/catalog/product-form'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { useMe } from '@/lib/auth-context'

export const Route = createFileRoute('/_app/catalogo/productos/nuevo')({
  component: NewProductPage,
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

function NewProductPage() {
  const me = useMe()
  const isAdmin = me.user.role === 'admin'

  if (!isAdmin) {
    return (
      <div className="space-y-5">
        <BackToCatalog />
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-black/15 px-6 py-14 text-center">
          <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-black/[0.04]">
            <ShieldAlert className="size-5 text-black/45" />
          </div>
          <p className="text-base font-medium text-[#0A0A0A]">Creación no disponible</p>
          <p className="mt-1 max-w-md text-sm leading-6 text-black/50">
            Solo los administradores pueden crear artículos en el catálogo global.
          </p>
          <Button asChild variant="outline" className="mt-5 rounded-xl border-black/10">
            <Link to="/catalogo">Volver al catálogo</Link>
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <BackToCatalog />

      <PageHeader
        eyebrow="Catálogo · Nuevo producto"
        title="Nuevo producto"
        description="El producto es global. El precio y la disponibilidad se definen por canal de precios."
      />

      <div className="max-w-4xl">
        <ProductForm />
      </div>
    </div>
  )
}
