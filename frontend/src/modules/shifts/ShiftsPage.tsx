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
        active ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'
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
          <h1 className="text-2xl font-bold text-gray-900">Shifts</h1>
          <p className="text-gray-600 mt-1">
            Define working hours and weekly patterns used for employee scheduling.
          </p>
        </div>
        {canWrite && (
          <Link
            to="/dashboard/shifts/new"
            className="inline-flex items-center justify-center px-3 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
          >
            New shift
          </Link>
        )}
      </div>

      <form
        onSubmit={handleSearch}
        className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <label className="block text-sm font-medium text-gray-700 flex-1">
          Search
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by code or name"
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </label>
        <label className="block text-sm font-medium text-gray-700 sm:w-44">
          Status
          <select
            value={activeFilter}
            onChange={(event) =>
              handleActiveFilter(event.target.value as 'all' | 'true' | 'false')
            }
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm"
          >
            <option value="all">All shifts</option>
            <option value="true">Active only</option>
            <option value="false">Inactive only</option>
          </select>
        </label>
        <label className="block text-sm font-medium text-gray-700 sm:w-52">
          Work location
          <select
            value={locationFilter}
            onChange={(event) => {
              setLocationFilter(event.target.value)
              setPage(0)
            }}
            disabled={!canReadLocations}
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm"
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
          className="px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
        >
          Apply
        </button>
      </form>

      {shiftsQuery.isLoading && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 text-gray-600">
          Loading shifts...
        </div>
      )}

      {shiftsQuery.isError && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <p className="text-red-700 text-sm">Unable to load shifts.</p>
          <button
            type="button"
            onClick={() => shiftsQuery.refetch()}
            className="mt-3 px-3 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
          >
            Retry
          </button>
        </div>
      )}

      {shiftsQuery.isSuccess && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
          {shifts.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-gray-600">No shifts found.</p>
              {canWrite && (
                <Link
                  to="/dashboard/shifts/new"
                  className="mt-3 inline-flex items-center justify-center px-3 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
                >
                  Create the first shift
                </Link>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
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
                          className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500"
                        >
                          {header}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {shifts.map((shift: Shift) => (
                    <tr key={shift.shiftId}>
                      <td className="px-4 py-3 text-sm font-mono text-gray-700">
                        {shift.shiftCode}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-900">{shift.shiftName}</td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {shift.applicableWorkLocationName ?? 'All locations'}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {formatShiftWindow(shift)}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {dayLabels(shift.workingDays)}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {shift.weeklyOffSummary || '-'}
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <StatusBadge active={shift.active} />
                      </td>
                      <td className="px-4 py-3 text-right text-sm">
                        <Link
                          to={`/dashboard/shifts/${shift.shiftId}`}
                          className="text-primary-700 hover:underline"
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
            <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200">
              <p className="text-sm text-gray-600">
                Page {page + 1} of {totalPages}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page === 0}
                  onClick={() => setPage((current) => Math.max(current - 1, 0))}
                  className="px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page + 1 >= totalPages}
                  onClick={() => setPage((current) => current + 1)}
                  className="px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50"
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
