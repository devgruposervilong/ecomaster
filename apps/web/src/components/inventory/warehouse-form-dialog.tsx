import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2, Warehouse as WarehouseIcon } from 'lucide-react'
import { toast } from 'sonner'
import type { Warehouse } from '@ecomaster/shared'
import { WAREHOUSE_STATUS_LABELS } from '@ecomaster/shared'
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

type WarehouseDraft = {
  name: string
  code: string
  description: string
  status: 'active' | 'inactive'
  isDefault: boolean
  allowNegativeStock: boolean
}

const EMPTY: WarehouseDraft = {
  name: '',
  code: '',
  description: '',
  status: 'active',
  isDefault: false,
  allowNegativeStock: false,
}

export function WarehouseFormDialog({
  open,
  onOpenChange,
  warehouse,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  warehouse: Warehouse | null
  onSaved: () => void
}) {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<WarehouseDraft>(EMPTY)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setDraft(
      warehouse
        ? {
            name: warehouse.name,
            code: warehouse.code ?? '',
            description: warehouse.description ?? '',
            status: warehouse.status,
            isDefault: warehouse.isDefault,
            allowNegativeStock: warehouse.allowNegativeStock,
          }
        : EMPTY,
    )
  }, [open, warehouse])

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        name: draft.name.trim(),
        code: draft.code.trim(),
        description: draft.description.trim(),
        status: draft.status,
        isDefault: draft.isDefault,
        allowNegativeStock: draft.allowNegativeStock,
      }

      return warehouse
        ? apiFetch(`/api/inventory/warehouses/${warehouse.id}`, {
            method: 'PATCH',
            body: jsonBody(payload),
          })
        : apiFetch('/api/inventory/warehouses', {
            method: 'POST',
            body: jsonBody(payload),
          })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['inventory-warehouses'] })
      await queryClient.invalidateQueries({ queryKey: ['inventory-warehouse-options'] })
      await queryClient.invalidateQueries({ queryKey: ['sales-warehouse-options'] })
      toast.success(warehouse ? 'Almacén actualizado' : 'Almacén creado')
      onOpenChange(false)
      onSaved()
    },
    onError: (mutationError) => setError(errorMessage(mutationError)),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl border-black/10 sm:max-w-lg">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-2xl bg-[#BCD86C]">
            <WarehouseIcon className="size-4 text-[#0A0A0A]" />
          </div>
          <DialogTitle>{warehouse ? 'Editar almacén' : 'Nuevo almacén'}</DialogTitle>
          <DialogDescription>
            Los almacenes agrupan el stock por ubicación. Solo puede haber uno predeterminado.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="warehouse-name">Nombre</Label>
            <Input
              id="warehouse-name"
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              placeholder="Almacén principal"
              className="rounded-xl border-black/15"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="warehouse-code">Código (opcional)</Label>
              <Input
                id="warehouse-code"
                value={draft.code}
                onChange={(event) => setDraft({ ...draft, code: event.target.value })}
                placeholder="PRINCIPAL"
                className="rounded-xl border-black/15"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Estado</Label>
              <Select
                value={draft.status}
                onValueChange={(value) =>
                  setDraft({ ...draft, status: value as WarehouseDraft['status'] })
                }
              >
                <SelectTrigger className="rounded-xl border-black/15">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">{WAREHOUSE_STATUS_LABELS.active}</SelectItem>
                  <SelectItem value="inactive">{WAREHOUSE_STATUS_LABELS.inactive}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="warehouse-description">Descripción (opcional)</Label>
            <Textarea
              id="warehouse-description"
              value={draft.description}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              placeholder="Ubicación, responsable o notas del almacén"
              className="rounded-xl border-black/15"
            />
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-black/10 px-3 py-2.5">
            <input
              type="checkbox"
              checked={draft.isDefault}
              onChange={(event) => setDraft({ ...draft, isDefault: event.target.checked })}
              className="mt-0.5 size-4 accent-[#0A0A0A]"
            />
            <span>
              <span className="block text-[12.5px] font-medium text-[#0A0A0A]">
                Almacén predeterminado
              </span>
              <span className="block text-[11px] text-black/45">
                Se usa para vender cuando no se elige otro almacén.
              </span>
            </span>
          </label>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-black/10 px-3 py-2.5">
            <input
              type="checkbox"
              checked={draft.allowNegativeStock}
              onChange={(event) =>
                setDraft({ ...draft, allowNegativeStock: event.target.checked })
              }
              className="mt-0.5 size-4 accent-[#0A0A0A]"
            />
            <span>
              <span className="block text-[12.5px] font-medium text-[#0A0A0A]">
                Permitir ventas sin stock
              </span>
              <span className="block text-[11px] leading-4 text-black/45">
                Deja salir mercancía aunque no haya saldo cargado y asume inventario
                físico. El kardex puede quedar negativo hasta regularizarlo.
              </span>
            </span>
          </label>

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
            disabled={save.isPending || draft.name.trim().length < 2}
            className="rounded-xl bg-[#0A0A0A] text-white hover:bg-black/85"
          >
            {save.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
