import { createMiddleware } from 'hono/factory'
import { HTTPException } from 'hono/http-exception'
import { isGlobalRole, isPartnerRole } from '@ecomaster/shared'
import type { AppEnv, AuthSession } from '../env'
import { createAuth } from './auth'
import { resolveEmployeeSession } from './employee-access'

export const sessionMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const authorization = c.req.header('authorization') ?? ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : ''

  // El portal de empleados manda su propio token aunque el navegador conserve
  // una sesión del Portal Comercial (por ejemplo, al probar el QR en el mismo equipo).
  let session: AuthSession | null = token ? await resolveEmployeeSession(c.env.DB, token) : null
  const employeeAccess = Boolean(session)

  if (!session) {
    const auth = createAuth(c.env)
    session = await auth.api.getSession({
      headers: c.req.raw.headers,
    })
  }

  c.set('session', session)
  c.set('employeeAccess', employeeAccess)
  await next()
})

export const requireSession = createMiddleware<AppEnv>(async (c, next) => {
  const session = c.get('session')

  if (!session) {
    throw new HTTPException(401, {
      message: 'Debes iniciar sesión para continuar.',
    })
  }

  await next()
})

export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const session = c.get('session')

  if (!session) {
    throw new HTTPException(401, {
      message: 'Debes iniciar sesión para continuar.',
    })
  }

  if (session.user.role !== 'admin') {
    throw new HTTPException(403, {
      message: 'No tienes permisos para realizar esta acción.',
    })
  }

  await next()
})

export const requirePartner = createMiddleware<AppEnv>(async (c, next) => {
  const session = c.get('session')

  if (!session) {
    throw new HTTPException(401, {
      message: 'Debes iniciar sesión para continuar.',
    })
  }

  if (isGlobalRole(session.user.role)) {
    await next()
    return
  }

  if (!isPartnerRole(session.user.role) || !session.user.partnerId) {
    throw new HTTPException(403, {
      message: 'Tu usuario no está asociado a un cliente.',
    })
  }

  await next()
})
