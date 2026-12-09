import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { fetchFeatures, fetchPlans, type SubscriptionPlan } from './api'

const currencyFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

function defaultLimits(plan: SubscriptionPlan | undefined): Record<string, string> {
  if (!plan) {
    return {}
  }
  const limits: Record<string, string> = {}
  for (const feature of plan.features) {
    limits[feature.featureCode] = feature.unlimited ? '' : String(feature.limitValue ?? '')
  }
  return limits
}

function planPayload(plan: SubscriptionPlan, limits: Record<string, string>) {
  const featureLimits: Record<string, number | null> = {}
  for (const feature of plan.features) {
    const raw = limits[feature.featureCode] ?? ''
    featureLimits[feature.featureCode] = raw.trim() === '' ? null : Number(raw)
  }
  return {
    code: plan.code,
    name: plan.name,
    description: plan.description,
    monthlyPrice: plan.monthlyPrice,
    annualPrice: plan.annualPrice,
    currencyCode: plan.currencyCode,
    trialDays: plan.trialDays,
    publicPlan: plan.publicPlan,
    sortOrder: plan.sortOrder,
    active: plan.active,
    featureLimits,
  }
}

export function SubscriptionPlansPage() {
  const queryClient = useQueryClient()
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null)
  // The edited matrix is keyed by plan so switching cards discards unsaved
  // edits instead of leaking them into the next plan.
  const [draft, setDraft] = useState<{ planId: string; limits: Record<string, string> } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [savedPlan, setSavedPlan] = useState<string | null>(null)

  const plansQuery = useQuery({ queryKey: ['platform-plans'], queryFn: fetchPlans })
  const featuresQuery = useQuery({ queryKey: ['platform-features'], queryFn: fetchFeatures })

  const plans = plansQuery.data ?? []
  const selectedPlan = plans.find((plan) => plan.planId === selectedPlanId) ?? plans[0]
  const limits =
    draft && selectedPlan && draft.planId === selectedPlan.planId
      ? draft.limits
      : defaultLimits(selectedPlan)

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!selectedPlan) {
        return undefined
      }
      const response = await api.put<SubscriptionPlan>(
        `/platform/subscription-plans/${selectedPlan.planId}`,
        planPayload(selectedPlan, limits),
      )
      return response.data
    },
    onSuccess: (updated) => {
      if (updated) {
        setSavedPlan(`Saved limits for ${updated.name}.`)
      }
      setDraft(null)
      setError(null)
      void queryClient.invalidateQueries({ queryKey: ['platform-plans'] })
    },
    onError: (mutationError) => {
      setSavedPlan(null)
      setError(apiErrorMessage(mutationError, 'Unable to save the plan limits.'))
    },
  })

  const invalidLimit = Object.values(limits).some((value) => {
    const trimmed = value.trim()
    return trimmed !== '' && (Number.isNaN(Number(trimmed)) || Number(trimmed) < 0)
  })

  const selectPlan = (planId: string) => {
    setSelectedPlanId(planId)
    setDraft(null)
    setError(null)
    setSavedPlan(null)
  }

  const updateLimit = (featureCode: string, value: string) => {
    if (!selectedPlan) {
      return
    }
    setDraft({ planId: selectedPlan.planId, limits: { ...limits, [featureCode]: value } })
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Subscription Plans"
        description="Plan catalog and per-feature limit matrix. Leave a limit blank for unlimited."
      />

      {plansQuery.isLoading && (
        <Card className="text-sm text-text-secondary" padded={false}>
          Loading plans...
        </Card>
      )}

      {plansQuery.isError && (
        <Card className="space-y-3" padded={false}>
          <p className="text-sm text-red-700">Unable to load subscription plans.</p>
          <Button variant="secondary" size="sm" onClick={() => plansQuery.refetch()}>
            Retry
          </Button>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {plans.map((plan) => {
          const selected = selectedPlan?.planId === plan.planId
          return (
            <button
              key={plan.planId}
              type="button"
              onClick={() => selectPlan(plan.planId)}
              aria-pressed={selected}
              className={`rounded-xl border p-4 text-left transition-colors ${
                selected
                  ? 'border-brand-blue bg-blue-50/60 ring-1 ring-brand-blue/30'
                  : 'border-border-default bg-surface-white hover:bg-surface-muted'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-text-primary">{plan.name}</span>
                <Badge tone={plan.active ? 'success' : 'neutral'}>
                  {plan.active ? 'Active' : 'Inactive'}
                </Badge>
              </div>
              <p className="mt-0.5 font-mono text-[11px] text-text-muted">{plan.code}</p>
              <p className="mt-3 text-lg font-semibold text-text-primary">
                {currencyFormatter.format(plan.monthlyPrice)}
                <span className="text-xs font-normal text-text-secondary"> / month</span>
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                {plan.trialDays} day trial · {plan.features.length} features
              </p>
            </button>
          )
        })}
      </div>

      {selectedPlan && (
        <Card className="space-y-4" padded={false}>
          <div className="border-b border-border-subtle px-5 py-3">
            <h2 className="text-base font-semibold text-text-primary">
              Feature limits · {selectedPlan.name}
            </h2>
            <p className="mt-0.5 text-sm text-text-secondary">
              Blank means unlimited. Limits apply to every tenant on this plan.
            </p>
          </div>
          <div className="px-5 pb-5">
            {savedPlan && (
              <div role="status" className="mb-3 rounded-lg border border-green-200 bg-green-50 p-3">
                <p className="text-sm text-green-800">{savedPlan}</p>
              </div>
            )}
            {error && (
              <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3">
                <p className="text-sm text-red-800">{error}</p>
              </div>
            )}
            <table className="min-w-full divide-y divide-border-subtle text-sm">
              <caption className="sr-only">Feature limit matrix for {selectedPlan.name}</caption>
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-text-muted">
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Feature
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Code
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Default
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    Plan limit
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {selectedPlan.features.map((feature) => {
                  const defaultFeature = featuresQuery.data?.find(
                    (candidate) => candidate.featureCode === feature.featureCode,
                  )
                  const value = limits[feature.featureCode] ?? ''
                  const invalid =
                    value.trim() !== '' && (Number.isNaN(Number(value)) || Number(value) < 0)
                  return (
                    <tr key={feature.featureCode}>
                      <td className="py-2 pr-4 text-text-primary">{feature.name}</td>
                      <td className="py-2 pr-4 font-mono text-xs text-text-muted">
                        {feature.featureCode}
                      </td>
                      <td className="py-2 pr-4 text-text-secondary">
                        {defaultFeature?.defaultLimit ?? 'Unlimited'}
                      </td>
                      <td className="py-2">
                        <label className="sr-only" htmlFor={`limit-${feature.featureCode}`}>
                          {feature.name} limit
                        </label>
                        <input
                          id={`limit-${feature.featureCode}`}
                          type="number"
                          min={0}
                          placeholder="Unlimited"
                          value={value}
                          aria-invalid={invalid || undefined}
                          onChange={(event) => updateLimit(feature.featureCode, event.target.value)}
                          className={`w-32 rounded-lg border px-2 py-1.5 text-sm ${
                            invalid
                              ? 'border-red-300 text-red-700'
                              : 'border-border-default text-text-primary'
                          }`}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <div className="mt-4 flex items-center justify-end gap-2">
              <Button
                onClick={() => saveMutation.mutate()}
                loading={saveMutation.isPending}
                disabled={invalidLimit}
              >
                Save limits
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}
