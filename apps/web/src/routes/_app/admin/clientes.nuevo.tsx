import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { PartnerForm } from '@/components/partners/partner-form'

export const Route = createFileRoute('/_app/admin/clientes/nuevo')({
  component: NewClientPage,
})

function BackToClients() {
  return (
    <Link
      to="/admin/clientes"
      className="inline-flex items-center gap-1.5 text-xs font-medium text-black/50 transition-colors hover:text-[#0A0A0A]"
    >
      <ArrowLeft className="size-3.5" />
      Volver a clientes
    </Link>
  )
}

function NewClientPage() {
  const navigate = useNavigate()

  return (
    <div className="space-y-5">
      <BackToClients />

      <PageHeader
        eyebrow="Administración · Nuevo cliente"
        title="Nuevo cliente"
        description="Registra un aliado comercial, empleado o el cliente global de eventos con su canal de precios y almacén por defecto."
      />

      <div className="max-w-4xl">
        <PartnerForm
          onDone={() => void navigate({ to: '/admin/clientes' })}
          onCancel={() => void navigate({ to: '/admin/clientes' })}
        />
      </div>
    </div>
  )
}
