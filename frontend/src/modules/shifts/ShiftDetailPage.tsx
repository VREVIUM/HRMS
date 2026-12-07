import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import { RequirePermission } from '../../components/RequirePermission'
import { useConfirm } from '../../components/ui/useConfirm'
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
  const { confirm, dialog } = useConfirm()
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
          <Link to="/dashboard/shifts" className="text-sm text-brand-blue hover:underline">
            Back to shifts
          </Link>
        </div>

        {shiftQuery.isLoading && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 text-text-secondary">
            Loading shift...
          </div>
        )}

        {shiftQuery.isError && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
            <p className="text-red-700 text-sm">Unable to load this shift.</p>
            <button
              type="button"
              onClick={() => shiftQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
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
                  <h1 className="text-2xl font-semibold text-text-primary">
                    {shiftQuery.data.shiftName}
                  </h1>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${
                      shiftQuery.data.active
                        ? 'bg-green-100 text-green-800'
                        : 'bg-surface-muted text-text-secondary'
                    }`}
                  >
                    {shiftQuery.data.active ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <p className="text-text-secondary mt-1 font-mono text-sm">
                  {shiftQuery.data.shiftCode}
                </p>
              </div>

              {canWrite && (
                <div className="flex flex-wrap gap-2">
                  <Link
                    to={`/dashboard/shifts/${shiftId}/edit`}
                    className="px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
                  >
                    Edit shift
                  </Link>
                  <button
                    type="button"
                    disabled={statusMutation.isPending}
                    onClick={() => statusMutation.mutate(!shiftQuery.data.active)}
                    className="px-3 py-2 text-sm font-medium text-text-secondary bg-white border border-border-default rounded-lg hover:bg-surface-hover disabled:opacity-50"
                  >
                    {shiftQuery.data.active ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    disabled={deleteMutation.isPending}
                    onClick={async () => {
                      const confirmed = await confirm({
                        title: 'Delete shift?',
                        description:
                          'Shifts with assignment history cannot be deleted; deactivate them instead.',
                        confirmLabel: 'Delete shift',
                        tone: 'destructive',
                      })
                      if (confirmed) {
                        deleteMutation.mutate()
                      }
                    }}
                    className="px-3 py-2 text-sm font-medium text-red-700 bg-red-50 rounded-lg hover:bg-red-100 disabled:opacity-50"
                  >
                    Delete shift
                  </button>
                  {dialog}
                </div>
              )}
            </div>

            {actionError && (
              <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg">
                <p className="text-red-800 text-sm">{actionError}</p>
              </div>
            )}

            <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
              <dl className="grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                    Timing
                  </dt>
                  <dd className="mt-1 text-sm text-text-primary">
                    {formatShiftWindow(shiftQuery.data)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                    Working days
                  </dt>
                  <dd className="mt-1 text-sm text-text-primary">
                    {dayLabels(shiftQuery.data.workingDays)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                    Weekly off
                  </dt>
                  <dd className="mt-1 text-sm text-text-primary">
                    {shiftQuery.data.weeklyOffSummary || '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                    Applicable work location
                  </dt>
                  <dd className="mt-1 text-sm text-text-primary">
                    {shiftQuery.data.applicableWorkLocationName ?? 'All work locations'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                    Break / grace
                  </dt>
                  <dd className="mt-1 text-sm text-text-primary">
                    {shiftQuery.data.breakDurationMinutes} min break,{' '}
                    {shiftQuery.data.gracePeriodMinutes} min grace
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                    Description
                  </dt>
                  <dd className="mt-1 text-sm text-text-primary">
                    {shiftQuery.data.description || 'No description provided.'}
                  </dd>
                </div>
              </dl>
            </div>

            {canReadAssignments && (
              <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 space-y-3">
                <div>
                  <h2 className="text-lg font-semibold text-text-primary">Assignments</h2>
                  <p className="text-sm text-text-secondary">
                    Employees currently or previously assigned to this shift.
                  </p>
                  {shiftQuery.data.applicableWorkLocationName && (
                    <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-sm text-amber-800">
                      This shift applies only to{' '}
                      {shiftQuery.data.applicableWorkLocationName}. Employees at other
                      work locations will be rejected.
                    </p>
                  )}
                </div>

                {assignmentsQuery.isLoading && (
                  <p className="text-sm text-text-secondary">Loading assignments...</p>
                )}

                {assignmentsQuery.isError && (
                  <div>
                    <p className="text-red-700 text-sm">Unable to load assignments.</p>
                    <button
                      type="button"
                      onClick={() => assignmentsQuery.refetch()}
                      className="mt-2 px-3 py-1.5 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {assignmentsQuery.isSuccess && assignmentsQuery.data.length === 0 && (
                  <p className="text-sm text-text-secondary">
                    No employees are assigned to this shift.
                  </p>
                )}

                {assignmentsQuery.isSuccess && assignmentsQuery.data.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-border-default">
                      <thead className="bg-surface-bg">
                        <tr>
                          {['Employee', 'Effective from', 'Effective to', 'Reason'].map(
                            (header) => (
                              <th
                                key={header}
                                scope="col"
                                className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-text-muted"
                              >
                                {header}
                              </th>
                            )
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {assignmentsQuery.data.map((assignment) => (
                          <tr key={assignment.shiftAssignmentId}>
                            <td className="px-3 py-2 text-sm text-text-primary">
                              {assignment.employeeName ?? '-'}
                              {assignment.employeeCode && (
                                <span className="ml-2 font-mono text-xs text-text-muted">
                                  {assignment.employeeCode}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-sm text-text-secondary">
                              {formatDate(assignment.effectiveFrom)}
                            </td>
                            <td className="px-3 py-2 text-sm text-text-secondary">
                              {assignment.effectiveTo
                                ? formatDate(assignment.effectiveTo)
                                : 'Open'}
                            </td>
                            <td className="px-3 py-2 text-sm text-text-secondary">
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
