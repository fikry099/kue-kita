import { createContext, useContext } from 'react'
import type { TenantContextValue } from '@/features/tenant/types'

export const TenantContext = createContext<TenantContextValue | null>(null)

export function useTenant() {
  const context = useContext(TenantContext)
  if (!context) throw new Error('Tenant context is unavailable.')
  return context
}
