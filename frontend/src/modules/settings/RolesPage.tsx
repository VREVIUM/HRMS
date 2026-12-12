import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ShieldCheck } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { DataTable, type Column } from '../../components/ui/DataTable'
import { ErrorState } from '../../components/ui/ErrorState'
import { Modal } from '../../components/ui/Modal'
import { PageHeader } from '../../components/ui/PageHeader'
import { SkeletonText } from '../../components/ui/Skeleton'
import {
  fetchTenantRolePermissions,
  fetchTenantRoles,
  type TenantRole,
} from './rolesApi'

function formatCreatedDate(value: string | null): string {
  if (!value) {
    return '—'
  }
  const datePart = value.slice(0, 10)
  const [year, month, day] = datePart.split('-')
  if (!year || !month || !day) {
    return value
  }
  return `${day}-${month}-${year}`
}

function RolePermissionsModal({
  role,
  onClose,
}: {
  role: TenantRole | null
  onClose: () => void
}) {
  const roleCode = role?.roleCode ?? ''
  const permissionsQuery = useQuery({
    queryKey: ['tenant-role-permissions', roleCode],
    queryFn: () => fetchTenantRolePermissions(roleCode),
    enabled: Boolean(role),
    retry: false,
  })

  return (
    <Modal
      open={Boolean(role)}
      title={role ? `${role.roleName} permissions` : 'Role permissions'}
      description={
        role
          ? `${role.permissionCount} permissions granted to the ${role.roleCode} role.`
          : undefined
      }
      onClose={onClose}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {permissionsQuery.isLoading && <SkeletonText lines={6} />}

      {permissionsQuery.isError && (
        <ErrorState
          error={permissionsQuery.error}
          onRetry={() => permissionsQuery.refetch()}
          fallback="Unable to load role permissions."
        />
      )}

      {permissionsQuery.data && permissionsQuery.data.permissions.length === 0 && (
        <p className="text-sm text-text-secondary">This role has no permissions.</p>
      )}

      {permissionsQuery.data && permissionsQuery.data.permissions.length > 0 && (
        <ul className="divide-y divide-border-subtle overflow-hidden rounded-lg border border-border-default">
          {permissionsQuery.data.permissions.map((permission) => (
            <li key={permission.code} className="px-3 py-2">
              <p className="font-mono text-xs font-semibold text-text-primary">
                {permission.code}
              </p>
              {permission.description && (
                <p className="mt-0.5 text-sm text-text-secondary">{permission.description}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}

export function RolesPage() {
  const [selectedRole, setSelectedRole] = useState<TenantRole | null>(null)
  const rolesQuery = useQuery({
    queryKey: ['tenant-roles'],
    queryFn: fetchTenantRoles,
    retry: false,
  })

  const columns: Column<TenantRole>[] = [
    {
      key: 'roleName',
      header: 'Role Name',
      render: (role) => (
        <div>
          <p className="font-medium text-text-primary">{role.roleName}</p>
          <p className="font-mono text-xs text-text-muted">{role.roleCode}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (role) => <Badge tone="neutral">{role.type === 'BUILT_IN' ? 'Built-in' : role.type}</Badge>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (role) => (
        <Badge tone={role.status === 'ACTIVE' ? 'success' : 'neutral'}>
          {role.status === 'ACTIVE' ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      key: 'scope',
      header: 'Scope',
      render: (role) =>
        role.scope === 'ENTIRE_COMPANY' ? 'Entire company' : role.scope,
    },
    {
      key: 'permissionCount',
      header: 'Permissions',
      align: 'right',
      render: (role) => <span className="tabular-nums">{role.permissionCount}</span>,
    },
    {
      key: 'memberCount',
      header: 'Members',
      align: 'right',
      render: (role) => <span className="tabular-nums">{role.memberCount}</span>,
    },
    {
      key: 'createdAt',
      header: 'Date Created',
      render: (role) => formatCreatedDate(role.createdAt),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (role) => (
        <Button variant="secondary" size="sm" onClick={() => setSelectedRole(role)}>
          View permissions
        </Button>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <PageHeader
        title="Roles & Permissions"
        description="Built-in roles that control access to your organization's HR modules. Built-in roles cannot be edited or deleted."
      />

      <DataTable
        data={rolesQuery.data}
        columns={columns}
        rowKey={(role) => role.roleCode}
        loading={rolesQuery.isLoading}
        error={rolesQuery.error}
        onRetry={() => rolesQuery.refetch()}
        caption="Built-in tenant roles"
        empty={{
          icon: ShieldCheck,
          title: 'No roles available',
          description: 'The built-in tenant roles could not be found for this organization.',
        }}
      />

      <RolePermissionsModal role={selectedRole} onClose={() => setSelectedRole(null)} />
    </div>
  )
}
