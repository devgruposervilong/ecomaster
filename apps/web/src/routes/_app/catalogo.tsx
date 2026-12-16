import { Outlet, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_app/catalogo')({
  component: CatalogLayout,
})

function CatalogLayout() {
  return <Outlet />
}
