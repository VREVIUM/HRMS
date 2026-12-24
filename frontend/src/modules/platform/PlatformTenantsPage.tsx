import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../services/api'
import { useAuth } from '../../auth/AuthContext'
import { Badge, type BadgeTone } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { DataTable, type Column } from '../../components/ui/DataTable'
import { PageHeader } from '../../components/ui/PageHeader'
import { useToast } from '../../components/ui/toastContext'
import { exportPlatformTenantData, offboardTenant } from './api'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import type { PageResponse, PlatformTenantSummary } from '../../types/auth'

const PAGE_SIZE = 10

interface TenantStatusHistoryEntry {
  statusChangeId: string
  tenantId: string
  fromStatus: number | null
  toStatus: number
  changedReason: string | null
  changedBy: string | null
  createdAt: string
}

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
  const { push } = useToast()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(0)
  const [actionError, setActionError] = useState<string | null>(null)
  const [historyTenant, setHistoryTenant] = useState<PlatformTenantSummary | null>(null)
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

  const historyQuery = useQuery({
    queryKey: ['platform-tenant-history', historyTenant?.tenantId],
    queryFn: async () => {
      const response = await api.get<TenantStatusHistoryEntry[]>(
        `/platform/tenants/${historyTenant?.tenantId}/status-history`
      )
      return response.data
    },
    enabled: isPlatformAdmin && historyTenant !== null,
    retry: false,
  })

  const exportMutation = useMutation({
    mutationFn: async (tenantId: string) => exportPlatformTenantData(tenantId),
    onSuccess: (blob) => {
      const objectUrl = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = objectUrl
      anchor.download = 'tenant-export.json'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(objectUrl)
      push({ tone: 'success', title: 'Tenant export downloaded.' })
    },
    onError: (error) => {
      push({
        tone: 'error',
        title: 'Unable to export tenant data',
        description: apiErrorMessage(error, 'Unable to export the tenant data.'),
      })
    },
  })

  const offboardMutation = useMutation({
    mutationFn: async (tenantId: string) =>
      offboardTenant(tenantId, 'Offboarding requested by platform administrator', 30),
    onSuccess: async () => {
      push({
        tone: 'success',
        title: 'Tenant offboarding scheduled',
        description: 'The tenant is suspended during the 30-day grace period.',
      })
      await queryClient.invalidateQueries({ queryKey: ['platform-tenants'] })
    },
    onError: (error) => {
      push({
        tone: 'error',
        title: 'Unable to schedule offboarding',
        description: apiErrorMessage(error, 'Unable to schedule tenant offboarding.'),
      })
    },
  })

  const statusMutation = useMutation({
    mutationFn: async ({ tenantId, status }: { tenantId: string; status: 'ACTIVE' | 'SUSPENDED' }) => {
      await api.patch(`/platform/tenants/${tenantId}/status`, { status })
    },
    onSuccess: async () => {
      push({ tone: 'success', title: 'Tenant status updated.' })
      setActionError(null)
      await queryClient.invalidateQueries({ queryKey: ['platform-tenants'] })
    },
    onError: () => {
      push({
        tone: 'error',
        title: 'Unable to update tenant status',
        description: 'Please try again.',
      })
    },
  })

  if (!isPlatformAdmin) {
    return (
      <Card className="max-w-2xl mx-auto p-6" padded={false}>
        <h1 className="text-lg font-semibold text-text-primary">Access denied</h1>
        <p className="text-sm text-text-secondary mt-2">
          This area requires the PLATFORM_ADMIN role.
        </p>
      </Card>
    )
  }

  const visibleTenants = tenantsQuery.data
    ? tenantFilter
      ? tenantsQuery.data.content.filter((tenant) => tenant.slug === tenantFilter)
      : tenantsQuery.data.content
    : []

  const columns: Column<PlatformTenantSummary>[] = [
    {
      key: 'tenant',
      header: 'Tenant',
      render: (tenant) => (
        <div>
          <div className="font-medium text-text-primary">{tenant.displayName}</div>
          <div className="font-mono text-xs text-text-muted">{tenant.slug}</div>
        </div>
      ),
    },
    {
      key: 'email',
      header: 'Business email',
      render: (tenant) => tenant.businessEmail,
    },
    {
      key: 'status',
      header: 'Status',
      render: (tenant) => (
        <Badge tone={statusTone(tenant.status)}>{statusLabel(tenant.status)}</Badge>
      ),
    },
    {
      key: 'created',
      header: 'Created',
      render: (tenant) => new Date(tenant.createdAt).toLocaleDateString(),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (tenant) => (
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setHistoryTenant(tenant)}>
            History
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={exportMutation.isPending}
            onClick={() => exportMutation.mutate(tenant.tenantId)}
          >
            Export
          </Button>
          <Button
            variant="ghost"
            size="sm"
            loading={offboardMutation.isPending}
            onClick={() => offboardMutation.mutate(tenant.tenantId)}
          >
            Offboard
          </Button>
          {tenant.status === 1 ? (
            <Button
              variant="destructive"
              size="sm"
              onClick={() =>
                statusMutation.mutate({ tenantId: tenant.tenantId, status: 'SUSPENDED' })
              }
              disabled={statusMutation.isPending}
            >
              Suspend
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                statusMutation.mutate({ tenantId: tenant.tenantId, status: 'ACTIVE' })
              }
              disabled={statusMutation.isPending}
            >
              Activate
            </Button>
          )}
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <PageHeader title="Tenants" description="Platform-wide tenant registry." />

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

      <DataTable
        data={visibleTenants}
        columns={columns}
        rowKey={(tenant) => tenant.tenantId}
        loading={tenantsQuery.isLoading}
        error={tenantsQuery.isError ? tenantsQuery.error : undefined}
        onRetry={() => tenantsQuery.refetch()}
        caption="Tenants"
        empty={{
          title: tenantFilter ? 'No tenant matches that slug.' : 'No tenants found.',
          description: tenantFilter ? 'Clear the filter to see the registry.' : undefined,
        }}
        pagination={
          !tenantFilter && tenantsQuery.data
            ? {
                page: tenantsQuery.data.page,
                totalPages: tenantsQuery.data.totalPages,
                totalElements: tenantsQuery.data.totalElements,
                onPageChange: setPage,
              }
            : undefined
        }
      />

      {historyTenant && (
        <Card className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-text-primary">
              Status history · {historyTenant.displayName}
            </h2>
            <Button variant="ghost" size="sm" onClick={() => setHistoryTenant(null)}>
              Close
            </Button>
          </div>
          {historyQuery.isLoading ? (
            <p className="text-sm text-text-muted">Loading status history…</p>
          ) : historyQuery.isError ? (
            <div role="alert" className="flex items-center gap-2 text-sm text-red-700">
              <span>Unable to load status history.</span>
              <button
                type="button"
                onClick={() => historyQuery.refetch()}
                className="font-medium text-brand-blue hover:underline"
              >
                Retry
              </button>
            </div>
          ) : (historyQuery.data?.length ?? 0) === 0 ? (
            <p className="text-sm text-text-muted">No status changes recorded yet.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Tenant status history</caption>
              <thead>
                <tr className="text-xs uppercase tracking-wide text-text-muted">
                  <th scope="col" className="py-1">
                    When
                  </th>
                  <th scope="col" className="py-1">
                    Change
                  </th>
                  <th scope="col" className="py-1">
                    Reason
                  </th>
                </tr>
              </thead>
              <tbody>
                {historyQuery.data?.map((entry) => (
                  <tr key={entry.statusChangeId} className="border-t border-border-subtle">
                    <td className="py-1.5">{new Date(entry.createdAt).toLocaleString()}</td>
                    <td className="py-1.5">
                      {entry.fromStatus === null
                        ? statusLabel(entry.toStatus)
                        : `${statusLabel(entry.fromStatus)} → ${statusLabel(entry.toStatus)}`}
                    </td>
                    <td className="py-1.5">{entry.changedReason ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </div>
  )
}
