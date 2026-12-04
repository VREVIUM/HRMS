import type { ReactNode } from 'react'
import { useAuth } from '../auth/AuthContext'

interface AccessDeniedProps {
  message?: string
}

export function AccessDenied({
  message = 'You do not have permission to view this page.',
}: AccessDeniedProps) {
  return (
    <div className="max-w-2xl mx-auto bg-white rounded-lg shadow-sm border border-gray-200 p-6">
      <h1 className="text-lg font-semibold text-gray-900">Access denied</h1>
      <p className="text-sm text-gray-600 mt-2">{message}</p>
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
