import type { EmployeePortalPartner, EmployeePortalSession } from '@ecomaster/shared'
import { apiFetch, jsonBody } from './api'

const TOKEN_KEY = 'ecomaster:employee-token'

export type EmployeePortalInfo = {
  employee: { id: string; name: string }
  partner: EmployeePortalPartner
}

export function getEmployeeToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY) ?? ''
  } catch {
    return ''
  }
}

export function storeEmployeeToken(token: string) {
  try {
    window.localStorage.setItem(TOKEN_KEY, token)
  } catch {
    /* Sin persistencia: la sesión vive mientras la pestaña siga abierta. */
  }
}

export function clearEmployeeToken() {
  try {
    window.localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* El navegador puede bloquear localStorage en modo privado. */
  }
}

/** Petición con el token Bearer del portal de empleados. */
export function employeeFetch<T>(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  const token = getEmployeeToken()
  if (token) headers.set('authorization', `Bearer ${token}`)

  return apiFetch<T>(path, { ...init, headers })
}

export async function loginEmployee(documentId: string) {
  const response = await apiFetch<{ data: EmployeePortalSession }>('/api/employee-portal/login', {
    method: 'POST',
    body: jsonBody({ documentId }),
  })

  storeEmployeeToken(response.data.token)
  return response.data
}

export async function fetchEmployeeInfo() {
  const response = await employeeFetch<{ data: EmployeePortalInfo }>('/api/employee-portal/me')
  return response.data
}

export async function logoutEmployee() {
  try {
    await employeeFetch('/api/employee-portal/logout', { method: 'POST' })
  } finally {
    clearEmployeeToken()
  }
}
