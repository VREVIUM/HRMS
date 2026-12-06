import type { ReactNode } from 'react'
import { useAuth } from '../auth/AuthContext'

interface AccessDeniedProps {
  message?: string
}

export function AccessDenied({
  message = 'You do not have permission to view this page.',
}: AccessDeniedProps) {
  return (
    <div className="max-w-2xl mx-auto bg-white rounded-xl border border-border-default shadow-sm p-6">
      <h1 className="text-lg font-semibold text-text-primary">Access denied</h1>
      <p className="text-sm text-text-secondary mt-2">{message}</p>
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
