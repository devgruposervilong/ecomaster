import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import type {
  CatalogProduct,
  Category,
  ClientType,
  ClientTypeId,
  Currency,
  DashboardSummary,
  ExchangeRate,
  InvitePreview,
  InviteRow,
  Paginated,
  Partner,
  PriceHistoryEntry,
  Channel,
  ChannelPrice,
  ChannelPriceSheet,
  Product,
  ProductComponent,
  InventoryMovement,
  InventoryMovementType,
  InventoryStockRow,
  ModuleKey,
  ProductStatus,
  ProductType,
  Role,
  Sale,
  SaleDetail,
  SaleReportHeader,
  SaleReportItem,
  SaleSellerOption,
  SalesEvent,
  SalesReportSummary,
  CombinedSaleReport,
  ProductSalesMovement,
  StockStatus,
  UserRow,
  Warehouse,
  WarehouseOption,
} from '@ecomaster/shared'
import { apiFetch } from './api'

export type Me = {
  user: {
    id: string
    name: string
    email: string
    role: Role
    partnerId: string | null
    modules: ModuleKey[]
    image: string | null
  }
  partner: {
    id: string
    name: string
    clientTypeId: ClientTypeId
    clientTypeName: string
    currency: Currency
    channelId: string
    status: 'active' | 'inactive'
  } | null
}

export type PartnerOption = {
  id: string
  name: string
  clientTypeId: ClientTypeId
  clientTypeName: string
  currency: Currency
  channelId: string
  channelName: string
  defaultWarehouseId: string
  defaultWarehouseName: string
  contactPhone: string | null
}

export type UsersQuery = {
  search?: string
  partnerId?: string
  role?: Role
  status?: 'active' | 'suspended'
  page?: number
  pageSize?: number
}

export type InvitesQuery = {
  search?: string
  partnerId?: string
  status?: 'pending' | 'used' | 'expired' | 'revoked'
  page?: number
  pageSize?: number
}

export type PartnersQuery = {
  search?: string
  status?: 'active' | 'inactive'
  clientTypeId?: ClientTypeId
  page?: number
  pageSize?: number
}

export type EventsQuery = {
  search?: string
  status?: 'active' | 'closed'
  page?: number
  pageSize?: number
}

export type ProductsQuery = {
  search?: string
  channelId?: string
  categoryId?: string
  status?: ProductStatus
  type?: ProductType
  page?: number
  pageSize?: number
}

export type CategoriesQuery = {
  search?: string
  status?: 'active' | 'inactive'
  page?: number
  pageSize?: number
}

export type ChannelsQuery = {
  search?: string
  status?: 'active' | 'inactive'
  currency?: Currency
  page?: number
  pageSize?: number
}

export type ChannelPricesQuery = {
  search?: string
  status?: 'active' | 'inactive'
}

export type ChannelPriceSheetQuery = {
  search?: string
  status?: 'active' | 'inactive'
  page?: number
  pageSize?: number
}

export type SalesQuery = {
  search?: string
  partnerId?: string
  eventId?: string
  sellerId?: string
  status?: 'confirmed' | 'cancelled'
  paymentStatus?: 'unpaid' | 'partial' | 'paid'
  from?: string
  to?: string
  page?: number
  pageSize?: number
}

export type InventoryStockQuery = {
  warehouseId?: string
  search?: string
  status?: StockStatus
  page?: number
  pageSize?: number
}

export type InventoryMovementsQuery = {
  warehouseId?: string
  productId?: string
  type?: InventoryMovementType
  search?: string
  from?: string
  to?: string
  page?: number
  pageSize?: number
}

export type InventoryWarehousesQuery = {
  search?: string
  status?: 'active' | 'inactive'
  page?: number
  pageSize?: number
}

export type SalesReportQuery = {
  search?: string
  partnerId?: string
  eventId?: string
  sellerId?: string
  productId?: string
  status?: 'confirmed' | 'cancelled'
  from?: string
  to?: string
  page?: number
  pageSize?: number
}

export type SalesReportResponse<T> = Paginated<T> & {
  summary: SalesReportSummary
  showEur?: boolean
}

function withQuery(path: string, params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value))
  }
  const query = search.toString()
  return query ? `${path}?${query}` : path
}

export const meQuery = queryOptions({
  queryKey: ['me'],
  queryFn: () => apiFetch<{ data: Me }>('/api/me').then((response) => response.data),
  staleTime: 0,
  retry: false,
})

export const setupStatusQuery = queryOptions({
  queryKey: ['setup-status'],
  queryFn: () =>
    apiFetch<{ needsSetup: boolean }>('/api/setup/status').then((response) => response.needsSetup),
  staleTime: 10_000,
  retry: false,
})

export const dashboardQuery = queryOptions({
  queryKey: ['dashboard'],
  queryFn: () =>
    apiFetch<{ data: DashboardSummary }>('/api/dashboard/summary').then(
      (response) => response.data,
    ),
})

export function partnersQuery(params: PartnersQuery = {}) {
  return queryOptions({
    queryKey: ['partners', params],
    queryFn: () =>
      apiFetch<Paginated<Partner>>(
        withQuery('/api/admin/partners', {
          search: params.search,
          status: params.status,
          clientTypeId: params.clientTypeId,
          page: params.page,
          pageSize: params.pageSize,
        }),
      ),
    placeholderData: keepPreviousData,
  })
}

export function partnerQuery(partnerId: string) {
  return queryOptions({
    queryKey: ['partner', partnerId],
    queryFn: () =>
      apiFetch<{ data: Partner }>(`/api/admin/partners/${partnerId}`).then(
        (response) => response.data,
      ),
    staleTime: 30_000,
    enabled: Boolean(partnerId),
  })
}

export const partnerOptionsQuery = queryOptions({
  queryKey: ['partner-options'],
  queryFn: () =>
    apiFetch<{ data: PartnerOption[] }>('/api/admin/partners/options').then(
      (response) => response.data,
    ),
  staleTime: 60_000,
})

export const clientTypesQuery = queryOptions({
  queryKey: ['client-types'],
  queryFn: () =>
    apiFetch<{ data: ClientType[] }>('/api/admin/partners/types').then((response) => response.data),
  staleTime: 5 * 60_000,
})

export function productsQuery(params: ProductsQuery = {}) {
  return queryOptions({
    queryKey: ['products', params],
    queryFn: () =>
      apiFetch<Paginated<CatalogProduct>>(
        withQuery('/api/catalog/products', {
          search: params.search,
          channelId: params.channelId,
          categoryId: params.categoryId,
          status: params.status,
          type: params.type,
          page: params.page,
          pageSize: params.pageSize,
        }),
      ),
    placeholderData: keepPreviousData,
  })
}

export function categoriesQuery(params: CategoriesQuery = {}) {
  return queryOptions({
    queryKey: ['categories', params],
    queryFn: () =>
      apiFetch<Paginated<Category>>(
        withQuery('/api/catalog/categories', {
          search: params.search,
          status: params.status,
          page: params.page,
          pageSize: params.pageSize,
        }),
      ),
    placeholderData: keepPreviousData,
  })
}

export const categoryOptionsQuery = queryOptions({
  queryKey: ['category-options'],
  queryFn: () =>
    apiFetch<{ data: Array<Pick<Category, 'id' | 'name' | 'status'>> }>(
      '/api/catalog/categories/options',
    ).then((response) => response.data),
  staleTime: 60_000,
})

export function channelsQuery(params: ChannelsQuery = {}) {
  return queryOptions({
    queryKey: ['channels', params],
    queryFn: () =>
      apiFetch<Paginated<Channel>>(
        withQuery('/api/catalog/channels', {
          search: params.search,
          status: params.status,
          currency: params.currency,
          page: params.page,
          pageSize: params.pageSize,
        }),
      ),
    placeholderData: keepPreviousData,
  })
}

export function channelOptionsQuery(currency?: Currency, status?: 'active' | 'inactive') {
  return queryOptions({
    queryKey: ['channel-options', currency ?? null, status ?? null],
    queryFn: () =>
      apiFetch<{ data: Array<Pick<Channel, 'id' | 'name' | 'currency' | 'status'>> }>(
        withQuery('/api/catalog/channels/options', { currency, status }),
      ).then((response) => response.data),
    staleTime: 30_000,
  })
}

export function channelPricesQuery(channelId: string, params: ChannelPricesQuery = {}) {
  return queryOptions({
    queryKey: ['channel-prices', channelId, params],
    queryFn: () =>
      apiFetch<{ data: ChannelPrice[] }>(
        withQuery(`/api/catalog/channels/${channelId}/prices`, {
          search: params.search,
          status: params.status,
        }),
      ).then((response) => response.data),
    staleTime: 10_000,
  })
}

export function channelQuery(channelId: string) {
  return queryOptions({
    queryKey: ['channel', channelId],
    queryFn: () =>
      apiFetch<{ data: Channel }>(`/api/catalog/channels/${channelId}`).then(
        (response) => response.data,
      ),
    staleTime: 30_000,
    enabled: Boolean(channelId),
  })
}

export function channelPriceSheetQuery(
  channelId: string,
  params: ChannelPriceSheetQuery = {},
) {
  return queryOptions({
    queryKey: ['channel-price-sheet', channelId, params],
    queryFn: () =>
      apiFetch<ChannelPriceSheet>(
        withQuery(`/api/catalog/channels/${channelId}/price-sheet`, {
          search: params.search,
          status: params.status,
          page: params.page,
          pageSize: params.pageSize,
        }),
      ),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    enabled: Boolean(channelId),
  })
}

/** Trae toda la lista de precios del canal para exportar o generar la plantilla. */
export function fetchChannelPriceSheetAll(
  channelId: string,
  params: Pick<ChannelPriceSheetQuery, 'search' | 'status'> = {},
) {
  return apiFetch<ChannelPriceSheet>(
    withQuery(`/api/catalog/channels/${channelId}/price-sheet`, {
      search: params.search,
      status: params.status,
      page: 1,
      pageSize: 5000,
    }),
  )
}

/** Trae todos los productos creados en el catálogo para la hoja Catálogo del Excel. */
export async function fetchCatalogProductsAll() {
  const response = await apiFetch<{ data: Product[] }>('/api/catalog/products/all')
  return response.data
}

export type ProductDetail = CatalogProduct & {
  components: ProductComponent[]
}

export function productQuery(productId: string) {
  return queryOptions({
    queryKey: ['product', productId],
    queryFn: () =>
      apiFetch<{ data: ProductDetail }>(`/api/catalog/products/${productId}`).then(
        (response) => response.data,
      ),
    enabled: Boolean(productId),
  })
}

export function productHistoryQuery(productId: string, channelId: string) {
  return queryOptions({
    queryKey: ['product-history', productId, channelId],
    queryFn: () =>
      apiFetch<{ data: PriceHistoryEntry[] }>(
        withQuery(`/api/catalog/products/${productId}/history`, { channelId }),
      ).then((response) => response.data),
  })
}

export function productComponentsQuery(productId: string) {
  return queryOptions({
    queryKey: ['product-components', productId],
    queryFn: () =>
      apiFetch<{ data: ProductComponent[] }>(`/api/catalog/products/${productId}/components`).then(
        (response) => response.data,
      ),
  })
}

export function usersQuery(params: UsersQuery = {}) {
  return queryOptions({
    queryKey: ['users', params],
    queryFn: () =>
      apiFetch<Paginated<UserRow>>(
        withQuery('/api/admin/users', {
          search: params.search,
          partnerId: params.partnerId,
          role: params.role,
          status: params.status,
          page: params.page,
          pageSize: params.pageSize,
        }),
      ),
    placeholderData: keepPreviousData,
  })
}

export function invitesQuery(params: InvitesQuery = {}) {
  return queryOptions({
    queryKey: ['invites', params],
    queryFn: () =>
      apiFetch<Paginated<InviteRow>>(
        withQuery('/api/admin/invites', {
          search: params.search,
          partnerId: params.partnerId,
          status: params.status,
          page: params.page,
          pageSize: params.pageSize,
        }),
      ),
    placeholderData: keepPreviousData,
  })
}

export function salesQuery(params: SalesQuery = {}) {
  return queryOptions({
    queryKey: ['sales', params],
    queryFn: () =>
      apiFetch<Paginated<Sale>>(
        withQuery('/api/sales', {
          search: params.search,
          partnerId: params.partnerId,
          eventId: params.eventId,
          sellerId: params.sellerId,
          status: params.status,
          paymentStatus: params.paymentStatus,
          from: params.from,
          to: params.to,
          page: params.page,
          pageSize: params.pageSize,
        }),
      ),
    placeholderData: keepPreviousData,
  })
}

export function eventsQuery(params: EventsQuery = {}) {
  return queryOptions({
    queryKey: ['events', params],
    queryFn: () =>
      apiFetch<Paginated<SalesEvent>>(
        withQuery('/api/events', {
          search: params.search,
          status: params.status,
          page: params.page,
          pageSize: params.pageSize,
        }),
      ),
    placeholderData: keepPreviousData,
  })
}

export type SalesPartnerOption = {
  id: string
  name: string
  clientTypeId: ClientTypeId
  clientTypeName: string
  currency: Currency
  channelId: string
  channelName: string
  defaultWarehouseId: string
  defaultWarehouseName: string
  contactPhone: string | null
}

export const salesPartnerOptionsQuery = queryOptions({
  queryKey: ['sales-partner-options'],
  queryFn: () =>
    apiFetch<{ data: SalesPartnerOption[] }>('/api/sales/partners').then(
      (response) => response.data,
    ),
  staleTime: 60_000,
})

export type SalesRate = {
  requestedDate: string
  date: string
  usdRate: number
  eurRate: number | null
  source: 'bcv'
}

export function salesRateQuery(date?: string) {
  return queryOptions({
    queryKey: ['sales-rate', date ?? 'latest'],
    queryFn: () =>
      apiFetch<{ data: SalesRate }>(withQuery('/api/sales/rates', { date })).then(
        (response) => response.data,
      ),
    staleTime: 60_000,
  })
}

export type ExchangeRatesQuery = {
  from?: string
  to?: string
  page?: number
  pageSize?: number
}

export function exchangeRatesQuery(params: ExchangeRatesQuery = {}) {
  return queryOptions({
    queryKey: ['exchange-rates', params],
    queryFn: () =>
      apiFetch<Paginated<ExchangeRate>>(
        withQuery('/api/exchange-rates', {
          from: params.from,
          to: params.to,
          page: params.page,
          pageSize: params.pageSize,
        }),
      ),
    placeholderData: keepPreviousData,
  })
}

export function saleQuery(id: string) {
  return queryOptions({
    queryKey: ['sale', id],
    queryFn: () =>
      apiFetch<{ data: SaleDetail }>(`/api/sales/${id}`).then((response) => response.data),
  })
}

export function invitePreviewQuery(token: string) {
  return queryOptions({
    queryKey: ['invite-preview', token],
    queryFn: () =>
      apiFetch<{ data: InvitePreview }>(`/api/invites/${token}`).then((response) => response.data),
    staleTime: 10_000,
    retry: false,
  })
}

export const salesSellerOptionsQuery = queryOptions({
  queryKey: ['sales-seller-options'],
  queryFn: () =>
    apiFetch<{ data: SaleSellerOption[] }>('/api/sales/sellers').then((response) => response.data),
  staleTime: 60_000,
})

export const salesWarehouseOptionsQuery = queryOptions({
  queryKey: ['sales-warehouse-options'],
  queryFn: () =>
    apiFetch<{ data: WarehouseOption[] }>('/api/sales/warehouses').then(
      (response) => response.data,
    ),
  staleTime: 60_000,
})

function reportQuery(path: string, params: SalesReportQuery) {
  return withQuery(path, {
    search: params.search,
    partnerId: params.partnerId,
    eventId: params.eventId,
    sellerId: params.sellerId,
    productId: params.productId,
    status: params.status,
    from: params.from,
    to: params.to,
    page: params.page,
    pageSize: params.pageSize,
  })
}

export function salesItemsReportQuery(params: SalesReportQuery = {}) {
  return queryOptions({
    queryKey: ['sales-report', 'items', params],
    queryFn: () =>
      apiFetch<SalesReportResponse<SaleReportItem>>(
        reportQuery('/api/sales/reports/items', params),
      ),
    placeholderData: keepPreviousData,
  })
}

export function salesHeadersReportQuery(params: SalesReportQuery = {}) {
  return queryOptions({
    queryKey: ['sales-report', 'sales', params],
    queryFn: () =>
      apiFetch<SalesReportResponse<SaleReportHeader>>(
        reportQuery('/api/sales/reports/sales', params),
      ),
    placeholderData: keepPreviousData,
  })
}

export function combinedSalesReportQuery(params: SalesReportQuery = {}) {
  return queryOptions({
    queryKey: ['sales-report', 'combined', params],
    queryFn: () =>
      apiFetch<SalesReportResponse<CombinedSaleReport>>(
        reportQuery('/api/sales/reports/combined', params),
      ),
    placeholderData: keepPreviousData,
  })
}

export function productSalesReportQuery(params: SalesReportQuery = {}) {
  return queryOptions({
    queryKey: ['sales-report', 'products', params],
    queryFn: () =>
      apiFetch<SalesReportResponse<ProductSalesMovement>>(
        reportQuery('/api/sales/reports/products', params),
      ),
    placeholderData: keepPreviousData,
  })
}

export const inventoryWarehouseOptionsQuery = queryOptions({
  queryKey: ['inventory-warehouse-options'],
  queryFn: () =>
    apiFetch<{ data: WarehouseOption[] }>('/api/inventory/warehouses/options').then(
      (response) => response.data,
    ),
  staleTime: 60_000,
})

export const inventoryProductOptionsQuery = queryOptions({
  queryKey: ['inventory-product-options'],
  queryFn: () =>
    apiFetch<{
      data: Array<{ id: string; sku: string; name: string; barcode: string | null }>
    }>('/api/inventory/products/options').then((response) => response.data),
  staleTime: 60_000,
})

export function inventoryWarehousesQuery(params: InventoryWarehousesQuery = {}) {
  return queryOptions({
    queryKey: ['inventory-warehouses', params],
    queryFn: () =>
      apiFetch<Paginated<Warehouse>>(
        withQuery('/api/inventory/warehouses', {
          search: params.search,
          status: params.status,
          page: params.page,
          pageSize: params.pageSize,
        }),
      ),
    placeholderData: keepPreviousData,
  })
}

export function inventoryStockQuery(params: InventoryStockQuery = {}) {
  return queryOptions({
    queryKey: ['inventory-stock', params],
    queryFn: () =>
      apiFetch<
        Paginated<InventoryStockRow> & { warehouse: { id: string; name: string } }
      >(
        withQuery('/api/inventory/stock', {
          warehouseId: params.warehouseId,
          search: params.search,
          status: params.status,
          page: params.page,
          pageSize: params.pageSize,
        }),
      ),
    placeholderData: keepPreviousData,
  })
}

export function inventoryMovementsQuery(params: InventoryMovementsQuery = {}) {
  return queryOptions({
    queryKey: ['inventory-movements', params],
    queryFn: () =>
      apiFetch<Paginated<InventoryMovement>>(
        withQuery('/api/inventory/movements', {
          warehouseId: params.warehouseId,
          productId: params.productId,
          type: params.type,
          search: params.search,
          from: params.from,
          to: params.to,
          page: params.page,
          pageSize: params.pageSize,
        }),
      ),
    placeholderData: keepPreviousData,
  })
}

// Reexportado para evitar imports profundos en componentes.
export type { Product }
