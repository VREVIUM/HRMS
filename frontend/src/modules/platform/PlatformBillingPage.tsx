import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { api } from '../../services/api'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { StatCard } from '../../components/ui/StatCard'

interface BillingSummary {
  generatedAt: string
  tenantCount: number
  activeTenantCount?: number
  suspendedTenantCount?: number
  trialCount: number
  activeCount: number
  pastDueCount: number
  mrr: number
  currency: string
  byStatus?: Record<string, number>
  byPlan?: Record<string, number>
}

export function PlatformBillingPage() {
  const query = useQuery({
    queryKey: ['platform-billing'],
    queryFn: async () => (await api.get<BillingSummary>('/platform/dashboard/billing')).data,
    retry: false,
  })

  return (
    <div className="space-y-4">
      <PageHeader
        title="Billing overview"
        description="Subscription counts, MRR, status split and plan distribution across tenants."
      />
      {query.isLoading && <Card>Loading billing summary…</Card>}
      {query.isError && (
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">
          Unable to load billing summary.
        </p>
      )}
      {query.data && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Tenants" value={query.data.tenantCount} />
            <StatCard label="Active subscriptions" value={query.data.activeCount} />
            <StatCard label="Trial subscriptions" value={query.data.trialCount} />
            <StatCard
              label="Past due"
              value={query.data.pastDueCount}
              tone={query.data.pastDueCount > 0 ? 'danger' : undefined}
            />
            <StatCard
              label="Suspended tenants"
              value={query.data.suspendedTenantCount ?? 0}
              tone={(query.data.suspendedTenantCount ?? 0) > 0 ? 'danger' : undefined}
            />
            <StatCard
              label="MRR"
              value={`${query.data.currency} ${Number(query.data.mrr ?? 0).toLocaleString('en-IN')}`}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="text-base font-semibold text-text-primary">By status</h2>
              <ul className="mt-3 space-y-1 text-sm">
                {Object.entries(query.data.byStatus ?? {}).map(([status, count]) => (
                  <li key={status} className="flex justify-between">
                    <span className="text-text-secondary">{status}</span>
                    <span className="font-medium text-text-primary">{count}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <h2 className="text-base font-semibold text-text-primary">By plan</h2>
              <ul className="mt-3 space-y-1 text-sm">
                {Object.entries(query.data.byPlan ?? {}).map(([plan, count]) => (
                  <li key={plan} className="flex justify-between">
                    <span className="text-text-secondary">{plan}</span>
                    <span className="font-medium text-text-primary">{count}</span>
                  </li>
                ))}
              </ul>
              <Link
                to="/dashboard/platform/plans"
                className="mt-3 inline-block text-sm font-medium text-brand-blue hover:underline"
              >
                Manage subscription plans
              </Link>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
