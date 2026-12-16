import { useEffect, useState } from 'react'
import { Copy, ExternalLink, QrCode } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import type { Partner } from '@ecomaster/shared'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

function portalUrl() {
  if (typeof window === 'undefined') return '/empleado'
  return `${window.location.origin}/empleado`
}

export function PartnerPortalDialog({
  open,
  onOpenChange,
  partner,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  partner: Partner | null
}) {
  const [copied, setCopied] = useState(false)
  const url = portalUrl()

  useEffect(() => {
    if (open) setCopied(false)
  }, [open, partner?.id])

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      toast.success('Enlace del portal copiado')
    } catch {
      toast.error('No pudimos copiar el enlace. Selecciónalo manualmente.')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl border-black/10 sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-2xl bg-[#BCD86C]">
            <QrCode className="size-4 text-[#0A0A0A]" />
          </div>
          <DialogTitle>Portal de ventas del empleado</DialogTitle>
          <DialogDescription>
            {partner
              ? `Comparte este QR con ${partner.name}. Al abrirlo, el empleado debe escribir su cédula registrada para entrar al punto de venta.`
              : 'Comparte este QR con el empleado para que entre al punto de venta con su cédula.'}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center gap-4">
          <div className="rounded-3xl border border-black/10 bg-white p-5">
            <QRCodeSVG value={url} size={208} level="M" marginSize={2} />
          </div>

          {partner?.documentId ? (
            <p className="rounded-full bg-black/[0.04] px-3 py-1.5 text-[11.5px] text-black/55">
              Cédula registrada: <span className="font-medium text-[#0A0A0A]">{partner.documentId}</span>
            </p>
          ) : null}

          <p className="break-all text-center text-[11px] leading-5 text-black/40">{url}</p>
        </div>

        <DialogFooter className="gap-2 pt-2 sm:justify-center">
          <Button
            type="button"
            variant="outline"
            onClick={copyLink}
            className="rounded-xl border-black/10"
          >
            <Copy className="size-4" />
            {copied ? 'Enlace copiado' : 'Copiar enlace'}
          </Button>
          <Button asChild className="rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85">
            <a href={url} target="_blank" rel="noreferrer">
              <ExternalLink className="size-4" />
              Abrir portal
            </a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
