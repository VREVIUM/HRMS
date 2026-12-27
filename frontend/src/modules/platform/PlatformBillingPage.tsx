import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { api } from '../../services/api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { StatCard } from '../../components/ui/StatCard'
import { useToast } from '../../components/ui/toastContext'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import { isPlatformOwner } from '../../auth/platformRoles'
import type { SubscriptionRequest } from './api'
import { stepUpFieldLabel, stepUpPayload, stepUpRequirement } from './stepUp'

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
      <PendingSubscriptionRequests />
    </div>
  )
}

interface PendingAction {
  requestId: string
  action: 'approve' | 'reject'
  tenantLabel: string
  planLabel: string
}

/**
 * Task 2: platform Owner/Billing pending-request queue. Approval activates the
 * paid plan after offline payment; no payment gateway or invoice is involved.
 */
function PendingSubscriptionRequests() {
  const { user } = useAuth()
  const { push } = useToast()
  const queryClient = useQueryClient()
  const [active, setActive] = useState<PendingAction | null>(null)
  const [note, setNote] = useState('')
  const [credential, setCredential] = useState('')
  const canDecide =
    isPlatformOwner(user) || (user?.roles.includes('PLATFORM_BILLING') ?? false)

  const requestsQuery = useQuery({
    queryKey: ['platform-subscription-requests', 'PENDING'],
    queryFn: async () =>
      (
        await api.get<SubscriptionRequest[]>('/platform/subscription-requests', {
          params: { status: 'PENDING' },
        })
      ).data,
    retry: false,
  })

  const decisionMutation = useMutation({
    mutationFn: async () => {
      if (!active) {
        throw new Error('Select a request first')
      }
      if (!credential.trim()) {
        throw new Error(stepUpRequirement(user))
      }
      const stepUp = await api.post<{ stepUpToken: string }>(
        '/auth/step-up',
        stepUpPayload(user, credential),
      )
      return api.post(
        `/platform/subscription-requests/${active.requestId}/${active.action}`,
        { note: note.trim() ? note.trim() : undefined },
        { headers: { 'X-Step-Up-Token': stepUp.data.stepUpToken } },
      )
    },
    onSuccess: async () => {
      const label = active?.tenantLabel ?? 'Tenant'
      const action = active?.action === 'approve' ? 'approved' : 'rejected'
      push({ tone: 'success', title: `Subscription request ${action} for ${label}.` })
      setActive(null)
      setNote('')
      setCredential('')
      await queryClient.invalidateQueries({
        queryKey: ['platform-subscription-requests', 'PENDING'],
      })
      await queryClient.invalidateQueries({ queryKey: ['platform-billing'] })
    },
    onError: (error) => {
      push({
        tone: 'error',
        title: 'Unable to decide the subscription request',
        description: apiErrorMessage(error, 'Unable to update the subscription request.'),
      })
    },
  })

  const requests = Array.isArray(requestsQuery.data) ? requestsQuery.data : []

  return (
    <Card className="space-y-4" padded={false}>
      <div className="border-b border-border-subtle px-5 py-4">
        <h2 className="text-base font-semibold text-text-primary">Pending subscription requests</h2>
        <p className="mt-1 text-sm text-text-secondary">
          Tenant administrators request a paid plan here. Approve after offline payment is
          received; rejection leaves the tenant locked.
        </p>
      </div>
      <div className="space-y-3 px-5 pb-5">
        {requestsQuery.isLoading && (
          <p className="text-sm text-text-secondary">Loading pending requests…</p>
        )}
        {requestsQuery.isError && (
          <p role="alert" className="text-sm text-red-700">
            Unable to load pending subscription requests.
          </p>
        )}
        {requestsQuery.isSuccess && requests.length === 0 && (
          <p className="text-sm text-text-secondary">No pending subscription requests.</p>
        )}
        {requests.length > 0 && (
          <ul className="space-y-3">
            {requests.map((request) => {
              const tenantLabel = request.tenantName ?? request.tenantSlug ?? request.tenantId
              const planLabel = request.planName ?? request.planCode ?? 'Plan'
              const isActive = active?.requestId === request.requestId
              return (
                <li
                  key={request.requestId}
                  className="rounded-lg border border-border-subtle p-3 text-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-text-primary">{tenantLabel}</p>
                      <p className="text-text-secondary">
                        {planLabel}
                        {request.planCode ? ` (${request.planCode})` : ''}
                        {request.note ? ` · ${request.note}` : ''}
                      </p>
                      <p className="mt-0.5 text-xs text-text-muted">
                        Requested {new Date(request.createdAt).toLocaleString('en-IN')}
                      </p>
                    </div>
                    <Badge tone="warning">PENDING</Badge>
                  </div>

                  {canDecide && !isActive && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        onClick={() => {
                          setActive({
                            requestId: request.requestId,
                            action: 'approve',
                            tenantLabel,
                            planLabel,
                          })
                          setNote('')
                          setCredential('')
                        }}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setActive({
                            requestId: request.requestId,
                            action: 'reject',
                            tenantLabel,
                            planLabel,
                          })
                          setNote('')
                          setCredential('')
                        }}
                      >
                        Reject
                      </Button>
                    </div>
                  )}

                  {canDecide && isActive && (
                    <div className="mt-3 space-y-2 rounded-lg bg-surface-muted p-3">
                      <p className="text-xs font-medium text-text-secondary">
                        {active.action === 'approve'
                          ? `Approve ${planLabel} for ${tenantLabel}`
                          : `Reject the ${planLabel} request for ${tenantLabel}`}
                      </p>
                      <label className="block space-y-1 text-xs font-medium text-text-secondary">
                        <span>Decision note (optional)</span>
                        <input
                          type="text"
                          aria-label="Decision note (optional)"
                          value={note}
                          onChange={(event) => setNote(event.target.value)}
                          maxLength={500}
                          className="w-full rounded-md border border-border-subtle bg-surface px-3 py-2 text-sm text-text-primary"
                        />
                      </label>
                      <label className="block space-y-1 text-xs font-medium text-text-secondary">
                        <span>{stepUpFieldLabel(user)}</span>
                        <input
                          type="password"
                          aria-label={stepUpFieldLabel(user)}
                          value={credential}
                          onChange={(event) => setCredential(event.target.value)}
                          autoComplete="one-time-code"
                          className="w-full rounded-md border border-border-subtle bg-surface px-3 py-2 text-sm text-text-primary"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          onClick={() => decisionMutation.mutate()}
                          disabled={!credential.trim() || decisionMutation.isPending}
                        >
                          {decisionMutation.isPending
                            ? 'Submitting…'
                            : `Confirm ${active.action}`}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setActive(null)
                            setNote('')
                            setCredential('')
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Card>
  )
}
