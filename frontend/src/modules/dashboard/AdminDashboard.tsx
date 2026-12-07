import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { fetchAdminDashboard } from './api'
import {
  EmptyState,
  ErrorCard,
  SectionCard,
  SkeletonCards,
  StatCard,
} from './DashboardCards'
import { formatLeaveDate, formatLeaveDateTime } from '../leave/format'

const ATTENDANCE_CHIPS = [
  { key: 'present', label: 'Present', className: 'bg-green-100 text-green-800' },
  { key: 'absent', label: 'Absent', className: 'bg-red-100 text-red-800' },
  { key: 'onLeave', label: 'On leave', className: 'bg-amber-100 text-amber-800' },
  { key: 'weeklyOff', label: 'Weekly off', className: 'bg-surface-muted text-text-secondary' },
  { key: 'holiday', label: 'Holiday', className: 'bg-blue-100 text-blue-800' },
  { key: 'notMarked', label: 'Not marked', className: 'bg-slate-100 text-slate-700' },
] as const

export function AdminDashboard() {
  const { user } = useAuth()
  const welcome = `Welcome, ${user?.fullName ?? 'there'}`
  const query = useQuery({
    queryKey: ['dashboard', 'admin'],
    queryFn: fetchAdminDashboard,
    retry: false,
    staleTime: 0,
  })

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-text-primary">{welcome}</h1>
        <SkeletonCards count={8} />
      </div>
    )
  }

  if (query.isError) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-text-primary">{welcome}</h1>
        <ErrorCard
          message="Unable to load the dashboard."
          onRetry={() => query.refetch()}
        />
      </div>
    )
  }

  const dashboard = query.data
  if (!dashboard) {
    return null
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-text-primary">{welcome}</h1>
        <p className="text-text-secondary mt-1">Today at a glance across your organisation.</p>
      </div>

      {dashboard.employees && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total employees" value={dashboard.employees.totalEmployees} />
          <StatCard
            label="Active"
            value={dashboard.employees.activeEmployees}
            tone="positive"
          />
          <StatCard label="Inactive" value={dashboard.employees.inactiveEmployees} />
          <StatCard
            label="On notice"
            value={dashboard.employees.onNoticeEmployees}
            tone="warning"
          />
          <StatCard
            label="Former employees"
            value={dashboard.employees.terminatedEmployees}
          />
        </div>
      )}

      {dashboard.attendanceToday && (
        <SectionCard
          title={`Attendance today · ${formatLeaveDate(dashboard.attendanceToday.date)}`}
        >
          <div className="flex flex-wrap gap-2">
            {ATTENDANCE_CHIPS.map((chip) => (
              <span
                key={chip.key}
                className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ${chip.className}`}
              >
                {chip.label}
                <span className="font-semibold">
                  {dashboard.attendanceToday?.[chip.key] ?? 0}
                </span>
              </span>
            ))}
          </div>
        </SectionCard>
      )}

      {(dashboard.leave || dashboard.pendingRegularizations !== null) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {dashboard.leave && (
            <>
              <StatCard
                label="Pending leave approvals"
                value={dashboard.leave.pendingApprovals}
                tone="warning"
              />
              <StatCard
                label="Approved leave this month"
                value={dashboard.leave.approvedThisMonth}
              />
              <StatCard
                label="Employees on leave today"
                value={dashboard.leave.employeesOnLeaveToday}
              />
            </>
          )}
          {dashboard.pendingRegularizations !== null && (
            <StatCard
              label="Pending regularizations"
              value={dashboard.pendingRegularizations}
              tone="warning"
            />
          )}
        </div>
      )}

      {(dashboard.leave || dashboard.pendingRegularizations !== null) && (
        <div className="flex flex-wrap gap-3">
          {/* API-002: each link is gated on its own section. A null section
              means "not permitted", so it must not render a dead link. */}
          {dashboard.leave && (
            <Link
              to="/dashboard/leave/approvals"
              className="text-sm font-medium text-brand-blue hover:underline"
            >
              Review leave approvals
            </Link>
          )}
          {dashboard.pendingRegularizations !== null && (
            <Link
              to="/dashboard/attendance/regularization/review"
              className="text-sm font-medium text-brand-blue hover:underline"
            >
              Review regularizations
            </Link>
          )}
        </div>
      )}

      {dashboard.upcomingHolidays && (
        <SectionCard title="Upcoming holidays · next 30 days">
          {dashboard.upcomingHolidays.length === 0 ? (
            <EmptyState message="No holidays scheduled in the next 30 days." />
          ) : (
            <ul className="divide-y divide-border-subtle">
              {dashboard.upcomingHolidays.map((holiday) => (
                <li
                  key={`${holiday.holidayDate}-${holiday.holidayName}`}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <span className="text-sm font-medium text-text-primary">
                    {holiday.holidayName}
                  </span>
                  <span className="text-sm text-text-secondary">
                    {formatLeaveDate(holiday.holidayDate)}
                    {holiday.applicableWorkLocationName
                      ? ` · ${holiday.applicableWorkLocationName}`
                      : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      )}

      {dashboard.recentActivity && (
        <SectionCard title="Recent activity">
          {dashboard.recentActivity.length === 0 ? (
            <EmptyState message="No recent activity yet." />
          ) : (
            <ol className="space-y-3">
              {dashboard.recentActivity.map((activity) => (
                <li
                  key={`${activity.eventType}-${activity.referenceId}-${activity.occurredAt}`}
                  className="flex gap-3"
                >
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-blue" />
                  <div>
                    <p className="text-sm text-text-primary">{activity.summary}</p>
                    <p className="text-xs text-text-muted">
                      {formatLeaveDateTime(activity.occurredAt)}
                      {activity.actorName ? ` · ${activity.actorName}` : ''}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </SectionCard>
      )}
    </div>
  )
}
