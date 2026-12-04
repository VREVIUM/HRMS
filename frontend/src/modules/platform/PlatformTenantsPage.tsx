import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { useAuth } from '../../auth/AuthContext'
import type { PageResponse, PlatformTenantSummary } from '../../types/auth'

const PAGE_SIZE = 10

function statusLabel(status: number): string {
  if (status === 1) {
    return 'Active'
  }
  if (status === 2) {
    return 'Suspended'
  }
  return 'Inactive'
}

function statusClasses(status: number): string {
  if (status === 1) {
    return 'bg-green-50 text-green-700'
  }
  if (status === 2) {
    return 'bg-red-50 text-red-700'
  }
  return 'bg-gray-100 text-gray-700'
}

export function PlatformTenantsPage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(0)
  const [actionError, setActionError] = useState<string | null>(null)

  const isPlatformAdmin = user?.roles.includes('PLATFORM_ADMIN') ?? false

  const tenantsQuery = useQuery({
    queryKey: ['platform-tenants', page],
    queryFn: async () => {
      const response = await api.get<PageResponse<PlatformTenantSummary>>('/platform/tenants', {
        params: { page, size: PAGE_SIZE },
      })
      return response.data
    },
    enabled: isPlatformAdmin,
    retry: false,
  })

  const statusMutation = useMutation({
    mutationFn: async ({ tenantId, status }: { tenantId: string; status: 'ACTIVE' | 'SUSPENDED' }) => {
      await api.patch(`/platform/tenants/${tenantId}/status`, { status })
    },
    onSuccess: async () => {
      setActionError(null)
      await queryClient.invalidateQueries({ queryKey: ['platform-tenants'] })
    },
    onError: () => {
      setActionError('Unable to update the tenant status. Please try again.')
    },
  })

  if (!isPlatformAdmin) {
    return (
      <div className="max-w-2xl mx-auto bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h1 className="text-lg font-semibold text-gray-900">Access denied</h1>
        <p className="text-sm text-gray-600 mt-2">
          This area requires the PLATFORM_ADMIN role.
        </p>
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Tenants</h1>
        <p className="text-gray-600 mt-1">Platform-wide tenant registry.</p>
      </div>

      {actionError && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-md">
          <p className="text-red-800 text-sm">{actionError}</p>
        </div>
      )}

      {tenantsQuery.isLoading && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 text-gray-600">
          Loading tenants...
        </div>
      )}

      {tenantsQuery.isError && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <p className="text-red-700 text-sm">Unable to load tenants.</p>
          <button
            onClick={() => tenantsQuery.refetch()}
            className="mt-3 px-3 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
          >
            Retry
          </button>
        </div>
      )}

      {tenantsQuery.data && (
        <>
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">Tenant</th>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">Business email</th>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">Status</th>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">Created</th>
                  <th className="px-4 py-3 text-right font-medium text-gray-600">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {tenantsQuery.data.content.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-gray-500">
                      No tenants found.
                    </td>
                  </tr>
                ) : (
                  tenantsQuery.data.content.map((tenant) => (
                    <tr key={tenant.tenantId}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-gray-900">{tenant.displayName}</div>
                        <div className="text-gray-500 font-mono text-xs">{tenant.slug}</div>
                      </td>
                      <td className="px-4 py-3 text-gray-700">{tenant.businessEmail}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-1 rounded-full text-xs font-medium ${statusClasses(
                            tenant.status
                          )}`}
                        >
                          {statusLabel(tenant.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-700">
                        {new Date(tenant.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {tenant.status === 1 ? (
                          <button
                            onClick={() =>
                              statusMutation.mutate({
                                tenantId: tenant.tenantId,
                                status: 'SUSPENDED',
                              })
                            }
                            disabled={statusMutation.isPending}
                            className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 rounded-md hover:bg-red-100 disabled:opacity-50"
                          >
                            Suspend
                          </button>
                        ) : (
                          <button
                            onClick={() =>
                              statusMutation.mutate({
                                tenantId: tenant.tenantId,
                                status: 'ACTIVE',
                              })
                            }
                            disabled={statusMutation.isPending}
                            className="px-3 py-1.5 text-xs font-medium text-green-700 bg-green-50 rounded-md hover:bg-green-100 disabled:opacity-50"
                          >
                            Activate
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-sm text-gray-600">
            <span>
              Page {tenantsQuery.data.page + 1} of {Math.max(tenantsQuery.data.totalPages, 1)} ·{' '}
              {tenantsQuery.data.totalElements} tenants
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => setPage((current) => Math.max(current - 1, 0))}
                disabled={page === 0}
                className="px-3 py-1.5 rounded-md border border-gray-300 disabled:opacity-50"
              >
                Previous
              </button>
              <button
                onClick={() => setPage((current) => current + 1)}
                disabled={page + 1 >= tenantsQuery.data.totalPages}
                className="px-3 py-1.5 rounded-md border border-gray-300 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
