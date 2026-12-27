import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import { isPlatformOwner } from '../../auth/platformRoles'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { formatPlatformDateTime } from './format'

interface PrivacyNotice {
  noticeId: string
  version: string
  title: string
  content: string
  purposeSummary: string
  effectiveFrom: string | null
  publishedAt: string
  tenantSpecific: boolean
  current: boolean
}

interface Catalog {
  platformDefaultVersion: string | null
  effectiveVersion: string | null
  tenantOverride: boolean
  notices: PrivacyNotice[]
}

interface RetentionCategory {
  category: string
  platformMinimumDays: number
  tenantRetentionDays: number | null
  effectiveDays: number
  action: string
  legalHold: boolean
  updatedAt: string
}

interface RetentionSettings {
  dryRunDefault: boolean
  categories: RetentionCategory[]
  lastRun: {
    jobRunId: string
    status: string
    processedCount: number
    startedAt: string
    finishedAt: string | null
  } | null
}

export function PlatformCompliancePage() {
  const { user } = useAuth()
  const owner = isPlatformOwner(user)
  const queryClient = useQueryClient()
  const [version, setVersion] = useState('')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [purpose, setPurpose] = useState('')
  const [effectiveFrom, setEffectiveFrom] = useState('')
  const [days, setDays] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)

  const notices = useQuery({
    queryKey: ['platform-privacy-notices'],
    queryFn: async () => (await api.get<Catalog>('/platform/privacy/notices')).data,
    retry: false,
  })
  const retention = useQuery({
    queryKey: ['platform-retention'],
    queryFn: async () => (await api.get<RetentionSettings>('/platform/privacy/retention')).data,
    retry: false,
  })

  const publish = useMutation({
    mutationFn: async () =>
      api.post('/platform/privacy/notices', {
        version,
        title,
        content,
        purposeSummary: purpose,
        effectiveFrom: effectiveFrom ? new Date(effectiveFrom).toISOString() : undefined,
      }),
    onSuccess: async () => {
      setVersion('')
      setTitle('')
      setContent('')
      setPurpose('')
      setEffectiveFrom('')
      setError(null)
      await queryClient.invalidateQueries({ queryKey: ['platform-privacy-notices'] })
    },
    onError: (err) => setError(apiErrorMessage(err, 'Unable to publish the notice.')),
  })

  const saveRetention = useMutation({
    mutationFn: async () => {
      const categories: Record<string, { retentionDays: number; action: string }> = {}
      for (const [category, value] of Object.entries(days)) {
        if (value !== '') {
          const existing = retention.data?.categories.find((c) => c.category === category)
          categories[category] = {
            retentionDays: Number(value),
            action: existing?.action ?? 'DELETE',
          }
        }
      }
      return api.put('/platform/privacy/retention', { categories })
    },
    onSuccess: async () => {
      setDays({})
      setError(null)
      await queryClient.invalidateQueries({ queryKey: ['platform-retention'] })
    },
    onError: (err) => setError(apiErrorMessage(err, 'Unable to save retention floors.')),
  })

  return (
    <div className="space-y-4">
      <PageHeader
        title="Privacy notices and retention floors"
        description="Platform privacy notice versions and minimum retention days that tenant overrides must meet."
      />
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">
          {error}
        </p>
      )}

      <Card>
        <h2 className="text-base font-semibold text-text-primary">Platform privacy notice</h2>
        <p className="mt-1 text-sm text-text-secondary">
          Current platform version: {notices.data?.platformDefaultVersion ?? 'none'} · Effective:{' '}
          {notices.data?.effectiveVersion ?? 'none'}
        </p>
        {!owner && (
          <p className="mt-2 text-sm text-text-muted">Only the platform Owner can publish notices.</p>
        )}
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-text-secondary">
            Version
            <input
              aria-label="Notice version"
              value={version}
              disabled={!owner}
              onChange={(event) => setVersion(event.target.value)}
              className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm"
            />
          </label>
          <label className="text-sm font-medium text-text-secondary">
            Title
            <input
              aria-label="Notice title"
              value={title}
              disabled={!owner}
              onChange={(event) => setTitle(event.target.value)}
              className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm"
            />
          </label>
          <label className="text-sm font-medium text-text-secondary">
            Effective from (optional)
            <input
              type="datetime-local"
              value={effectiveFrom}
              disabled={!owner}
              onChange={(event) => setEffectiveFrom(event.target.value)}
              className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm"
            />
          </label>
          <label className="text-sm font-medium text-text-secondary">
            Purpose summary
            <input
              aria-label="Purpose summary"
              value={purpose}
              disabled={!owner}
              onChange={(event) => setPurpose(event.target.value)}
              className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm"
            />
          </label>
        </div>
        <label className="mt-3 block text-sm font-medium text-text-secondary">
          Content
          <textarea
            aria-label="Notice content"
            value={content}
            disabled={!owner}
            onChange={(event) => setContent(event.target.value)}
            rows={3}
            className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm"
          />
        </label>
        {owner && (
          <Button
            className="mt-3"
            disabled={!version.trim() || !title.trim() || !content.trim() || !purpose.trim()}
            loading={publish.isPending}
            onClick={() => publish.mutate()}
          >
            Publish notice version
          </Button>
        )}
        <ul className="mt-4 divide-y divide-border-subtle text-sm">
          {(notices.data?.notices ?? []).map((notice) => (
            <li key={notice.noticeId} className="py-2">
              <p className="font-medium text-text-primary">
                v{notice.version} · {notice.title}{' '}
                {notice.current ? <span className="text-green-700">(current)</span> : null}
                {notice.tenantSpecific ? <span className="text-text-muted"> (tenant override)</span> : null}
              </p>
              <p className="text-xs text-text-muted">
                Published {formatPlatformDateTime(notice.publishedAt)}
                {notice.effectiveFrom
                  ? ` · effective ${formatPlatformDateTime(notice.effectiveFrom)}`
                  : ''}
              </p>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <h2 className="text-base font-semibold text-text-primary">Retention floors</h2>
        <p className="mt-1 text-sm text-text-secondary">
          Legal review pending: confirm CERT-In 180-day log retention and DPDP retention duties
          with counsel before production reliance.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border-default text-xs uppercase text-text-muted">
                <th className="py-2 pr-4">Category</th>
                <th className="py-2 pr-4">Platform floor (days)</th>
                <th className="py-2 pr-4">Action</th>
                <th className="py-2 pr-4">Legal hold</th>
                <th className="py-2">New floor</th>
              </tr>
            </thead>
            <tbody>
              {(retention.data?.categories ?? []).map((category) => (
                <tr key={category.category} className="border-b border-border-default/60">
                  <td className="py-2 pr-4 font-medium text-text-primary">{category.category}</td>
                  <td className="py-2 pr-4">{category.platformMinimumDays}</td>
                  <td className="py-2 pr-4">{category.action}</td>
                  <td className="py-2 pr-4">{category.legalHold ? 'Yes' : 'No'}</td>
                  <td className="py-2">
                    <input
                      type="number"
                      min={1}
                      aria-label={`Retention days for ${category.category}`}
                      value={days[category.category] ?? ''}
                      disabled={!owner}
                      onChange={(event) =>
                        setDays((prev) => ({ ...prev, [category.category]: event.target.value }))
                      }
                      className="w-24 rounded-lg border border-border-default px-2 py-1 text-sm"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {owner && (
          <Button
            className="mt-3"
            disabled={Object.values(days).every((value) => value === '')}
            loading={saveRetention.isPending}
            onClick={() => saveRetention.mutate()}
          >
            Save retention floors
          </Button>
        )}
        {retention.data?.lastRun && (
          <p className="mt-3 text-xs text-text-muted">
            Last retention run: {retention.data.lastRun.status} · {retention.data.lastRun.processedCount}{' '}
            rows · {formatPlatformDateTime(retention.data.lastRun.startedAt)}
          </p>
        )}
      </Card>
    </div>
  )
}
