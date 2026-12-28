import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Users } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { PartnerForm } from '@/components/partners/partner-form'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { partnerQuery } from '@/lib/queries'

export const Route = createFileRoute('/_app/admin/clientes/$partnerId')({
  component: EditClientPage,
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

function EditClientPage() {
  const { partnerId } = Route.useParams()
  const navigate = useNavigate()
  const partnerResult = useQuery(partnerQuery(partnerId))
  const partner = partnerResult.data

  if (partnerResult.isLoading) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-5">
        <BackToClients />
        <div className="h-20 animate-pulse rounded-2xl bg-black/[0.04]" />
        <div className="h-[560px] animate-pulse rounded-2xl bg-black/[0.04]" />
      </div>
    )
  }

  if (partnerResult.isError || !partner) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-5">
        <BackToClients />
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-black/15 px-6 py-14 text-center">
          <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-black/[0.04]">
            <Users className="size-5 text-black/45" />
          </div>
          <p className="text-base font-medium text-[#0A0A0A]">No encontramos este cliente</p>
          <p className="mt-1 max-w-md text-sm leading-6 text-black/50">
            Puede que haya sido eliminado o que el enlace no sea válido.
          </p>
          <Button asChild variant="outline" className="mt-5 rounded-xl border-black/10">
            <Link to="/admin/clientes">Volver a clientes</Link>
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <BackToClients />

      <PageHeader
        eyebrow="Administración · Edición de cliente"
        title={partner.name}
        description={`${partner.clientTypeName} · ${partner.currency} · ${partner.channelName}`}
        actions={<StatusBadge status={partner.status} />}
      />

      <Card className="rounded-2xl border-black/10 py-0 shadow-[0_4px_24px_-12px_rgba(0,0,0,0.18)]">
        <CardContent className="p-4 sm:p-6">
          <PartnerForm
            key={partner.id}
            partner={partner}
            onDone={() => void navigate({ to: '/admin/clientes' })}
            onCancel={() => void navigate({ to: '/admin/clientes' })}
          />
        </CardContent>
      </Card>
    </div>
  )
}
