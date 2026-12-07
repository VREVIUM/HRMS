import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../auth/AuthContext'
import { Pagination } from '../../components/Pagination'
import { fetchAuditEvents, fetchPlatformAuditEvents } from './api'
import type { AuditEvent, AuditEventPage } from './types'

const PAGE_SIZE = 20

function toInstant(value: string, endOfDay: boolean): string | undefined {
  if (!value) {
    return undefined
  }
  const suffix = endOfDay ? 'T23:59:59.999Z' : 'T00:00:00.000Z'
  return `${value}${suffix}`
}

function AuditTable({ page }: { page: AuditEventPage }) {
  if (page.content.length === 0) {
    return (
      <div className="rounded-lg border border-border-default bg-surface-bg p-6 text-sm text-text-secondary">
        No audit events match these filters.
      </div>
    )
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-border-default bg-white">
      <table className="min-w-full divide-y divide-border-default text-sm">
        <thead className="bg-surface-bg">
          <tr>
            <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-text-muted">Occurred</th>
            <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-text-muted">Action</th>
            <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-text-muted">Entity</th>
            <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-text-muted">Actor</th>
            <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-text-muted">Request</th>
            <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-text-muted">Metadata</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border-subtle">
          {page.content.map((event) => (
            <tr key={event.auditId}>
              <td className="whitespace-nowrap px-3 py-2 text-text-secondary">
                {new Date(event.occurredAt).toLocaleString()}
              </td>
              <td className="px-3 py-2 font-medium text-text-primary">{event.action}</td>
              <td className="px-3 py-2 text-text-secondary">
                {event.entityType ?? '—'}
                {event.entityId ? (
                  <span className="block text-xs text-text-muted">{event.entityId}</span>
                ) : null}
              </td>
              <td className="px-3 py-2 text-text-secondary">
                {event.actorType}
                {event.actorUserId ? (
                  <span className="block text-xs text-text-muted">{event.actorUserId}</span>
                ) : null}
              </td>
              <td className="px-3 py-2 text-text-muted">{event.requestId ?? '—'}</td>
              <td className="max-w-xs px-3 py-2 text-xs text-text-secondary">
                {event.safeMetadata && Object.keys(event.safeMetadata).length > 0
                  ? JSON.stringify(event.safeMetadata)
                  : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

interface AuditPageProps {
  title: string
  description: string
  permissionDenied: boolean
  deniedMessage: string
  load: (filters: {
    action?: string
    entityType?: string
    entityId?: string
    from?: string
    to?: string
    page: number
    size: number
  }) => Promise<AuditEventPage>
  extra?: ReactNode
}

export function AuditEventsView({
  title,
  description,
  permissionDenied,
  deniedMessage,
  load,
  extra,
}: AuditPageProps) {
  const [action, setAction] = useState('')
  const [entityType, setEntityType] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(0)
  const [applied, setApplied] = useState({
    action: '',
    entityType: '',
    from: '',
    to: '',
  })

  const query = useQuery({
    queryKey: ['audit-events', title, applied, page],
    queryFn: () =>
      load({
        action: applied.action,
        entityType: applied.entityType,
        from: toInstant(applied.from, false),
        to: toInstant(applied.to, true),
        page,
        size: PAGE_SIZE,
      }),
    enabled: !permissionDenied,
    retry: false,
  })

  if (permissionDenied) {
    return (
      <div role="alert" className="max-w-6xl mx-auto rounded-lg bg-red-50 p-4">
        <p className="text-sm text-red-800">{deniedMessage}</p>
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-text-primary">{title}</h1>
        <p className="mt-1 text-text-secondary">{description}</p>
      </div>
      {extra}

      <form
        className="flex flex-wrap items-end gap-3 rounded-lg border border-border-default bg-white p-4"
        onSubmit={(event) => {
          event.preventDefault()
          setPage(0)
          setApplied({ action, entityType, from, to })
        }}
      >
        <label className="text-sm font-medium text-text-secondary">
          Action
          <input
            value={action}
            onChange={(event) => setAction(event.target.value)}
            placeholder="e.g. LEAVE_APPROVED"
            className="mt-1 block w-52 rounded-lg border border-border-default px-3 py-2 text-sm"
          />
        </label>
        <label className="text-sm font-medium text-text-secondary">
          Entity type
          <input
            value={entityType}
            onChange={(event) => setEntityType(event.target.value)}
            placeholder="e.g. EMPLOYEE"
            className="mt-1 block w-44 rounded-lg border border-border-default px-3 py-2 text-sm"
          />
        </label>
        <label className="text-sm font-medium text-text-secondary">
          From
          <input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className="mt-1 block rounded-lg border border-border-default px-3 py-2 text-sm"
          />
        </label>
        <label className="text-sm font-medium text-text-secondary">
          To
          <input
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className="mt-1 block rounded-lg border border-border-default px-3 py-2 text-sm"
          />
        </label>
        <button
          type="submit"
          className="rounded-lg bg-brand-blue px-3 py-2 text-sm font-medium text-white hover:bg-brand-blue/90"
        >
          Apply filters
        </button>
      </form>

      {query.isLoading && (
        <div className="rounded-lg border border-border-default bg-white p-6 text-text-secondary">
          Loading audit events...
        </div>
      )}
      {query.isError && (
        <div role="alert" className="rounded-lg bg-red-50 p-4">
          <p className="text-sm text-red-800">Unable to load the audit log.</p>
          <button
            type="button"
            onClick={() => query.refetch()}
            className="mt-2 text-sm font-medium text-red-800 underline"
          >
            Retry
          </button>
        </div>
      )}
      {query.data && (
        <>
          <AuditTable page={query.data} />
          <Pagination
            page={query.data.page}
            totalPages={query.data.totalPages}
            totalElements={query.data.totalElements}
            entityLabel="events"
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  )
}

export function AuditLogPage() {
  const { user } = useAuth()
  const canRead = user?.permissions.includes('AUDIT_LOG_READ') ?? false
  return (
    <AuditEventsView
      title="Audit log"
      description="Append-only record of every state change in your organisation."
      permissionDenied={!canRead}
      deniedMessage="You do not have permission to view the audit log."
      load={fetchAuditEvents}
    />
  )
}

function isPlatformAdmin(user: { roles: string[] } | null | undefined): boolean {
  return user?.roles.includes('PLATFORM_ADMIN') ?? false
}

export function PlatformAuditPage() {
  const { user } = useAuth()
  return (
    <AuditEventsView
      title="Platform audit"
      description="Platform-level events. Tenant events are never visible here."
      permissionDenied={!isPlatformAdmin(user)}
      deniedMessage="Only platform administrators can view platform audit events."
      load={fetchPlatformAuditEvents}
    />
  )
}

export type { AuditEvent }
