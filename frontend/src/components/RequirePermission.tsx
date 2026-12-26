import type { ReactNode } from 'react'
import { ShieldAlert } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { EmptyState } from './ui/EmptyState'

interface AccessDeniedProps {
  message?: string
}

export function AccessDenied({
  message = 'You do not have permission to view this page.',
}: AccessDeniedProps) {
  return (
    <div className="mx-auto max-w-2xl">
      <EmptyState icon={ShieldAlert} title="Access denied" description={message} tone="neutral" />
    </div>
  )
}

export function RequirePermission({
  permission,
  children,
}: {
  permission: string
  children: ReactNode
}) {
  const { user } = useAuth()
  if (!user || !user.permissions.includes(permission)) {
    return <AccessDenied />
  }
  return <>{children}</>
}

export function RequireAnyPermission({
  permissions,
  children,
}: {
  permissions: string[]
  children: ReactNode
}) {
  const { user } = useAuth()
  if (!user || !permissions.some((permission) => user.permissions.includes(permission))) {
    return <AccessDenied />
  }
  return <>{children}</>
}

/** Router-level role guard, used for platform-only routes (SEC-007). */
export function RequireRole({ role, children }: { role: string; children: ReactNode }) {
  const { user } = useAuth()
  if (!user || !user.roles.includes(role)) {
    return <AccessDenied />
  }
  return <>{children}</>
}

/** Any signed-in user who is not a platform administrator. */
export function RequireTenantUser({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  if (!user || user.roles.includes('PLATFORM_ADMIN')) {
    return <AccessDenied />
  }
  return <>{children}</>
}

/** Security settings: tenant MFA managers and platform administrators. */
export function RequireSecurityAccess({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const allowed =
    !!user && (user.permissions.includes('MFA_MANAGE') || user.roles.includes('PLATFORM_ADMIN'))
  if (!allowed) {
    return <AccessDenied />
  }
  return <>{children}</>
}
