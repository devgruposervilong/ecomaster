import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Loader2, LogOut, ReceiptText, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import type {
  CatalogProduct,
  Currency,
  DiscountType,
  Paginated,
  SaleDetail,
} from '@ecomaster/shared'
import { AuthShell } from '@/components/auth-shell'
import { BrandMark } from '@/components/brand-mark'
import { PosCart, type PosLine } from '@/components/sales/pos-cart'
import { PosCatalog, type PosCategory } from '@/components/sales/pos-catalog'
import { PosCheckoutDialog, type PosPaymentDraft } from '@/components/sales/pos-checkout-dialog'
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
import { ApiError, errorMessage, jsonBody } from '@/lib/api'
import { saleDateToIso, toBusinessDate } from '@/lib/dates'
import {
  clearEmployeeToken,
  employeeFetch,
  fetchEmployeeInfo,
  getEmployeeToken,
  loginEmployee,
  logoutEmployee,
  type EmployeePortalInfo,
} from '@/lib/employee-portal'
import { formatAmount, formatDateTime } from '@/lib/format'
import { calculatePreview, normalizeSearch } from '@/lib/sale-preview'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/empleado')({
  component: EmployeePortalPage,
})

function EmployeePortalPage() {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<EmployeePortalInfo | null>(null)
  const [checking, setChecking] = useState(true)
  const [sessionError, setSessionError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    if (!getEmployeeToken()) {
      setChecking(false)
      return
    }

    fetchEmployeeInfo()
      .then((info) => {
        if (!active) return
        setSession(info)
      })
      .catch(() => {
        clearEmployeeToken()
        if (!active) return
        setSessionError('Tu sesión expiró. Ingresa de nuevo con tu cédula.')
      })
      .finally(() => {
        if (active) setChecking(false)
      })

    return () => {
      active = false
    }
  }, [])

  const handleLogout = async () => {
    await logoutEmployee()
    queryClient.clear()
    setSession(null)
    setSessionError(null)
  }

  if (checking) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-4 bg-white">
        <BrandMark />
        <div className="flex items-center gap-2 text-sm text-black/45">
          <Loader2 className="size-4 animate-spin" />
          Cargando el portal…
        </div>
      </div>
    )
  }

  if (!session) {
    return (
      <EmployeeLogin
        initialError={sessionError}
        onLogin={(nextSession) => {
          setSessionError(null)
          setSession(nextSession)
        }}
      />
    )
  }

  return <EmployeePos session={session} onLogout={handleLogout} />
}

function EmployeeLogin({
  initialError,
  onLogin,
}: {
  initialError: string | null
  onLogin: (session: EmployeePortalInfo) => void
}) {
  const [documentId, setDocumentId] = useState('')
  const [error, setError] = useState<string | null>(initialError)
  const [submitting, setSubmitting] = useState(false)

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setError(null)
    setSubmitting(true)

    try {
      const session = await loginEmployee(documentId)
      onLogin({ employee: session.employee, partner: session.partner })
    } catch (submitError) {
      setError(errorMessage(submitError))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell
      eyebrow="Portal de empleados"
      footer="Eco Master · Portal de ventas"
      headline="Tus ventas, con los precios de empleado."
      description="Ingresa con la cédula que registró el administrador. Dentro solo verás el punto de venta con tu canal de precios ya cargado."
      bullets={[
        'Acceso con tu cédula registrada',
        'Precios especiales de empleado',
        'Tus ventas quedan registradas al instante',
      ]}
    >
      <div className="mb-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-black/35">
          Punto de venta
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-[-0.045em] text-[#0A0A0A]">
          Registra tu venta
        </h1>
        <p className="mt-2 text-sm leading-6 text-black/50">
          Escribe tu cédula tal como la registró el administrador. No necesitas correo ni
          contraseña.
        </p>
      </div>

      <form className="space-y-5" onSubmit={submit}>
        <div className="space-y-2">
          <Label htmlFor="employee-document">Cédula</Label>
          <Input
            id="employee-document"
            name="documentId"
            value={documentId}
            onChange={(event) => setDocumentId(event.target.value)}
            placeholder="V-12345678"
            autoCapitalize="characters"
            autoComplete="username"
            maxLength={30}
            className="h-11 rounded-xl border-black/15 bg-white px-3.5"
            required
            autoFocus
          />
        </div>

        {error ? (
          <div className="rounded-xl border border-black/10 bg-black/[0.03] px-3.5 py-3 text-sm text-[#0A0A0A]">
            {error}
          </div>
        ) : null}

        <Button
          type="submit"
          disabled={submitting || !documentId.trim()}
          className="h-11 w-full rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85"
        >
          {submitting ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Ingresando…
            </>
          ) : (
            <>
              Entrar al punto de venta
              <ArrowRight className="size-4" />
            </>
          )}
        </Button>
      </form>

      <p className="mt-8 border-t border-black/10 pt-5 text-xs leading-5 text-black/35">
        Si tu cédula no funciona, pide al administrador que revise tu registro de empleado en la
        sección Clientes.
      </p>
    </AuthShell>
  )
}

function productMatches(product: CatalogProduct, term: string) {
  return (
    normalizeSearch(product.name).includes(term) ||
    normalizeSearch(product.sku).includes(term) ||
    normalizeSearch(product.barcode ?? '').includes(term)
  )
}

function EmployeePos({
  session,
  onLogout,
}: {
  session: EmployeePortalInfo
  onLogout: () => Promise<void>
}) {
  const partner = session.partner
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [discountType, setDiscountType] = useState<DiscountType>('none')
  const [discountValue, setDiscountValue] = useState('0')
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [checkoutError, setCheckoutError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [mobileCartOpen, setMobileCartOpen] = useState(false)
  const [receipt, setReceipt] = useState<SaleDetail | null>(null)
  const [saleDate, setSaleDate] = useState(() => toBusinessDate())
  const maxSaleDate = toBusinessDate()

  const products = useQuery({
    queryKey: ['employee-products', partner.channelId],
    queryFn: () =>
      employeeFetch<Paginated<CatalogProduct>>('/api/catalog/products?status=active&pageSize=500'),
  })

  const rate = useQuery({
    queryKey: ['employee-rate', partner.channelId, saleDate],
    queryFn: () =>
      employeeFetch<{
        data: {
          requestedDate: string
          date: string
          usdRate: number
          eurRate: number | null
          source: 'bcv'
        }
      }>(`/api/sales/rates?date=${saleDate}`).then((response) => response.data),
    staleTime: 60_000,
    retry: false,
  })

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!window.matchMedia('(pointer: fine)').matches) return
    searchInputRef.current?.focus()
  }, [])

  useEffect(() => {
    const error = products.error ?? rate.error
    if (!(error instanceof ApiError) || (error.status !== 401 && error.status !== 403)) return

    toast.error('Tu acceso al portal expiró. Ingresa de nuevo con tu cédula.')
    void onLogout()
  }, [products.error, rate.error, onLogout])

  const productRows = products.data?.data ?? []
  const productById = useMemo(
    () => new Map(productRows.map((product) => [product.id, product])),
    [productRows],
  )

  const categories = useMemo<PosCategory[]>(() => {
    const map = new Map<string, PosCategory>()
    for (const product of productRows) {
      for (const category of product.categories) {
        const current = map.get(category.id)
        if (current) current.count += 1
        else map.set(category.id, { id: category.id, name: category.name, count: 1 })
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'))
  }, [productRows])

  const visibleProducts = useMemo(() => {
    const term = normalizeSearch(search)
    return productRows.filter((product) => {
      if (categoryId && !product.categories.some((category) => category.id === categoryId)) {
        return false
      }
      return term ? productMatches(product, term) : true
    })
  }, [productRows, categoryId, search])

  const lines = useMemo<PosLine[]>(() => {
    const result: PosLine[] = []
    for (const [productId, quantity] of Object.entries(quantities)) {
      const product = productById.get(productId)
      if (!product || quantity < 1) continue
      result.push({ product, quantity, price: product.price ?? 0, manual: false })
    }
    return result
  }, [quantities, productById])

  const currency: Currency = partner.currency
  const usdRate = rate.data?.usdRate ?? null
  const eurRate = rate.data?.eurRate ?? 1

  const preview = useMemo(() => {
    if (!rate.data) return null
    return calculatePreview({
      currency,
      usdRate: rate.data.usdRate,
      eurRate,
      lines: lines.map((line) => ({
        price: line.price,
        quantity: line.quantity,
        ivaEnabled: line.product.ivaEnabled,
      })),
      discountType,
      discountValue: Number(discountValue.replace(',', '.')) || 0,
    })
  }, [currency, rate.data, eurRate, lines, discountType, discountValue])

  const payableCurrencies = useMemo<Currency[]>(() => {
    const values: Currency[] = [currency]
    if (currency !== 'VES') values.push('VES')
    return values
  }, [currency])

  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0)
  const total = preview?.[currency]?.total ?? 0
  const totalVes = preview?.VES.total ?? 0
  const canCheckout = lines.length > 0 && Boolean(rate.data) && total > 0

  function focusSearch() {
    searchInputRef.current?.focus()
  }

  function addProduct(productId: string, quantity = 1) {
    setQuantities((current) => ({
      ...current,
      [productId]: (current[productId] ?? 0) + quantity,
    }))
  }

  function changeQuantity(productId: string, quantity: number) {
    if (quantity < 1) {
      removeLine(productId)
      return
    }
    setQuantities((current) => ({ ...current, [productId]: Math.min(quantity, 999) }))
  }

  function removeLine(productId: string) {
    setQuantities((current) => {
      const next = { ...current }
      delete next[productId]
      return next
    })
  }

  function resetSale() {
    setQuantities({})
    setDiscountType('none')
    setDiscountValue('0')
    setCheckoutError(null)
    setMobileCartOpen(false)
  }

  function scan(raw: string) {
    const term = normalizeSearch(raw)
    if (!term) return

    const exact = productRows.find(
      (product) =>
        normalizeSearch(product.barcode ?? '') === term || normalizeSearch(product.sku) === term,
    )
    const target = exact ?? (visibleProducts.length === 1 ? visibleProducts[0] : null)

    if (target) {
      addProduct(target.id)
      setSearch('')
      focusSearch()
      toast.success(`${target.name} agregado`, { id: 'employee-scan' })
      return
    }

    if (visibleProducts.length > 1) {
      toast.info(`Hay ${visibleProducts.length} productos que coinciden. Elige uno.`, {
        id: 'employee-scan',
      })
      return
    }

    toast.error(`No encontramos un producto con «${raw.trim()}».`, { id: 'employee-scan' })
  }

  function openCheckout() {
    if (lines.length === 0) {
      toast.error('Agrega al menos un producto.')
      return
    }
    if (!rate.data) {
      toast.error('No hay tasa BCV disponible todavía.')
      return
    }
    setCheckoutError(null)
    setMobileCartOpen(false)
    setCheckoutOpen(true)
  }

  async function submitPayment(payment: PosPaymentDraft) {
    setCheckoutError(null)
    setSubmitting(true)

    try {
      const response = await employeeFetch<{ data: SaleDetail }>('/api/sales', {
        method: 'POST',
        body: jsonBody({
          soldAt: saleDateToIso(saleDate),
          items: lines.map((line) => ({
            productId: line.product.id,
            quantity: line.quantity,
          })),
          discountType,
          discountValue: discountType === 'none' ? 0 : discountValue.replace(',', '.'),
          payment: {
            currency: payment.currency,
            method: payment.method,
            reference: payment.reference.trim() || undefined,
            notes: payment.notes.trim() || undefined,
          },
        }),
      })

      const created = response.data
      toast.success(
        `Venta registrada por ${formatAmount(
          created.amounts[created.currency]?.total ?? 0,
          created.currency,
        )}`,
      )
      setCheckoutOpen(false)
      setReceipt(created)
      resetSale()
      focusSearch()
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        toast.error('Tu acceso al portal expiró. Ingresa de nuevo con tu cédula.')
        setCheckoutOpen(false)
        void onLogout()
        return
      }
      setCheckoutError(errorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-svh bg-[#F7F7F5]">
      <header className="sticky top-0 z-30 border-b border-black/10 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center gap-3 px-4 py-3 md:px-6">
          <BrandMark />
          <div className="ml-auto min-w-0 text-right">
            <p className="truncate text-[12.5px] font-medium text-[#0A0A0A]">{partner.name}</p>
            <p className="truncate text-[10.5px] text-black/40">
              Portal de ventas · {session.employee.name}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => void onLogout()}
            className="h-9 shrink-0 rounded-xl border-black/10 px-2.5 text-xs"
          >
            <LogOut className="size-3.5" />
            <span className="hidden sm:inline">Salir</span>
          </Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1440px] px-4 pb-8 pt-4 md:px-6 md:pt-6">
        <div className="mb-4 flex flex-col gap-1 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-black/35">
              Portal de empleado
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-[-0.04em] text-[#0A0A0A]">
              Punto de venta
            </h1>
            <p className="mt-1 text-[12.5px] text-black/45">
              Tu canal de precios ya está cargado. Escanea o toca los productos para armar la venta.
            </p>
          </div>
          <div className="rounded-full border border-black/10 bg-white px-3 py-1.5 text-[11px] text-black/50">
            {partner.channelName} · {partner.currency}
          </div>
        </div>

        {rate.isError ? (
          <div className="mb-4 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] leading-5 text-amber-900">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            No hay tasa BCV disponible. Puedes armar la cuenta, pero no cobrar hasta que se registre
            la tasa del día.
          </div>
        ) : null}

        {products.isError ? (
          <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] text-red-700">
            No pudimos cargar los productos. Recarga la página para intentar de nuevo.
          </div>
        ) : null}

        <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_408px]">
          <section className="flex min-h-0 min-w-0 flex-col xl:h-[calc(100svh-14.5rem)] xl:min-h-[520px] xl:rounded-3xl xl:border xl:border-black/10 xl:bg-white xl:p-3.5">
            <PosCatalog
              products={visibleProducts}
              categories={categories}
              totalProducts={productRows.length}
              currency={currency}
              usdRate={usdRate}
              eurRate={rate.data?.eurRate ?? null}
              quantities={quantities}
              search={search}
              onSearchChange={setSearch}
              onScan={scan}
              searchInputRef={searchInputRef}
              categoryId={categoryId}
              onCategoryChange={setCategoryId}
              onPick={(product) => addProduct(product.id)}
              canSetManualPrice={false}
              loading={products.isLoading || rate.isLoading}
              error={products.isError}
              truncated={(products.data?.meta.total ?? 0) > productRows.length}
            />
          </section>

          <aside className="hidden xl:block xl:h-[calc(100svh-14.5rem)] xl:min-h-[520px]">
            <PosCart
              partner={partner}
              partnerOptions={[]}
              canSelectPartner={false}
              onPartnerChange={() => {}}
              saleDate={saleDate}
              maxSaleDate={maxSaleDate}
              onSaleDateChange={setSaleDate}
              lines={lines}
              manualPrices={{}}
              onQuantityChange={changeQuantity}
              onManualPriceChange={() => {}}
              onRemove={removeLine}
              discountType={discountType}
              onDiscountTypeChange={setDiscountType}
              discountValue={discountValue}
              onDiscountValueChange={setDiscountValue}
              preview={preview}
              currency={currency}
              usdRate={usdRate}
              eurRate={rate.data?.eurRate ?? null}
              rateDate={rate.data?.date ?? null}
              rateLoading={rate.isLoading}
              customerName={partner.name}
              customerType="employee"
              onCheckout={openCheckout}
              onNewSale={() => {
                resetSale()
                focusSearch()
              }}
              onFocusSearch={focusSearch}
              cobrarDisabled={!canCheckout}
              className="h-full"
            />
          </aside>
        </div>

        <div className="h-24 xl:hidden" />

        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-black/10 bg-white/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur xl:hidden">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            disabled={itemCount === 0}
            className={cn(
              'flex h-14 w-full items-center gap-3 rounded-2xl px-4 text-left transition-colors',
              itemCount > 0 ? 'bg-[#BCD86C] text-[#0A0A0A]' : 'bg-black/[0.05] text-black/35',
            )}
          >
            <span
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold',
                itemCount > 0 ? 'bg-[#0A0A0A] text-white' : 'bg-white text-black/40',
              )}
            >
              {itemCount}
            </span>
            <span className="flex-1 text-[14px] font-semibold">Ver venta</span>
            <span className="min-w-0 text-right">
              <span className="block text-[14px] font-semibold tabular-nums">
                {formatAmount(total, currency)}
              </span>
              {currency !== 'VES' && total > 0 ? (
                <span className="block text-[10px] tabular-nums text-black/45">
                  {formatAmount(totalVes, 'VES')}
                </span>
              ) : null}
            </span>
          </button>
        </div>

        <Dialog
          open={mobileCartOpen}
          onOpenChange={(open) => {
            setMobileCartOpen(open)
            if (!open) focusSearch()
          }}
        >
          <DialogContent className="h-[92svh] w-[calc(100vw-1rem)] max-w-md overflow-hidden rounded-2xl border-black/10 p-2">
            <DialogHeader className="sr-only">
              <DialogTitle>Cuenta de la venta</DialogTitle>
              <DialogDescription>Productos agregados a la venta actual.</DialogDescription>
            </DialogHeader>
            <PosCart
              partner={partner}
              partnerOptions={[]}
              canSelectPartner={false}
              onPartnerChange={() => {}}
              saleDate={saleDate}
              maxSaleDate={maxSaleDate}
              onSaleDateChange={setSaleDate}
              lines={lines}
              manualPrices={{}}
              onQuantityChange={changeQuantity}
              onManualPriceChange={() => {}}
              onRemove={removeLine}
              discountType={discountType}
              onDiscountTypeChange={setDiscountType}
              discountValue={discountValue}
              onDiscountValueChange={setDiscountValue}
              preview={preview}
              currency={currency}
              usdRate={usdRate}
              eurRate={rate.data?.eurRate ?? null}
              rateDate={rate.data?.date ?? null}
              rateLoading={rate.isLoading}
              customerName={partner.name}
              customerType="employee"
              onCheckout={openCheckout}
              onNewSale={() => {
                resetSale()
                focusSearch()
              }}
              onFocusSearch={() => {
                setMobileCartOpen(false)
                focusSearch()
              }}
              cobrarDisabled={!canCheckout}
              className="h-full rounded-2xl border-black/10"
            />
          </DialogContent>
        </Dialog>

        <PosCheckoutDialog
          open={checkoutOpen}
          onOpenChange={(open) => {
            setCheckoutOpen(open)
            if (!open) setCheckoutError(null)
          }}
          preview={preview}
          partnerCurrency={currency}
          payableCurrencies={payableCurrencies}
          itemCount={itemCount}
          submitting={submitting}
          error={checkoutError}
          onSubmit={submitPayment}
        />

        <EmployeeReceiptDialog receipt={receipt} onClose={() => setReceipt(null)} />
      </main>
    </div>
  )
}

function EmployeeReceiptDialog({
  receipt,
  onClose,
}: {
  receipt: SaleDetail | null
  onClose: () => void
}) {
  return (
    <Dialog open={Boolean(receipt)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl border-black/10 sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-2xl bg-[#BCD86C]">
            <ReceiptText className="size-4 text-[#0A0A0A]" />
          </div>
          <DialogTitle>Venta registrada</DialogTitle>
          <DialogDescription>
            {receipt ? `${receipt.partnerName} · ${formatDateTime(receipt.soldAt)}` : ''}
          </DialogDescription>
        </DialogHeader>

        {receipt ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-black/10">
              {receipt.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 border-b border-black/[0.06] px-3.5 py-2.5 last:border-b-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-medium text-[#0A0A0A]">{item.name}</p>
                    <p className="text-[10.5px] text-black/40">
                      {item.quantity} × {formatAmount(item.unitPrice, receipt.currency)}
                    </p>
                  </div>
                  <p className="shrink-0 text-[12.5px] font-medium tabular-nums text-[#0A0A0A]">
                    {formatAmount(item.total, receipt.currency)}
                  </p>
                </div>
              ))}
            </div>

            <div className="rounded-2xl bg-black/[0.03] px-4 py-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-black/45">Total</span>
                <span className="text-lg font-semibold tabular-nums text-[#0A0A0A]">
                  {formatAmount(receipt.amounts[receipt.currency]?.total ?? 0, receipt.currency)}
                </span>
              </div>
              {receipt.currency !== 'VES' ? (
                <div className="mt-1 flex items-center justify-between text-[11.5px] text-black/45">
                  <span>Total en bolívares</span>
                  <span className="tabular-nums">
                    {formatAmount(receipt.amounts.VES?.total ?? 0, 'VES')}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-[#BCD86C] text-[#0A0A0A] hover:bg-[#BCD86C]/85"
          >
            Nueva venta
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
