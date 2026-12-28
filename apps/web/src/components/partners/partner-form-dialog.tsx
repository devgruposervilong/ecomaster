import { Pencil } from 'lucide-react'
import type { Partner } from '@ecomaster/shared'
import { PartnerForm } from '@/components/partners/partner-form'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

export function PartnerFormDialog({
  open,
  onOpenChange,
  partner,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  partner?: Partner | null
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl border-black/10 sm:max-w-2xl">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-2xl bg-[#BCD86C]">
            <Pencil className="size-4 text-[#0A0A0A]" />
          </div>
          <DialogTitle>Editar cliente</DialogTitle>
          <DialogDescription>
            Define el tipo de cliente, su nombre y canal de precios. Las notas internas son
            opcionales.
          </DialogDescription>
        </DialogHeader>

        <PartnerForm
          key={partner?.id ?? 'new'}
          partner={partner}
          onCancel={() => onOpenChange(false)}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}
