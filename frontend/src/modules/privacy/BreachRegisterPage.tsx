import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Plus, ShieldAlert } from 'lucide-react'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { Badge, type BadgeTone } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { ErrorState } from '../../components/ui/ErrorState'
import { PageHeader } from '../../components/ui/PageHeader'
import { SkeletonCards } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/toastContext'
import { api } from '../../services/api'

type BreachScope = 'tenant' | 'platform'

interface BreachIncident {
  incidentId: string
  tenantId: string | null
  scope: string
  referenceNumber: string
  title: string
  description: string
  category: string
  severity: string
  status: 'DETECTED' | 'ASSESSED' | 'CONTAINED' | 'NOTIFIED' | 'CLOSED'
  detectedAt: string
  assessedAt: string | null
  containedAt: string | null
  notifiedBoardAt: string | null
  notifiedAffectedAt: string | null
  closedAt: string | null
  boardNotificationDeadline: string
  detailedReportDeadline: string
  boardNotificationOverdue: boolean
  rootCause: string | null
  remediation: string | null
}

const STATUS_TONES: Record<BreachIncident['status'], BadgeTone> = {
  DETECTED: 'error',
  ASSESSED: 'warning',
  CONTAINED: 'info',
  NOTIFIED: 'info',
  CLOSED: 'success',
}

const SEVERITY_TONES: Record<string, BadgeTone> = {
  LOW: 'info',
  MEDIUM: 'warning',
  HIGH: 'error',
  CRITICAL: 'error',
}

function formatDateTime(value: string | null) {
  if (!value) {
    return '—'
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }
  return date.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function BreachRegister({ scope }: { scope: BreachScope }) {
  const { push } = useToast()
  const queryClient = useQueryClient()
  const basePath =
    scope === 'platform'
      ? '/platform/privacy/breach-incidents'
      : '/privacy/breach-incidents'
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('CONFIDENTIALITY')
  const [severity, setSeverity] = useState('MEDIUM')
  const [error, setError] = useState<string | null>(null)

  const incidentsQuery = useQuery({
    queryKey: ['breach-incidents', scope],
    queryFn: async () => {
      const response = await api.get<BreachIncident[]>(basePath)
      return response.data
    },
    retry: false,
  })

  const createMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post<BreachIncident>(basePath, {
        title,
        description,
        category,
        severity,
      })
      return response.data
    },
    onSuccess: (created) => {
      setError(null)
      setTitle('')
      setDescription('')
      push({
        tone: 'success',
        title: 'Breach incident recorded',
        description: `${created.referenceNumber} is now in the register.`,
      })
      void queryClient.invalidateQueries({ queryKey: ['breach-incidents', scope] })
    },
    onError: (err) => {
      setError(apiErrorMessage(err, 'Unable to record the breach incident.'))
    },
  })

  const updateMutation = useMutation({
    mutationFn: async ({
      incidentId,
      payload,
    }: {
      incidentId: string
      payload: Record<string, unknown>
    }) => {
      const response = await api.patch<BreachIncident>(
        `${basePath}/${incidentId}`,
        payload,
      )
      return response.data
    },
    onSuccess: (updated) => {
      setError(null)
      push({
        tone: 'success',
        title: 'Breach incident updated',
        description: `${updated.referenceNumber} is now ${updated.status}.`,
      })
      void queryClient.invalidateQueries({ queryKey: ['breach-incidents', scope] })
    },
    onError: (err) => {
      setError(apiErrorMessage(err, 'Unable to update the breach incident.'))
    },
  })

  const advance = (incident: BreachIncident, status: BreachIncident['status']) => {
    const payload: Record<string, unknown> = { status }
    if (status === 'NOTIFIED') {
      payload.boardNotified = true
      payload.affectedNotified = true
    }
    updateMutation.mutate({ incidentId: incident.incidentId, payload })
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Breach Register"
        description={
          scope === 'platform'
            ? 'Personal-data breach incidents across the platform and tenants.'
            : 'Record, assess, notify and close personal-data breach incidents.'
        }
      />

      <Card>
        <CardHeader
          title="Record a breach incident"
          description="Record the incident as soon as it is detected; deadlines are calculated from the detected time."
        />
        <form
          className="space-y-3 px-5 pb-5"
          onSubmit={(event) => {
            event.preventDefault()
            createMutation.mutate()
          }}
        >
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-sm text-text-secondary">
              Title
              <input
                required
                className="mt-1 w-full rounded-md border border-border-default px-3 py-2 text-sm text-text-primary"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="text-sm text-text-secondary">
              Description
              <input
                required
                className="mt-1 w-full rounded-md border border-border-default px-3 py-2 text-sm text-text-primary"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            <label className="text-sm text-text-secondary">
              Category
              <select
                className="mt-1 w-full rounded-md border border-border-default px-3 py-2 text-sm text-text-primary"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                <option value="CONFIDENTIALITY">Confidentiality</option>
                <option value="INTEGRITY">Integrity</option>
                <option value="AVAILABILITY">Availability</option>
              </select>
            </label>
            <label className="text-sm text-text-secondary">
              Severity
              <select
                className="mt-1 w-full rounded-md border border-border-default px-3 py-2 text-sm text-text-primary"
                value={severity}
                onChange={(event) => setSeverity(event.target.value)}
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </label>
          </div>
          <Button type="submit" loading={createMutation.isPending}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Record breach
          </Button>
        </form>
      </Card>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      {incidentsQuery.isLoading && <SkeletonCards count={2} />}
      {incidentsQuery.isError && (
        <ErrorState
          error={incidentsQuery.error}
          onRetry={() => {
            void incidentsQuery.refetch()
          }}
        />
      )}

      {incidentsQuery.data && incidentsQuery.data.length === 0 && (
        <Card>
          <p className="px-5 py-6 text-sm text-text-secondary">
            No breach incidents are recorded.
          </p>
        </Card>
      )}

      {incidentsQuery.data?.map((incident) => (
        <Card key={incident.incidentId}>
          <div className="space-y-3 px-5 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-500" aria-hidden="true" />
                  <h3 className="font-semibold text-text-primary">{incident.title}</h3>
                  <Badge tone={STATUS_TONES[incident.status]}>{incident.status}</Badge>
                  <Badge tone={SEVERITY_TONES[incident.severity] ?? 'info'}>
                    {incident.severity}
                  </Badge>
                  {incident.scope === 'PLATFORM' && <Badge tone="info">PLATFORM</Badge>}
                </div>
                <p className="mt-1 text-sm text-text-secondary">{incident.description}</p>
                <p className="mt-1 text-xs text-text-muted">
                  {incident.referenceNumber} · Detected {formatDateTime(incident.detectedAt)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {incident.status === 'DETECTED' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => advance(incident, 'ASSESSED')}
                  >
                    Mark assessed
                  </Button>
                )}
                {(incident.status === 'DETECTED' || incident.status === 'ASSESSED') && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => advance(incident, 'CONTAINED')}
                  >
                    Mark contained
                  </Button>
                )}
                {incident.status === 'CONTAINED' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => advance(incident, 'NOTIFIED')}
                  >
                    Record notification
                  </Button>
                )}
                {(incident.status === 'CONTAINED' || incident.status === 'NOTIFIED') && (
                  <Button size="sm" onClick={() => advance(incident, 'CLOSED')}>
                    Close incident
                  </Button>
                )}
              </div>
            </div>

            <div className="grid gap-2 text-xs text-text-secondary md:grid-cols-2">
              <span>
                Board notification due {formatDateTime(incident.boardNotificationDeadline)}
                {incident.notifiedBoardAt
                  ? ` · notified ${formatDateTime(incident.notifiedBoardAt)}`
                  : ''}
              </span>
              <span>
                Detailed report due {formatDateTime(incident.detailedReportDeadline)}
                {incident.notifiedAffectedAt
                  ? ` · affected notified ${formatDateTime(incident.notifiedAffectedAt)}`
                  : ''}
              </span>
            </div>
            {incident.boardNotificationOverdue && (
              <p className="flex items-center gap-1 text-xs font-medium text-red-700">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                Board notification deadline has passed.
              </p>
            )}
          </div>
        </Card>
      ))}
    </div>
  )
}

export function BreachRegisterPage() {
  return <BreachRegister scope="tenant" />
}

export function PlatformBreachRegisterPage() {
  return <BreachRegister scope="platform" />
}
