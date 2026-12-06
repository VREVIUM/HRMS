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
      <div className="rounded-md border border-gray-200 bg-gray-50 p-6 text-sm text-gray-600">
        No audit events match these filters.
      </div>
    )
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
      <table className="min-w-full divide-y divide-gray-200 text-sm">
        <thead className="bg-gray-50">
          <tr>
            <th className="px-3 py-2 text-left font-medium text-gray-600">Occurred</th>
            <th className="px-3 py-2 text-left font-medium text-gray-600">Action</th>
            <th className="px-3 py-2 text-left font-medium text-gray-600">Entity</th>
            <th className="px-3 py-2 text-left font-medium text-gray-600">Actor</th>
            <th className="px-3 py-2 text-left font-medium text-gray-600">Request</th>
            <th className="px-3 py-2 text-left font-medium text-gray-600">Metadata</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {page.content.map((event) => (
            <tr key={event.auditId}>
              <td className="whitespace-nowrap px-3 py-2 text-gray-700">
                {new Date(event.occurredAt).toLocaleString()}
              </td>
              <td className="px-3 py-2 font-medium text-gray-900">{event.action}</td>
              <td className="px-3 py-2 text-gray-700">
                {event.entityType ?? '—'}
                {event.entityId ? (
                  <span className="block text-xs text-gray-400">{event.entityId}</span>
                ) : null}
              </td>
              <td className="px-3 py-2 text-gray-700">
                {event.actorType}
                {event.actorUserId ? (
                  <span className="block text-xs text-gray-400">{event.actorUserId}</span>
                ) : null}
              </td>
              <td className="px-3 py-2 text-gray-500">{event.requestId ?? '—'}</td>
              <td className="max-w-xs px-3 py-2 text-xs text-gray-600">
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
      <div role="alert" className="max-w-6xl mx-auto rounded-md bg-red-50 p-4">
        <p className="text-sm text-red-800">{deniedMessage}</p>
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
        <p className="mt-1 text-gray-600">{description}</p>
      </div>
      {extra}

      <form
        className="flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 bg-white p-4"
        onSubmit={(event) => {
          event.preventDefault()
          setPage(0)
          setApplied({ action, entityType, from, to })
        }}
      >
        <label className="text-sm font-medium text-gray-700">
          Action
          <input
            value={action}
            onChange={(event) => setAction(event.target.value)}
            placeholder="e.g. LEAVE_APPROVED"
            className="mt-1 block w-52 rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="text-sm font-medium text-gray-700">
          Entity type
          <input
            value={entityType}
            onChange={(event) => setEntityType(event.target.value)}
            placeholder="e.g. EMPLOYEE"
            className="mt-1 block w-44 rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="text-sm font-medium text-gray-700">
          From
          <input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className="mt-1 block rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="text-sm font-medium text-gray-700">
          To
          <input
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className="mt-1 block rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
        </label>
        <button
          type="submit"
          className="rounded-md bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700"
        >
          Apply filters
        </button>
      </form>

      {query.isLoading && (
        <div className="rounded-lg border border-gray-200 bg-white p-6 text-gray-600">
          Loading audit events...
        </div>
      )}
      {query.isError && (
        <div role="alert" className="rounded-md bg-red-50 p-4">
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
