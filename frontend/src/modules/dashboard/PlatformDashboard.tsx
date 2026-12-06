import { useQuery } from '@tanstack/react-query'
import { fetchPlatformDashboard } from './api'
import {
  EmptyState,
  ErrorCard,
  SectionCard,
  SkeletonCards,
  StatCard,
} from './DashboardCards'
import { formatLeaveDate } from '../leave/format'

function statusLabel(status: number): string {
  if (status === 1) {
    return 'Active'
  }
  if (status === 2) {
    return 'Suspended'
  }
  return 'Inactive'
}

export function PlatformDashboard() {
  const query = useQuery({
    queryKey: ['dashboard', 'platform'],
    queryFn: fetchPlatformDashboard,
    retry: false,
    staleTime: 0,
  })

  if (query.isLoading) {
    return (
      <div className="max-w-5xl mx-auto space-y-4">
        <h1 className="text-2xl font-bold text-gray-900">Platform dashboard</h1>
        <SkeletonCards count={3} />
      </div>
    )
  }

  if (query.isError) {
    return (
      <div className="max-w-5xl mx-auto space-y-4">
        <h1 className="text-2xl font-bold text-gray-900">Platform dashboard</h1>
        <ErrorCard
          message="Unable to load the platform dashboard."
          onRetry={() => query.refetch()}
        />
      </div>
    )
  }

  const dashboard = query.data
  if (!dashboard) {
    return null
  }

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Platform dashboard</h1>
        <p className="text-gray-600 mt-1">Tenant registry overview.</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Total tenants" value={dashboard.tenants.totalTenants} />
        <StatCard
          label="Active tenants"
          value={dashboard.tenants.activeTenants}
          tone="positive"
        />
        <StatCard
          label="Suspended tenants"
          value={dashboard.tenants.suspendedTenants}
          tone="danger"
        />
      </div>

      <SectionCard title="Recently created tenants">
        {dashboard.recentTenants.length === 0 ? (
          <EmptyState message="No tenants have been created yet." />
        ) : (
          <ul className="divide-y divide-gray-100">
            {dashboard.recentTenants.map((tenant) => (
              <li
                key={tenant.tenantId}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <div>
                  <p className="text-sm font-medium text-gray-900">
                    {tenant.displayName}
                  </p>
                  <p className="text-xs text-gray-500">{tenant.slug}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm text-gray-700">{statusLabel(tenant.status)}</p>
                  <p className="text-xs text-gray-500">
                    Created {formatLeaveDate(tenant.createdAt)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  )
}
