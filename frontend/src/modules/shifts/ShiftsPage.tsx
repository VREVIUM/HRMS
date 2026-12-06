import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../auth/AuthContext'
import { api } from '../../services/api'
import type { PageResponse } from '../../types/auth'
import type { WorkLocation } from '../../types/org'
import { fetchShifts } from './api'
import { DAY_OPTIONS, formatShiftWindow } from './format'
import type { Shift } from './types'

function dayLabels(days: number[]): string {
  return days
    .map((day) => DAY_OPTIONS.find((option) => option.value === day)?.short)
    .filter((label): label is string => Boolean(label))
    .join(', ')
}

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${
        active ? 'bg-green-100 text-green-800' : 'bg-surface-muted text-text-secondary'
      }`}
    >
      {active ? 'Active' : 'Inactive'}
    </span>
  )
}

export function ShiftsPage() {
  const { user } = useAuth()
  const canWrite = user?.permissions.includes('SHIFT_WRITE') ?? false
  const canReadLocations =
    user?.permissions.includes('ORG_WORK_LOCATION_READ') ?? false
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [activeFilter, setActiveFilter] = useState<'all' | 'true' | 'false'>('all')
  const [locationFilter, setLocationFilter] = useState('')
  const [page, setPage] = useState(0)

  const workLocationsQuery = useQuery({
    queryKey: ['org-work-locations', 'shift-filter'],
    queryFn: async () => {
      const response = await api.get<PageResponse<WorkLocation>>('/org/work-locations', {
        params: { page: 0, size: 100 },
      })
      return response.data
    },
    enabled: canReadLocations,
  })

  const shiftsQuery = useQuery({
    queryKey: ['shifts', { query, activeFilter, locationFilter, page }],
    queryFn: () =>
      fetchShifts({
        page,
        size: 20,
        q: query || undefined,
        active:
          activeFilter === 'all' ? undefined : activeFilter === 'true',
        applicableWorkLocationId: locationFilter || undefined,
      }),
  })

  const handleSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPage(0)
    setQuery(search.trim())
  }

  const handleActiveFilter = (value: 'all' | 'true' | 'false') => {
    setActiveFilter(value)
    setPage(0)
  }

  const shifts = shiftsQuery.data?.content ?? []
  const totalPages = shiftsQuery.data?.totalPages ?? 0

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">Shifts</h1>
          <p className="text-text-secondary mt-1">
            Define working hours and weekly patterns used for employee scheduling.
          </p>
        </div>
        {canWrite && (
          <Link
            to="/dashboard/shifts/new"
            className="inline-flex items-center justify-center px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
          >
            New shift
          </Link>
        )}
      </div>

      <form
        onSubmit={handleSearch}
        className="bg-white rounded-xl border border-border-default shadow-sm p-4 flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <label className="block text-sm font-medium text-text-secondary flex-1">
          Search
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by code or name"
            className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary shadow-sm focus:border-transparent focus:outline-none focus:ring-1 focus:ring-brand-blue"
          />
        </label>
        <label className="block text-sm font-medium text-text-secondary sm:w-44">
          Status
          <select
            value={activeFilter}
            onChange={(event) =>
              handleActiveFilter(event.target.value as 'all' | 'true' | 'false')
            }
            className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary shadow-sm"
          >
            <option value="all">All shifts</option>
            <option value="true">Active only</option>
            <option value="false">Inactive only</option>
          </select>
        </label>
        <label className="block text-sm font-medium text-text-secondary sm:w-52">
          Work location
          <select
            value={locationFilter}
            onChange={(event) => {
              setLocationFilter(event.target.value)
              setPage(0)
            }}
            disabled={!canReadLocations}
            className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary shadow-sm"
          >
            <option value="">All locations</option>
            {(workLocationsQuery.data?.content ?? []).map((location) => (
              <option key={location.workLocationId} value={location.workLocationId}>
                {location.workLocationName}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="px-4 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
        >
          Apply
        </button>
      </form>

      {shiftsQuery.isLoading && (
        <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 text-text-secondary">
          Loading shifts...
        </div>
      )}

      {shiftsQuery.isError && (
        <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
          <p className="text-red-700 text-sm">Unable to load shifts.</p>
          <button
            type="button"
            onClick={() => shiftsQuery.refetch()}
            className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
          >
            Retry
          </button>
        </div>
      )}

      {shiftsQuery.isSuccess && (
        <div className="bg-white rounded-xl border border-border-default shadow-sm overflow-hidden">
          {shifts.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-text-secondary">No shifts found.</p>
              {canWrite && (
                <Link
                  to="/dashboard/shifts/new"
                  className="mt-3 inline-flex items-center justify-center px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
                >
                  Create the first shift
                </Link>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-border-default">
                <thead className="bg-surface-bg">
                  <tr>
                    {[
                      'Code',
                      'Name',
                      'Location',
                      'Timing',
                      'Working days',
                      'Weekly off',
                      'Status',
                      '',
                    ].map(
                      (header) => (
                        <th
                          key={header || 'actions'}
                          scope="col"
                          className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-muted"
                        >
                          {header}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {shifts.map((shift: Shift) => (
                    <tr key={shift.shiftId}>
                      <td className="px-4 py-3 text-sm font-mono text-text-secondary">
                        {shift.shiftCode}
                      </td>
                      <td className="px-4 py-3 text-sm text-text-primary">{shift.shiftName}</td>
                      <td className="px-4 py-3 text-sm text-text-secondary">
                        {shift.applicableWorkLocationName ?? 'All locations'}
                      </td>
                      <td className="px-4 py-3 text-sm text-text-secondary">
                        {formatShiftWindow(shift)}
                      </td>
                      <td className="px-4 py-3 text-sm text-text-secondary">
                        {dayLabels(shift.workingDays)}
                      </td>
                      <td className="px-4 py-3 text-sm text-text-secondary">
                        {shift.weeklyOffSummary || '-'}
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <StatusBadge active={shift.active} />
                      </td>
                      <td className="px-4 py-3 text-right text-sm">
                        <Link
                          to={`/dashboard/shifts/${shift.shiftId}`}
                          className="text-brand-blue hover:underline"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-border-default">
              <p className="text-sm text-text-secondary">
                Page {page + 1} of {totalPages}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page === 0}
                  onClick={() => setPage((current) => Math.max(current - 1, 0))}
                  className="px-3 py-1.5 text-sm font-medium text-text-secondary bg-white border border-border-default rounded-lg hover:bg-surface-hover disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page + 1 >= totalPages}
                  onClick={() => setPage((current) => current + 1)}
                  className="px-3 py-1.5 text-sm font-medium text-text-secondary bg-white border border-border-default rounded-lg hover:bg-surface-hover disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
