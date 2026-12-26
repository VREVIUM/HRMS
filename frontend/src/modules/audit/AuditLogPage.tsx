import { useState, type ReactNode } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useAuth } from '../../auth/AuthContext'
import { Pagination } from '../../components/Pagination'
import { DataTable, type Column } from '../../components/ui/DataTable'
import { PageHeader } from '../../components/ui/PageHeader'
import { formatPlatformDateTime } from '../platform/format'
import { downloadAuditEvents, downloadPlatformAuditEvents, fetchAuditEvents, fetchPlatformAuditEvents } from './api'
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
  const columns: Column<AuditEvent>[] = [
    {
      key: 'occurred',
      header: 'Occurred',
      render: (event) => (
        <span className="whitespace-nowrap">{formatPlatformDateTime(event.occurredAt)}</span>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (event) => <span className="font-medium text-text-primary">{event.action}</span>,
    },
    {
      key: 'entity',
      header: 'Entity',
      render: (event) => (
        <>
          {event.entityType ?? '—'}
          {event.entityId && <span className="block text-xs text-text-muted">{event.entityId}</span>}
        </>
      ),
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (event) => (
        <span className="text-text-primary">
          {event.actorName
            ?? (event.actorType === 'SYSTEM' ? 'System' : event.actorType)}
        </span>
      ),
    },
    {
      key: 'request',
      header: 'Request',
      render: (event) => <span className="text-text-muted">{event.requestId ?? '—'}</span>,
    },
    {
      key: 'metadata',
      header: 'Metadata',
      render: (event) => (
        <span className="block max-w-xs text-xs">
          {event.safeMetadata && Object.keys(event.safeMetadata).length > 0
            ? JSON.stringify(event.safeMetadata)
            : '—'}
        </span>
      ),
    },
  ]

  return (
    <DataTable
      data={page.content}
      columns={columns}
      rowKey={(event) => event.auditId}
      caption="Audit events"
      empty={{ title: 'No audit events match these filters.' }}
    />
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
  exportEvents?: (filters: {
    action?: string
    entityType?: string
    entityId?: string
    from?: string
    to?: string
    page: number
    size: number
  }) => Promise<Blob>
  extra?: ReactNode
}

export function AuditEventsView({
  title,
  description,
  permissionDenied,
  deniedMessage,
  load,
  exportEvents,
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

  const filters = {
    action: applied.action,
    entityType: applied.entityType,
    from: toInstant(applied.from, false),
    to: toInstant(applied.to, true),
    page,
    size: PAGE_SIZE,
  }

  const query = useQuery({
    queryKey: ['audit-events', title, applied, page],
    queryFn: () => load(filters),
    enabled: !permissionDenied,
    retry: false,
  })

  const exportMutation = useMutation({
    mutationFn: () =>
      exportEvents!({
        action: applied.action,
        entityType: applied.entityType,
        from: toInstant(applied.from, false),
        to: toInstant(applied.to, true),
        page: 0,
        size: PAGE_SIZE,
      }),
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'audit-events.csv'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
    },
  })

  if (permissionDenied) {
    return (
      <div role="alert" className="max-w-6xl mx-auto rounded-lg bg-red-50 p-4">
        <p className="text-sm text-red-800">{deniedMessage}</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <PageHeader title={title} description={description} />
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
        {exportEvents && (
          <button
            type="button"
            disabled={exportMutation.isPending}
            onClick={() => exportMutation.mutate()}
            className="rounded-lg border border-border-default px-3 py-2 text-sm font-medium text-text-secondary hover:bg-surface-muted"
          >
            {exportMutation.isPending ? 'Exporting...' : 'Export CSV'}
          </button>
        )}
      </form>
      {exportMutation.isError && (
        <div role="alert" className="rounded-lg bg-red-50 p-4">
          <p className="text-sm text-red-800">Unable to export the audit log.</p>
        </div>
      )}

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
      exportEvents={downloadAuditEvents}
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
      exportEvents={downloadPlatformAuditEvents}
    />
  )
}

export type { AuditEvent }
