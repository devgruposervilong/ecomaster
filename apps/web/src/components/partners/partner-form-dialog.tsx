import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from '@tanstack/react-form'
import { Loader2, Pencil, UserRoundPlus } from 'lucide-react'
import { toast } from 'sonner'
import {
  CLIENT_TYPE_DESCRIPTIONS,
  CLIENT_TYPE_LABELS,
  type ClientTypeId,
  type Partner,
} from '@ecomaster/shared'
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
import {
  channelOptionsQuery,
  clientTypesQuery,
  inventoryWarehouseOptionsQuery,
} from '@/lib/queries'

export function PartnerFormDialog({
  open,
  onOpenChange,
  partner,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  partner?: Partner | null
}) {
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const isEditing = Boolean(partner)
  const { data: channels = [] } = useQuery(channelOptionsQuery())
  const { data: clientTypes = [] } = useQuery(clientTypesQuery)
  const { data: warehouses = [] } = useQuery(inventoryWarehouseOptionsQuery)
  const activeWarehouses = warehouses.filter((warehouse) => warehouse.status === 'active')
  const fallbackWarehouseId =
    activeWarehouses.find((warehouse) => warehouse.isDefault)?.id ??
    activeWarehouses[0]?.id ??
    'wh-principal'

  const form = useForm({
    defaultValues: {
      name: partner?.name ?? '',
      alias: partner?.alias ?? '',
      rif: partner?.rif ?? '',
      clientTypeId: (partner?.clientTypeId ?? 'comercial') as ClientTypeId,
      documentId: partner?.documentId ?? '',
      currency: (partner?.currency ?? 'USD') as 'USD' | 'EUR' | 'VES',
      channelId: partner?.channelId ?? '',
      defaultWarehouseId: partner?.defaultWarehouseId ?? '',
      status: (partner?.status ?? 'active') as 'active' | 'inactive',
      contactName: partner?.contactName ?? '',
      contactPhone: partner?.contactPhone ?? '',
      contactEmail: partner?.contactEmail ?? '',
      notes: partner?.notes ?? '',
    },
    onSubmit: async ({ value }) => {
      setError(null)

      const payload = {
        name: value.name.trim(),
        alias: value.alias.trim(),
        rif: value.rif.trim().toUpperCase(),
        clientTypeId: value.clientTypeId,
        documentId: value.clientTypeId === 'empleado' ? value.documentId.trim() : '',
        currency: value.currency,
        channelId: value.channelId,
        defaultWarehouseId: value.defaultWarehouseId,
        contactName: value.contactName.trim(),
        contactPhone: value.contactPhone.trim(),
        contactEmail: value.contactEmail.trim(),
        notes: value.notes.trim(),
      }

      try {
        if (partner) {
          await apiFetch(`/api/admin/partners/${partner.id}`, {
            method: 'PATCH',
            body: jsonBody({
              ...payload,
              status: value.status,
            }),
          })
        } else {
          await apiFetch('/api/admin/partners', {
            method: 'POST',
            body: jsonBody(payload),
          })
        }

        await queryClient.invalidateQueries({ queryKey: ['partners'] })
        await queryClient.invalidateQueries({ queryKey: ['partner-options'] })
        await queryClient.invalidateQueries({ queryKey: ['sales-partner-options'] })
        await queryClient.invalidateQueries({ queryKey: ['users'] })
        await queryClient.invalidateQueries({ queryKey: ['invites'] })
        await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
        toast.success(isEditing ? 'Cliente actualizado' : 'Cliente creado')
        onOpenChange(false)
      } catch (submitError) {
        setError(errorMessage(submitError))
      }
    },
  })

  useEffect(() => {
    if (!open) return

    setError(null)
    form.reset({
      name: partner?.name ?? '',
      alias: partner?.alias ?? '',
      rif: partner?.rif ?? '',
      clientTypeId: (partner?.clientTypeId ?? 'comercial') as ClientTypeId,
      documentId: partner?.documentId ?? '',
      currency: (partner?.currency ?? 'USD') as 'USD' | 'EUR' | 'VES',
      channelId: partner?.channelId ?? '',
      defaultWarehouseId: partner?.defaultWarehouseId ?? '',
      status: (partner?.status ?? 'active') as 'active' | 'inactive',
      contactName: partner?.contactName ?? '',
      contactPhone: partner?.contactPhone ?? '',
      contactEmail: partner?.contactEmail ?? '',
      notes: partner?.notes ?? '',
    })
  }, [open, partner?.id])

  useEffect(() => {
    if (!open || partner) return
    if (form.state.values.defaultWarehouseId) return
    form.setFieldValue('defaultWarehouseId', fallbackWarehouseId)
  }, [open, partner, fallbackWarehouseId, form])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl border-black/10 sm:max-w-2xl">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-2xl bg-[#BCD86C]">
            {isEditing ? (
              <Pencil className="size-4 text-[#0A0A0A]" />
            ) : (
              <UserRoundPlus className="size-4 text-[#0A0A0A]" />
            )}
          </div>
          <DialogTitle>{isEditing ? 'Editar cliente' : 'Nuevo cliente'}</DialogTitle>
          <DialogDescription>
            Define el tipo de cliente, su nombre y canal de precios. Los datos de contacto y las
            notas son opcionales.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
            void form.handleSubmit()
          }}
        >
          <form.Field
            name="name"
            children={(field) => (
              <div className="space-y-2">
                <Label htmlFor={field.name}>Nombre del cliente</Label>
                <Input
                  id={field.name}
                  name={field.name}
                  placeholder="Ej. MI FLORIS"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  className="h-11 rounded-xl border-black/15"
                  required
                />
              </div>
            )}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <form.Field
              name="alias"
              children={(field) => (
                <div className="space-y-2">
                  <Label htmlFor={field.name}>Alias comercial</Label>
                  <Input
                    id={field.name}
                    name={field.name}
                    placeholder="Ej. Floris"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    maxLength={60}
                    className="h-11 rounded-xl border-black/15"
                  />
                </div>
              )}
            />

            <form.Field
              name="rif"
              children={(field) => (
                <div className="space-y-2">
                  <Label htmlFor={field.name}>RIF</Label>
                  <Input
                    id={field.name}
                    name={field.name}
                    placeholder="J-12345678-9"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value.toUpperCase())}
                    maxLength={20}
                    autoCapitalize="characters"
                    className="h-11 rounded-xl border-black/15"
                  />
                </div>
              )}
            />
          </div>

          <form.Field
            name="clientTypeId"
            children={(field) => (
              <div className="space-y-2">
                <Label>Tipo de cliente</Label>
                <Select
                  value={field.state.value}
                  onValueChange={(value) => field.handleChange(value as ClientTypeId)}
                >
                  <SelectTrigger className="h-11 w-full rounded-xl border-black/15">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {clientTypes.length > 0
                      ? clientTypes.map((type) => (
                          <SelectItem key={type.id} value={type.id}>
                            {type.name}
                          </SelectItem>
                        ))
                      : (Object.keys(CLIENT_TYPE_LABELS) as ClientTypeId[]).map((type) => (
                          <SelectItem key={type} value={type}>
                            {CLIENT_TYPE_LABELS[type]}
                          </SelectItem>
                        ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] leading-4 text-black/40">
                  {clientTypes.find((type) => type.id === field.state.value)?.description ??
                    CLIENT_TYPE_DESCRIPTIONS[field.state.value]}
                </p>
              </div>
            )}
          />

          <form.Subscribe
            selector={(state) => state.values.clientTypeId}
            children={(clientTypeId) =>
              clientTypeId === 'empleado' ? (
                <div className="rounded-2xl border border-[#BFDBFE] bg-[#EFF6FF] p-4">
                  <form.Field
                    name="documentId"
                    children={(field) => (
                      <div className="space-y-2">
                        <Label htmlFor={field.name}>Cédula del empleado</Label>
                        <Input
                          id={field.name}
                          name={field.name}
                          placeholder="V-12345678"
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(event) => field.handleChange(event.target.value)}
                          maxLength={30}
                          autoCapitalize="characters"
                          className="h-11 rounded-xl border-black/15 bg-white"
                          required
                        />
                        <p className="text-[11px] leading-4 text-[#1D4ED8]/70">
                          El empleado escribirá esta cédula en el portal de ventas. Debe ser única
                          entre los empleados.
                        </p>
                      </div>
                    )}
                  />
                </div>
              ) : clientTypeId === 'evento' ? (
                <div className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-4 text-[12px] leading-5 text-[#92400E]">
                  Este es el cliente global para las ventas de eventos. Solo puede existir un
                  cliente de este tipo: úsalo en el punto de venta y etiqueta cada venta con su
                  evento.
                </div>
              ) : null
            }
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <form.Field
              name="currency"
              children={(field) => (
                <div className="space-y-2">
                  <Label>Moneda base</Label>
                  <Select
                    value={field.state.value}
                    onValueChange={(value) => {
                      field.handleChange(value as 'USD' | 'EUR' | 'VES')
                      form.setFieldValue('channelId', '')
                    }}
                  >
                    <SelectTrigger className="h-11 w-full rounded-xl border-black/15">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="USD">USD · Dólar</SelectItem>
                      <SelectItem value="EUR">EUR · Euro</SelectItem>
                      <SelectItem value="VES">VES · Bolívar</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            />

            {isEditing ? (
              <form.Field
                name="status"
                children={(field) => (
                  <div className="space-y-2">
                    <Label>Estado</Label>
                    <Select
                      value={field.state.value}
                      onValueChange={(value) => field.handleChange(value as 'active' | 'inactive')}
                    >
                      <SelectTrigger className="h-11 w-full rounded-xl border-black/15">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="active">Activo</SelectItem>
                        <SelectItem value="inactive">Inactivo</SelectItem>
                      </SelectContent>
                    </Select>
                    {field.state.value === 'inactive' ? (
                      <p className="text-[11px] leading-4 text-black/40">
                        Sus usuarios quedarán suspendidos hasta que reactives el cliente.
                      </p>
                    ) : null}
                  </div>
                )}
              />
            ) : (
              <div className="space-y-2">
                <Label>Estado</Label>
                <div className="flex h-11 items-center rounded-xl border border-black/10 bg-black/[0.02] px-3.5 text-sm text-black/45">
                  Activo al crear
                </div>
              </div>
            )}
          </div>

          <form.Field
            name="channelId"
            children={(field) => {
              const options = channels.filter(
                (channel) =>
                  channel.currency === form.state.values.currency &&
                  (channel.status === 'active' || channel.id === partner?.channelId),
              )

              return (
                <div className="space-y-2">
                  <Label>Canal de precios</Label>
                  <Select
                    value={field.state.value}
                    onValueChange={(value) => field.handleChange(value)}
                    disabled={options.length === 0}
                  >
                    <SelectTrigger className="h-11 w-full rounded-xl border-black/15">
                      <SelectValue placeholder="Selecciona un canal" />
                    </SelectTrigger>
                    <SelectContent>
                      {options.map((channel) => (
                        <SelectItem key={channel.id} value={channel.id}>
                          {channel.name} · {channel.currency}
                          {channel.status === 'inactive' ? ' · inactivo' : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] leading-4 text-black/40">
                    El canal debe estar en la misma moneda que el cliente (
                    {form.state.values.currency}). Varios clientes pueden compartir el mismo canal.
                  </p>
                  {options.length === 0 ? (
                    <p className="text-[11px] font-medium text-red-600">
                      No hay canales en {form.state.values.currency}. Crea uno en Catálogo antes de
                      guardar.
                    </p>
                  ) : null}
                </div>
              )
            }}
          />

          <form.Field
            name="defaultWarehouseId"
            children={(field) => (
              <div className="space-y-2">
                <Label>Almacén por defecto</Label>
                <Select
                  value={field.state.value}
                  onValueChange={(value) => field.handleChange(value)}
                >
                  <SelectTrigger className="h-11 w-full rounded-xl border-black/15">
                    <SelectValue placeholder="Selecciona un almacén" />
                  </SelectTrigger>
                  <SelectContent>
                    {activeWarehouses.map((warehouse) => (
                      <SelectItem key={warehouse.id} value={warehouse.id}>
                        {warehouse.name}
                        {warehouse.isDefault ? ' · principal' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] leading-4 text-black/40">
                  Se propone automáticamente al registrar una venta de este cliente. El vendedor
                  puede cambiarlo en el punto de venta.
                </p>
              </div>
            )}
          />

          <div className="rounded-2xl border border-black/10 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-black/35">
              Contacto
            </p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <form.Field
                name="contactName"
                children={(field) => (
                  <div className="space-y-2">
                    <Label htmlFor={field.name}>Nombre</Label>
                    <Input
                      id={field.name}
                      name={field.name}
                      placeholder="Persona de contacto"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) => field.handleChange(event.target.value)}
                      className="h-11 rounded-xl border-black/15"
                    />
                  </div>
                )}
              />
              <form.Field
                name="contactPhone"
                children={(field) => (
                  <div className="space-y-2">
                    <Label htmlFor={field.name}>Teléfono / WhatsApp</Label>
                    <Input
                      id={field.name}
                      name={field.name}
                      placeholder="+58 412 000 0000"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) => field.handleChange(event.target.value)}
                      className="h-11 rounded-xl border-black/15"
                    />
                  </div>
                )}
              />
              <form.Field
                name="contactEmail"
                children={(field) => (
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor={field.name}>Correo</Label>
                    <Input
                      id={field.name}
                      name={field.name}
                      type="email"
                      placeholder="contacto@cliente.com"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) => field.handleChange(event.target.value)}
                      className="h-11 rounded-xl border-black/15"
                    />
                  </div>
                )}
              />
            </div>
          </div>

          <form.Field
            name="notes"
            children={(field) => (
              <div className="space-y-2">
                <Label htmlFor={field.name}>Notas internas (opcional)</Label>
                <Textarea
                  id={field.name}
                  name={field.name}
                  placeholder="Acuerdos, condiciones o detalles de la operación."
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                />
              </div>
            )}
          />

          {error ? (
            <div className="rounded-xl border border-black/10 bg-black/[0.03] px-3.5 py-3 text-sm">
              {error}
            </div>
          ) : null}

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="rounded-xl border-black/10"
            >
              Cancelar
            </Button>
            <form.Subscribe
              selector={(state) =>
                [
                  state.canSubmit,
                  state.isSubmitting,
                  state.values.channelId,
                  state.values.defaultWarehouseId,
                  state.values.clientTypeId,
                  state.values.documentId,
                ] as const
              }
              children={([
                canSubmit,
                isSubmitting,
                channelId,
                defaultWarehouseId,
                clientTypeId,
                documentId,
              ]) => (
                <Button
                  type="submit"
                  disabled={
                    !canSubmit ||
                    isSubmitting ||
                    !channelId ||
                    !defaultWarehouseId ||
                    (clientTypeId === 'empleado' && !documentId.trim())
                  }
                  className="rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85"
                >
                  {isSubmitting ? <Loader2 className="size-4 animate-spin" /> : null}
                  {isEditing ? 'Guardar cambios' : 'Crear cliente'}
                </Button>
              )}
            />
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
