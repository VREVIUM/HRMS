import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../auth/AuthContext'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { checkIn, checkOut } from '../attendance/api'
import { formatMinutes, formatTime } from '../attendance/format'
import { formatDays, formatLeaveDate, formatLeaveDateTime } from '../leave/format'
import { fetchEmployeeDashboard } from './api'
import {
  EmptyState,
  ErrorCard,
  SectionCard,
  SkeletonCards,
  StatCard,
} from './DashboardCards'

const MONTH_LABELS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export function EmployeeDashboard() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ['dashboard', 'employee'],
    queryFn: fetchEmployeeDashboard,
    retry: false,
    staleTime: 0,
  })
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ['dashboard', 'employee'] })

  const checkInMutation = useMutation({
    mutationFn: () => checkIn({}),
    onSuccess: refresh,
  })
  const checkOutMutation = useMutation({
    mutationFn: () => checkOut({}),
    onSuccess: refresh,
  })

  if (query.isLoading) {
    return (
      <div className="max-w-6xl mx-auto space-y-4">
        <h1 className="text-2xl font-bold text-gray-900">My dashboard</h1>
        <SkeletonCards count={6} />
      </div>
    )
  }

  if (query.isError) {
    return (
      <div className="max-w-6xl mx-auto space-y-4">
        <h1 className="text-2xl font-bold text-gray-900">My dashboard</h1>
        <ErrorCard
          message="Unable to load your dashboard."
          onRetry={() => query.refetch()}
        />
      </div>
    )
  }

  const dashboard = query.data
  if (!dashboard) {
    return null
  }
  const canCheckIn = user?.permissions.includes('ATTENDANCE_CHECK_IN') ?? false
  const canCheckOutPermission =
    user?.permissions.includes('ATTENDANCE_CHECK_OUT') ?? false
  const actionError = checkInMutation.error ?? checkOutMutation.error
  const month = dashboard.monthAttendance

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">
          {dashboard.profile ? `Welcome, ${dashboard.profile.fullName}` : 'My dashboard'}
        </h1>
        <p className="text-gray-600 mt-1">Your shift, attendance, and leave at a glance.</p>
      </div>

      {dashboard.profile && (
        <SectionCard title="Profile">
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
            <div>
              <dt className="text-gray-500">Employee code</dt>
              <dd className="font-medium text-gray-900">
                {dashboard.profile.employeeCode}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Designation</dt>
              <dd className="font-medium text-gray-900">
                {dashboard.profile.designationName ?? '-'}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Department</dt>
              <dd className="font-medium text-gray-900">
                {dashboard.profile.departmentName ?? '-'}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Work location</dt>
              <dd className="font-medium text-gray-900">
                {dashboard.profile.workLocationName ?? '-'}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Employment status</dt>
              <dd className="font-medium text-gray-900">
                {dashboard.profile.employmentStatus}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Reporting manager</dt>
              <dd className="font-medium text-gray-900">
                {dashboard.profile.reportingManagerName ?? '-'}
              </dd>
            </div>
          </dl>
        </SectionCard>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {dashboard.todayShift && (
          <SectionCard title="Today's shift">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-semibold text-gray-900">
                {dashboard.todayShift.shiftName}
              </span>
              <span className="rounded bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
                {dashboard.todayShift.shiftCode}
              </span>
              {dashboard.todayShift.isOvernight && (
                <span className="rounded bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-800">
                  Overnight · ends next day
                </span>
              )}
            </div>
            <p className="mt-2 text-sm text-gray-600">
              {formatTime(dashboard.todayShift.startTime)} –{' '}
              {formatTime(dashboard.todayShift.endTime)}
            </p>
          </SectionCard>
        )}

        {dashboard.todayAttendance && (
          <SectionCard title="Today's attendance">
            <p className="text-sm text-gray-600">
              Status:{' '}
              <span className="font-medium text-gray-900">
                {dashboard.todayAttendance.status}
              </span>
            </p>
            <dl className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
              <div>
                <dt className="text-gray-500">Check in</dt>
                <dd className="font-medium text-gray-900">
                  {dashboard.todayAttendance.checkInAt
                    ? formatLeaveDateTime(dashboard.todayAttendance.checkInAt)
                    : '-'}
                </dd>
              </div>
              <div>
                <dt className="text-gray-500">Check out</dt>
                <dd className="font-medium text-gray-900">
                  {dashboard.todayAttendance.checkOutAt
                    ? formatLeaveDateTime(dashboard.todayAttendance.checkOutAt)
                    : '-'}
                </dd>
              </div>
              <div>
                <dt className="text-gray-500">Worked</dt>
                <dd className="font-medium text-gray-900">
                  {formatMinutes(dashboard.todayAttendance.workedMinutes)}
                </dd>
              </div>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              {dashboard.todayAttendance.canCheckIn && canCheckIn && (
                <button
                  type="button"
                  disabled={checkInMutation.isPending}
                  onClick={() => checkInMutation.mutate()}
                  className="px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700 disabled:opacity-60"
                >
                  Check in
                </button>
              )}
              {dashboard.todayAttendance.canCheckOut && canCheckOutPermission && (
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
            {actionError && (
              <p className="mt-3 text-sm text-red-700">
                {apiErrorMessage(actionError, 'Unable to update attendance.')}
              </p>
            )}
          </SectionCard>
        )}
      </div>

      {month && (
        <SectionCard
          title={`Month attendance · ${MONTH_LABELS[month.month - 1] ?? month.month} ${month.year}`}
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {[
              ['Present', month.presentDays],
              ['Half days', month.halfDays],
              ['Absent', month.absentDays],
              ['On leave', month.onLeaveDays],
              ['Weekly off', month.weeklyOffDays],
              ['Holiday', month.holidayDays],
              ['Not marked', month.notMarkedDays],
            ].map(([label, value]) => (
              <div key={label} className="rounded-md border border-gray-100 p-2">
                <p className="text-xs text-gray-500">{label}</p>
                <p className="text-lg font-semibold text-gray-900">{value}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-sm text-gray-600">
            Worked: {formatMinutes(month.totalWorkedMinutes)}
          </p>
        </SectionCard>
      )}

      {dashboard.leaveBalances && (
        <SectionCard title="Leave balances · current year">
          {dashboard.leaveBalances.length === 0 ? (
            <EmptyState message="No leave balances are configured for this year." />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {dashboard.leaveBalances.map((balance) => (
                <div
                  key={balance.leaveTypeId}
                  className="rounded-lg border border-gray-200 p-4"
                >
                  <p className="text-sm font-medium text-gray-900">
                    {balance.leaveTypeName ?? balance.leaveTypeCode ?? 'Leave'}
                  </p>
                  <p className="mt-1 text-2xl font-semibold text-gray-900">
                    {formatDays(balance.balanceDays)}
                  </p>
                  <p className="text-xs text-gray-500">
                    Used {formatDays(balance.usedDays)}
                    {balance.annualEntitlementDays !== null
                      ? ` of ${formatDays(balance.annualEntitlementDays)}`
                      : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      )}

      {dashboard.pendingLeaveRequests !== null && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <StatCard
            label="Pending leave requests"
            value={dashboard.pendingLeaveRequests}
            tone="warning"
          />
        </div>
      )}

      {dashboard.recentLeaveRequests && (
        <SectionCard title="Recent leave requests">
          {dashboard.recentLeaveRequests.length === 0 ? (
            <EmptyState message="You have no leave requests yet." />
          ) : (
            <ul className="divide-y divide-gray-100">
              {dashboard.recentLeaveRequests.map((request) => (
                <li
                  key={request.leaveRequestId}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <div>
                    <p className="text-sm font-medium text-gray-900">
                      {request.leaveTypeCode ?? 'Leave'} ·{' '}
                      {formatLeaveDate(request.startDate)} –{' '}
                      {formatLeaveDate(request.endDate)}
                    </p>
                    <p className="text-xs text-gray-500">
                      {formatDays(request.totalDays)} day(s) · applied{' '}
                      {formatLeaveDate(request.appliedAt)}
                    </p>
                  </div>
                  <span className="rounded-full bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700">
                    {request.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      )}
    </div>
  )
}
