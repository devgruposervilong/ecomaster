import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import type { ChannelPriceSheetRow, Currency } from '@ecomaster/shared'
import { StatusBadge } from '@/components/status-badge'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { apiFetch, errorMessage, jsonBody } from '@/lib/api'
import { currencySymbol, formatAmount } from '@/lib/format'
import { parsePriceInput, toPriceInput } from '@/lib/price'

function usePriceSheetInvalidate(channelId: string) {
  const queryClient = useQueryClient()

  return async function invalidate() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['channel-price-sheet', channelId] }),
      queryClient.invalidateQueries({ queryKey: ['products'] }),
      queryClient.invalidateQueries({ queryKey: ['channel-prices', channelId] }),
      queryClient.invalidateQueries({ queryKey: ['product-history'] }),
      queryClient.invalidateQueries({ queryKey: ['channels'] }),
    ])
  }
}

export function ChannelPriceCell({
  channelId,
  row,
  currency,
  readOnly = false,
}: {
  channelId: string
  row: ChannelPriceSheetRow
  currency: Currency
  readOnly?: boolean
}) {
  const invalidate = usePriceSheetInvalidate(channelId)
  const [value, setValue] = useState(toPriceInput(row.price))
  const [saving, setSaving] = useState(false)
  const busy = useRef(false)

  useEffect(() => {
    setValue(toPriceInput(row.price))
  }, [row.price, row.itemId])

  async function commit() {
    if (readOnly || busy.current) return

    const parsed = parsePriceInput(value)

    if (parsed === undefined || parsed === null) {
      toast.error('Usa un precio válido')
      setValue(toPriceInput(row.price))
      return
    }

    if (parsed === row.price) return

    busy.current = true
    setSaving(true)

    try {
      await apiFetch(`/api/catalog/channels/${channelId}/prices/${row.itemId}`, {
        method: 'PATCH',
        body: jsonBody({ price: parsed }),
      })
      await invalidate()
      toast.success('Precio actualizado')
    } catch (error) {
      toast.error(errorMessage(error))
      setValue(toPriceInput(row.price))
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  if (readOnly) {
    return (
      <span className="whitespace-nowrap text-[13px] tabular-nums text-[#0A0A0A]">
        {formatAmount(row.price, currency)}
      </span>
    )
  }

  return (
    <div className="relative w-[118px]">
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-black/35">
        {currencySymbol(currency)}
      </span>
      <Input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            event.currentTarget.blur()
          }
        }}
        inputMode="decimal"
        disabled={saving}
        aria-label={`Precio de ${row.name}`}
        className="h-9 rounded-lg border-black/15 pl-7 pr-7 text-right text-[12px] tabular-nums"
      />
      {saving ? (
        <Loader2 className="absolute right-2 top-1/2 size-3 -translate-y-1/2 animate-spin text-black/30" />
      ) : null}
    </div>
  )
}

export function ChannelPriceStatusToggle({
  channelId,
  row,
  readOnly = false,
}: {
  channelId: string
  row: ChannelPriceSheetRow
  readOnly?: boolean
}) {
  const invalidate = usePriceSheetInvalidate(channelId)
  const [saving, setSaving] = useState(false)
  const busy = useRef(false)

  async function toggle() {
    if (readOnly || busy.current) return

    const nextStatus = row.status === 'active' ? 'inactive' : 'active'
    busy.current = true
    setSaving(true)

    try {
      await apiFetch(`/api/catalog/channels/${channelId}/prices/${row.itemId}`, {
        method: 'PATCH',
        body: jsonBody({ status: nextStatus }),
      })
      await invalidate()
      toast.success(nextStatus === 'active' ? 'Precio activado' : 'Precio desactivado')
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  if (readOnly) {
    return <StatusBadge status={row.status} />
  }

  return (
    <div className="flex items-center gap-2">
      <Switch
        checked={row.status === 'active'}
        onCheckedChange={() => void toggle()}
        disabled={saving}
        aria-label={`Estado del precio de ${row.name}`}
      />
      <span className="text-[11px] text-black/50">
        {row.status === 'active' ? 'Activo' : 'Inactivo'}
      </span>
      {saving ? <Loader2 className="size-3 animate-spin text-black/30" /> : null}
    </div>
  )
}
