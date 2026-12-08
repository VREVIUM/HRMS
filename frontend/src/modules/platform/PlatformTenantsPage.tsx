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
  const { push } = useToast()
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
      render: (tenant) =>
        tenant.status === 1 ? (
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
    </div>
  )
}
