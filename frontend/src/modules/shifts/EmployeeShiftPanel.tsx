import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import {
  assignShift,
  endShiftAssignment,
  fetchEmployeeCurrentShift,
  fetchEmployeeShiftAssignments,
  fetchShifts,
} from './api'
import { formatDate, formatShiftWindow, todayIsoDate } from './format'

interface EmployeeShiftPanelProps {
  employeeId: string
  employeeWorkLocationId?: string | null
  employeeWorkLocationName?: string | null
}

const cardClasses = 'bg-white rounded-lg shadow-sm border border-gray-200 p-6 space-y-4'
const inputClasses =
  'mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500'

export function EmployeeShiftPanel({ employeeId, employeeWorkLocationId, employeeWorkLocationName }: EmployeeShiftPanelProps) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const canWrite = user?.permissions.includes('SHIFT_ASSIGNMENT_WRITE') ?? false

  const [shiftId, setShiftId] = useState('')
  const [effectiveFrom, setEffectiveFrom] = useState(todayIsoDate())
  const [effectiveTo, setEffectiveTo] = useState('')
  const [changeReason, setChangeReason] = useState('')
  const [endDate, setEndDate] = useState(todayIsoDate())
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const currentQuery = useQuery({
    queryKey: ['employee-current-shift', employeeId],
    queryFn: () => fetchEmployeeCurrentShift(employeeId),
    enabled: Boolean(employeeId),
  })

  const historyQuery = useQuery({
    queryKey: ['employee-shift-assignments', employeeId],
    queryFn: () => fetchEmployeeShiftAssignments(employeeId),
    enabled: Boolean(employeeId),
  })

  const shiftOptionsQuery = useQuery({
    queryKey: ['shifts', 'assignment-options'],
    queryFn: () => fetchShifts({ page: 0, size: 100, active: true }),
    enabled: canWrite,
  })

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['employee-current-shift', employeeId] })
    queryClient.invalidateQueries({ queryKey: ['employee-shift-assignments', employeeId] })
  }

  const assignMutation = useMutation({
    mutationFn: () =>
      assignShift(employeeId, {
        shiftId,
        effectiveFrom,
        effectiveTo: effectiveTo || null,
        changeReason: changeReason.trim() || null,
      }),
    onSuccess: (assignment) => {
      refresh()
      setMessage(`Assigned ${assignment.shiftName ?? 'shift'} from ${assignment.effectiveFrom}.`)
      setError(null)
      setShiftId('')
      setEffectiveTo('')
      setChangeReason('')
    },
    onError: (mutationError) => {
      setMessage(null)
      setError(apiErrorMessage(mutationError, 'Unable to assign the shift.'))
    },
  })

  const endMutation = useMutation({
    mutationFn: () => {
      if (!currentQuery.data) {
        throw new Error('No current assignment')
      }
      return endShiftAssignment(employeeId, currentQuery.data.shiftAssignmentId, endDate)
    },
    onSuccess: () => {
      refresh()
      setMessage('The current shift assignment has been ended.')
      setError(null)
    },
    onError: (mutationError) => {
      setMessage(null)
      setError(apiErrorMessage(mutationError, 'Unable to end the shift assignment.'))
    },
  })

  const handleAssign = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!shiftId) {
      setError('Select a shift to assign.')
      return
    }
    assignMutation.mutate()
  }

  const current = currentQuery.data ?? null
  const selectedShift = shiftOptionsQuery.data?.content.find(
    (shift) => shift.shiftId === shiftId
  )
  const selectedShiftMismatch =
    Boolean(selectedShift?.applicableWorkLocationId) &&
    selectedShift?.applicableWorkLocationId !== (employeeWorkLocationId ?? '')

  return (
    <div className={cardClasses}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Shift</h2>
          <p className="text-sm text-gray-600">
            Current schedule and assignment history for this employee.
          </p>
        </div>
      </div>

      {message && (
        <div role="status" className="p-3 bg-green-50 border border-green-200 rounded-md">
          <p className="text-green-800 text-sm">{message}</p>
        </div>
      )}
      {error && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-md">
          <p className="text-red-800 text-sm">{error}</p>
        </div>
      )}

      {currentQuery.isLoading && <p className="text-sm text-gray-600">Loading current shift...</p>}

      {currentQuery.isError && (
        <div>
          <p className="text-red-700 text-sm">Unable to load the current shift.</p>
          <button
            type="button"
            onClick={() => currentQuery.refetch()}
            className="mt-2 px-3 py-1.5 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
          >
            Retry
          </button>
        </div>
      )}

      {currentQuery.isSuccess && !current && (
        <div className="rounded-md border border-dashed border-gray-300 p-4">
          <p className="text-sm text-gray-600">No shift is currently effective.</p>
        </div>
      )}

      {current && (
        <div className="rounded-md border border-primary-200 bg-primary-50 p-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-base font-semibold text-gray-900">
                {current.shiftName ?? 'Shift'}
                {current.shiftCode && (
                  <span className="ml-2 font-mono text-xs text-gray-600">
                    {current.shiftCode}
                  </span>
                )}
              </p>
              <p className="text-sm text-gray-700">{formatShiftWindow(current)}</p>
            </div>
            <p className="text-sm text-gray-700">
              {formatDate(current.effectiveFrom)} -{' '}
              {current.effectiveTo ? formatDate(current.effectiveTo) : 'Open'}
            </p>
          </div>
          {current.isOvernight && (
            <p className="mt-2 text-xs text-gray-700">
              Ends next day{current.endsAtLocal ? ` at ${current.endsAtLocal.slice(11, 16)}` : ''}.
            </p>
          )}
        </div>
      )}

      {canWrite && (
        <div className="grid gap-4 lg:grid-cols-2">
          <form onSubmit={handleAssign} className="space-y-3 border-t border-gray-200 pt-4">
            <h3 className="text-sm font-semibold text-gray-900">Assign a shift</h3>
            <label className="block text-sm font-medium text-gray-700">
              Shift
              <select
                value={shiftId}
                onChange={(event) => setShiftId(event.target.value)}
                className={inputClasses}
              >
                <option value="">Select a shift</option>
                {(shiftOptionsQuery.data?.content ?? []).map((shift) => (
                  <option key={shift.shiftId} value={shift.shiftId}>
                    {shift.shiftCode} - {shift.shiftName}
                  </option>
                ))}
              </select>
            </label>
            {selectedShiftMismatch && (
              <p
                role="status"
                className="rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800"
              >
                This shift applies to {selectedShift?.applicableWorkLocationName}.
                {employeeWorkLocationName
                  ? ` This employee is at ${employeeWorkLocationName}.`
                  : ' This employee has no work location.'}{' '}
                The assignment will be rejected.
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium text-gray-700">
                Effective from
                <input
                  type="date"
                  value={effectiveFrom}
                  onChange={(event) => setEffectiveFrom(event.target.value)}
                  className={inputClasses}
                  required
                />
              </label>
              <label className="block text-sm font-medium text-gray-700">
                Effective to (optional)
                <input
                  type="date"
                  value={effectiveTo}
                  onChange={(event) => setEffectiveTo(event.target.value)}
                  className={inputClasses}
                />
              </label>
            </div>
            <label className="block text-sm font-medium text-gray-700">
              Reason (optional)
              <input
                type="text"
                value={changeReason}
                maxLength={500}
                onChange={(event) => setChangeReason(event.target.value)}
                className={inputClasses}
                placeholder="Shift rotation, promotion..."
              />
            </label>
            <button
              type="submit"
              disabled={assignMutation.isPending || shiftOptionsQuery.isLoading}
              className="px-3 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700 disabled:opacity-50"
            >
              Assign shift
            </button>
          </form>

          <div className="space-y-3 border-t border-gray-200 pt-4">
            <h3 className="text-sm font-semibold text-gray-900">End current assignment</h3>
            {current ? (
              <>
                <label className="block text-sm font-medium text-gray-700">
                  Effective to
                  <input
                    type="date"
                    value={endDate}
                    onChange={(event) => setEndDate(event.target.value)}
                    className={inputClasses}
                    required
                  />
                </label>
                <button
                  type="button"
                  disabled={endMutation.isPending}
                  onClick={() => endMutation.mutate()}
                  className="px-3 py-2 text-sm font-medium text-red-700 bg-red-50 rounded-md hover:bg-red-100 disabled:opacity-50"
                >
                  End assignment
                </button>
              </>
            ) : (
              <p className="text-sm text-gray-600">
                There is no active assignment to end.
              </p>
            )}
          </div>
        </div>
      )}

      <div className="border-t border-gray-200 pt-4">
        <h3 className="text-sm font-semibold text-gray-900">Assignment history</h3>
        {historyQuery.isLoading && (
          <p className="mt-2 text-sm text-gray-600">Loading history...</p>
        )}
        {historyQuery.isError && (
          <div className="mt-2">
            <p className="text-red-700 text-sm">Unable to load assignment history.</p>
            <button
              type="button"
              onClick={() => historyQuery.refetch()}
              className="mt-2 px-3 py-1.5 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
            >
              Retry
            </button>
          </div>
        )}
        {historyQuery.isSuccess && historyQuery.data.length === 0 && (
          <p className="mt-2 text-sm text-gray-600">No shift assignments recorded.</p>
        )}
        {historyQuery.isSuccess && historyQuery.data.length > 0 && (
          <div className="mt-2 overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  {['Shift', 'From', 'To', 'Reason'].map((header) => (
                    <th
                      key={header}
                      scope="col"
                      className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-gray-500"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {historyQuery.data.map((assignment) => (
                  <tr key={assignment.shiftAssignmentId}>
                    <td className="px-3 py-2 text-sm text-gray-900">
                      {assignment.shiftName ?? '-'}
                    </td>
                    <td className="px-3 py-2 text-sm text-gray-700">
                      {formatDate(assignment.effectiveFrom)}
                    </td>
                    <td className="px-3 py-2 text-sm text-gray-700">
                      {assignment.effectiveTo ? formatDate(assignment.effectiveTo) : 'Open'}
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
    </div>
  )
}
