import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import { RequirePermission } from '../../components/RequirePermission'
import {
  deleteShift,
  fetchShift,
  fetchShiftAssignments,
  updateShiftStatus,
} from './api'
import { DAY_OPTIONS, formatDate, formatShiftWindow } from './format'

function dayLabels(days: number[]): string {
  return days
    .map((day) => DAY_OPTIONS.find((option) => option.value === day)?.label)
    .filter((label): label is string => Boolean(label))
    .join(', ')
}

export function ShiftDetailPage() {
  const { shiftId = '' } = useParams<{ shiftId: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const canWrite = user?.permissions.includes('SHIFT_WRITE') ?? false
  const canReadAssignments =
    user?.permissions.includes('SHIFT_ASSIGNMENT_READ') ?? false
  const [actionError, setActionError] = useState<string | null>(null)

  const shiftQuery = useQuery({
    queryKey: ['shift', shiftId],
    queryFn: () => fetchShift(shiftId),
    enabled: Boolean(shiftId),
  })

  const assignmentsQuery = useQuery({
    queryKey: ['shift-assignments', shiftId],
    queryFn: () => fetchShiftAssignments(shiftId),
    enabled: Boolean(shiftId) && canReadAssignments,
  })

  const statusMutation = useMutation({
    mutationFn: (active: boolean) => updateShiftStatus(shiftId, active),
    onSuccess: (shift) => {
      queryClient.setQueryData(['shift', shiftId], shift)
      queryClient.invalidateQueries({ queryKey: ['shifts'] })
      setActionError(null)
    },
    onError: (error) => {
      setActionError(apiErrorMessage(error, 'Unable to update the shift status.'))
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => deleteShift(shiftId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shifts'] })
      navigate('/dashboard/shifts')
    },
    onError: (error) => {
      setActionError(apiErrorMessage(error, 'Unable to delete the shift.'))
    },
  })

  return (
    <RequirePermission permission="SHIFT_READ">
      <div className="max-w-5xl mx-auto space-y-4">
        <div>
          <Link to="/dashboard/shifts" className="text-sm text-primary-700 hover:underline">
            Back to shifts
          </Link>
        </div>

        {shiftQuery.isLoading && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 text-gray-600">
            Loading shift...
          </div>
        )}

        {shiftQuery.isError && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <p className="text-red-700 text-sm">Unable to load this shift.</p>
            <button
              type="button"
              onClick={() => shiftQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
            >
              Retry
            </button>
          </div>
        )}

        {shiftQuery.data && (
          <>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-bold text-gray-900">
                    {shiftQuery.data.shiftName}
                  </h1>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${
                      shiftQuery.data.active
                        ? 'bg-green-100 text-green-800'
                        : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {shiftQuery.data.active ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <p className="text-gray-600 mt-1 font-mono text-sm">
                  {shiftQuery.data.shiftCode}
                </p>
              </div>

              {canWrite && (
                <div className="flex flex-wrap gap-2">
                  <Link
                    to={`/dashboard/shifts/${shiftId}/edit`}
                    className="px-3 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
                  >
                    Edit shift
                  </Link>
                  <button
                    type="button"
                    disabled={statusMutation.isPending}
                    onClick={() => statusMutation.mutate(!shiftQuery.data.active)}
                    className="px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50"
                  >
                    {shiftQuery.data.active ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    disabled={deleteMutation.isPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          'Delete this shift? Shifts with assignment history cannot be deleted.'
                        )
                      ) {
                        deleteMutation.mutate()
                      }
                    }}
                    className="px-3 py-2 text-sm font-medium text-red-700 bg-red-50 rounded-md hover:bg-red-100 disabled:opacity-50"
                  >
                    Delete shift
                  </button>
                </div>
              )}
            </div>

            {actionError && (
              <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-md">
                <p className="text-red-800 text-sm">{actionError}</p>
              </div>
            )}

            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <dl className="grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                    Timing
                  </dt>
                  <dd className="mt-1 text-sm text-gray-900">
                    {formatShiftWindow(shiftQuery.data)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                    Working days
                  </dt>
                  <dd className="mt-1 text-sm text-gray-900">
                    {dayLabels(shiftQuery.data.workingDays)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                    Weekly off
                  </dt>
                  <dd className="mt-1 text-sm text-gray-900">
                    {shiftQuery.data.weeklyOffSummary || '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                    Applicable work location
                  </dt>
                  <dd className="mt-1 text-sm text-gray-900">
                    {shiftQuery.data.applicableWorkLocationName ?? 'All work locations'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                    Break / grace
                  </dt>
                  <dd className="mt-1 text-sm text-gray-900">
                    {shiftQuery.data.breakDurationMinutes} min break,{' '}
                    {shiftQuery.data.gracePeriodMinutes} min grace
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                    Description
                  </dt>
                  <dd className="mt-1 text-sm text-gray-900">
                    {shiftQuery.data.description || 'No description provided.'}
                  </dd>
                </div>
              </dl>
            </div>

            {canReadAssignments && (
              <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 space-y-3">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">Assignments</h2>
                  <p className="text-sm text-gray-600">
                    Employees currently or previously assigned to this shift.
                  </p>
                  {shiftQuery.data.applicableWorkLocationName && (
                    <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-sm text-amber-800">
                      This shift applies only to{' '}
                      {shiftQuery.data.applicableWorkLocationName}. Employees at other
                      work locations will be rejected.
                    </p>
                  )}
                </div>

                {assignmentsQuery.isLoading && (
                  <p className="text-sm text-gray-600">Loading assignments...</p>
                )}

                {assignmentsQuery.isError && (
                  <div>
                    <p className="text-red-700 text-sm">Unable to load assignments.</p>
                    <button
                      type="button"
                      onClick={() => assignmentsQuery.refetch()}
                      className="mt-2 px-3 py-1.5 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {assignmentsQuery.isSuccess && assignmentsQuery.data.length === 0 && (
                  <p className="text-sm text-gray-600">
                    No employees are assigned to this shift.
                  </p>
                )}

                {assignmentsQuery.isSuccess && assignmentsQuery.data.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
                        <tr>
                          {['Employee', 'Effective from', 'Effective to', 'Reason'].map(
                            (header) => (
                              <th
                                key={header}
                                scope="col"
                                className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-gray-500"
                              >
                                {header}
                              </th>
                            )
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {assignmentsQuery.data.map((assignment) => (
                          <tr key={assignment.shiftAssignmentId}>
                            <td className="px-3 py-2 text-sm text-gray-900">
                              {assignment.employeeName ?? '-'}
                              {assignment.employeeCode && (
                                <span className="ml-2 font-mono text-xs text-gray-500">
                                  {assignment.employeeCode}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-sm text-gray-700">
                              {formatDate(assignment.effectiveFrom)}
                            </td>
                            <td className="px-3 py-2 text-sm text-gray-700">
                              {assignment.effectiveTo
                                ? formatDate(assignment.effectiveTo)
                                : 'Open'}
                            </td>
                            <td className="px-3 py-2 text-sm text-gray-700">
                              {assignment.changeReason || '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </RequirePermission>
  )
}
