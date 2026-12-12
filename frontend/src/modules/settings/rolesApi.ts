import { api } from '../../services/api'

export interface TenantRole {
  roleCode: string
  roleName: string
  type: 'BUILT_IN'
  status: 'ACTIVE' | 'INACTIVE'
  scope: 'ENTIRE_COMPANY'
  permissionCount: number
  memberCount: number
  createdAt: string | null
}

export interface TenantRolePermission {
  code: string
  description: string | null
}

export interface TenantRolePermissions {
  roleCode: string
  roleName: string
  permissionCount: number
  permissions: TenantRolePermission[]
}

export async function fetchTenantRoles(): Promise<TenantRole[]> {
  const response = await api.get<TenantRole[]>('/tenant/roles')
  return response.data
}

export async function fetchTenantRolePermissions(
  roleCode: string,
): Promise<TenantRolePermissions> {
  const response = await api.get<TenantRolePermissions>(
    `/tenant/roles/${encodeURIComponent(roleCode)}/permissions`,
  )
  return response.data
}
