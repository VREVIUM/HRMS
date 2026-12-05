import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import { RequirePermission } from '../../components/RequirePermission'
import { checkIn, checkOut, fetchMyAttendance } from './api'
import {
  currentMonthValue,
  formatDate,
  formatMinutes,
  formatTime,
  monthRange,
  statusClass,
  statusLabel,
} from './format'

export function MyAttendancePage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [month, setMonth] = useState(currentMonthValue)
  const [actionError, setActionError] = useState<string | null>(null)
  const range = monthRange(month)

  const canCheckIn = user?.permissions.includes('ATTENDANCE_CHECK_IN') ?? false
  const canCheckOut = user?.permissions.includes('ATTENDANCE_CHECK_OUT') ?? false

  const attendanceQuery = useQuery({
    queryKey: ['my-attendance', range.from, range.to],
    queryFn: () => fetchMyAttendance(range),
    retry: false,
  })

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['my-attendance'] })
  }

  const checkInMutation = useMutation({
    mutationFn: () => checkIn({}),
    onSuccess: () => {
      setActionError(null)
      invalidate()
    },
    onError: (error) => {
      setActionError(apiErrorMessage(error, 'Unable to check in.'))
    },
  })

  const checkOutMutation = useMutation({
    mutationFn: () => checkOut({}),
    onSuccess: () => {
      setActionError(null)
      invalidate()
    },
    onError: (error) => {
      setActionError(apiErrorMessage(error, 'Unable to check out.'))
    },
  })

  const records = attendanceQuery.data?.records ?? []
  const summary = attendanceQuery.data?.summary
  const openRecord = records.find((record) => record.checkInAt && !record.checkOutAt)

  return (
    <RequirePermission permission="ATTENDANCE_SELF_READ">
      <div className="max-w-6xl mx-auto space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">My Attendance</h1>
            <p className="text-gray-600 mt-1">
              Check in, check out, and review your monthly attendance.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="block text-sm font-medium text-gray-700">
              Month
              <input
                type="month"
                value={month}
                onChange={(event) => setMonth(event.target.value)}
                className="mt-1 block rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm"
              />
            </label>
            {canCheckIn && !openRecord && (
              <button
                type="button"
                disabled={checkInMutation.isPending}
                onClick={() => checkInMutation.mutate()}
                className="px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700 disabled:opacity-60"
              >
                Check in
              </button>
            )}
            {canCheckOut && openRecord && (
              <button
                type="button"
                disabled={checkOutMutation.isPending}
                onClick={() => checkOutMutation.mutate()}
                className="px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700 disabled:opacity-60"
              >
                Check out
              </button>
            )}
          </div>
        </div>

        {actionError && (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {actionError}
          </div>
        )}

        {attendanceQuery.isLoading && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 text-gray-600">
            Loading your attendance...
          </div>
        )}

        {attendanceQuery.isError && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <p className="text-red-700 text-sm">Unable to load your attendance.</p>
            <button
              type="button"
              onClick={() => attendanceQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
            >
              Retry
            </button>
          </div>
        )}

        {attendanceQuery.data && summary && (
          <>
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
              <p className="text-sm text-gray-600">
                <span className="font-medium text-gray-900">
                  {attendanceQuery.data.employeeName}
                </span>{' '}
                <span className="font-mono text-xs">{attendanceQuery.data.employeeCode}</span>
              </p>
              <p className="text-xs text-gray-500 mt-1">
                {formatDate(attendanceQuery.data.from)} to{' '}
                {formatDate(attendanceQuery.data.to)}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { label: 'Present', value: summary.presentDays },
                { label: 'Work from home', value: summary.workFromHomeDays },
                { label: 'Half days', value: summary.halfDays },
                { label: 'Absent', value: summary.absentDays },
                { label: 'On leave', value: summary.onLeaveDays },
                { label: 'Worked', value: formatMinutes(summary.totalWorkedMinutes) },
              ].map((card) => (
                <div
                  key={card.label}
                  className="bg-white rounded-lg shadow-sm border border-gray-200 p-4"
                >
                  <p className="text-xs uppercase tracking-wider text-gray-500">
                    {card.label}
                  </p>
                  <p className="mt-1 text-xl font-semibold text-gray-900">{card.value}</p>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-gray-900">Attendance records</h2>
                <Link
                  to="/dashboard/attendance/regularization"
                  className="text-sm text-primary-700 hover:underline"
                >
                  Request regularization
                </Link>
              </div>
              {records.length === 0 ? (
                <div className="p-6 text-center text-sm text-gray-600">
                  No attendance records for this month yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        {[
                          'Date',
                          'Status',
                          'Check in',
                          'Check out',
                          'Worked',
                          'Late / early',
                          'Remarks',
                        ].map((header) => (
                          <th
                            key={header}
                            scope="col"
                            className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500"
                          >
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {records.map((record) => (
                        <tr key={record.attendanceId}>
                          <td className="px-4 py-3 text-sm text-gray-900">
                            {formatDate(record.attendanceDate)}
                          </td>
                          <td className="px-4 py-3 text-sm">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${statusClass(
                                record.status
                              )}`}
                            >
                              {statusLabel(record.status)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-700">
                            {formatTime(record.checkInAt)}
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-700">
                            {formatTime(record.checkOutAt)}
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-700">
                            {formatMinutes(record.workedMinutes)}
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-700">
                            {record.lateMinutes}m / {record.earlyDepartureMinutes}m
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-600">
                            {record.remarks || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </RequirePermission>
  )
}
