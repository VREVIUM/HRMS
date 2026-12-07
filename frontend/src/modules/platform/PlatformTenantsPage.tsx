import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../services/api'
import { useAuth } from '../../auth/AuthContext'
import { Badge, type BadgeTone } from '../../components/ui/Badge'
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

function statusTone(status: number): BadgeTone {
  if (status === 1) {
    return 'success'
  }
  if (status === 2) {
    return 'error'
  }
  return 'neutral'
}

export function PlatformTenantsPage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(0)
  const [actionError, setActionError] = useState<string | null>(null)
  // DASH-009 drill-down: the dashboard links a tenant row here with
  // ?tenant=<slug>. The registry loads one wide page and shows that row.
  const [searchParams, setSearchParams] = useSearchParams()
  const tenantFilter = searchParams.get('tenant')

  const isPlatformAdmin = user?.roles.includes('PLATFORM_ADMIN') ?? false

  const tenantsQuery = useQuery({
    queryKey: ['platform-tenants', tenantFilter, page],
    queryFn: async () => {
      const response = await api.get<PageResponse<PlatformTenantSummary>>('/platform/tenants', {
        params: tenantFilter
          ? { page: 0, size: 100 }
          : { page, size: PAGE_SIZE },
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
      <div className="max-w-2xl mx-auto bg-white rounded-xl border border-border-default shadow-sm p-6">
        <h1 className="text-lg font-semibold text-text-primary">Access denied</h1>
        <p className="text-sm text-text-secondary mt-2">
          This area requires the PLATFORM_ADMIN role.
        </p>
      </div>
    )
  }

  const visibleTenants = tenantsQuery.data
    ? tenantFilter
      ? tenantsQuery.data.content.filter((tenant) => tenant.slug === tenantFilter)
      : tenantsQuery.data.content
    : []

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-text-primary">Tenants</h1>
        <p className="text-text-secondary mt-1">Platform-wide tenant registry.</p>
      </div>

      {tenantFilter && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-default bg-surface-muted px-4 py-2 text-sm">
          <span className="text-text-secondary">
            Showing tenant <span className="font-mono text-text-primary">{tenantFilter}</span>
          </span>
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className="font-medium text-brand-blue hover:underline"
          >
            Show all tenants
          </button>
        </div>
      )}

      {actionError && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg">
          <p className="text-red-800 text-sm">{actionError}</p>
        </div>
      )}

      {tenantsQuery.isLoading && (
        <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 text-text-secondary">
          Loading tenants...
        </div>
      )}

      {tenantsQuery.isError && (
        <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
          <p className="text-red-700 text-sm">Unable to load tenants.</p>
          <button
            onClick={() => tenantsQuery.refetch()}
            className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
          >
            Retry
          </button>
        </div>
      )}

      {tenantsQuery.data && (
        <>
          <div className="bg-white rounded-xl border border-border-default shadow-sm overflow-hidden">
            <table className="min-w-full divide-y divide-border-default text-sm">
              <thead className="bg-surface-bg">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-muted">Tenant</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-muted">Business email</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-muted">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-muted">Created</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-text-muted">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {visibleTenants.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-text-muted">
                      No tenants found.
                    </td>
                  </tr>
                ) : (
                  visibleTenants.map((tenant) => (
                    <tr key={tenant.tenantId}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-text-primary">{tenant.displayName}</div>
                        <div className="text-text-muted font-mono text-xs">{tenant.slug}</div>
                      </td>
                      <td className="px-4 py-3 text-text-secondary">{tenant.businessEmail}</td>
                      <td className="px-4 py-3">
                        <Badge tone={statusTone(tenant.status)}>
                          {statusLabel(tenant.status)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-text-secondary">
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
                            className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 rounded-lg hover:bg-red-100 disabled:opacity-50"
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
                            className="px-3 py-1.5 text-xs font-medium text-green-700 bg-green-50 rounded-lg hover:bg-green-100 disabled:opacity-50"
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

          <div className="flex items-center justify-between text-sm text-text-secondary">
            <span>
              {tenantFilter
                ? `${visibleTenants.length} matching tenant`
                : `Page ${tenantsQuery.data.page + 1} of ${Math.max(
                    tenantsQuery.data.totalPages,
                    1
                  )} · ${tenantsQuery.data.totalElements} tenants`}
            </span>
            <div className={`flex gap-2 ${tenantFilter ? 'invisible' : ''}`}>
              <button
                onClick={() => setPage((current) => Math.max(current - 1, 0))}
                disabled={page === 0}
                className="px-3 py-1.5 rounded-lg border border-border-default disabled:opacity-50"
              >
                Previous
              </button>
              <button
                onClick={() => setPage((current) => current + 1)}
                disabled={page + 1 >= tenantsQuery.data.totalPages}
                className="px-3 py-1.5 rounded-lg border border-border-default disabled:opacity-50"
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
