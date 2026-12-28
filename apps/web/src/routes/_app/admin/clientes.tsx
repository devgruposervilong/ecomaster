import { Navigate, Outlet, createFileRoute } from '@tanstack/react-router'
import { useMe } from '@/lib/auth-context'

export const Route = createFileRoute('/_app/admin/clientes')({
  component: ClientsLayout,
})

function ClientsLayout() {
  const me = useMe()
  if (me.user.role !== 'admin') return <Navigate to="/" replace />
  return <Outlet />
}
