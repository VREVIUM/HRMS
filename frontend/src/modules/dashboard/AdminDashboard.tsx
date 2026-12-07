import { useQuery } from '@tanstack/react-query'
import { RotateCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { SkeletonCards } from '../../components/ui/Skeleton'
import { StatCard } from '../../components/ui/StatCard'
import { formatLeaveDate, formatLeaveDateTime } from '../leave/format'
import { fetchAdminDashboard } from './api'
import { AttendanceBreakdown } from './components/AttendanceBreakdown'
import { AttendanceTrendChart } from './components/AttendanceTrendChart'
import { DashboardError } from './components/DashboardError'
import { LeaveByTypeChart } from './components/LeaveByTypeChart'
import { SetupChecklist } from './components/SetupChecklist'
import type { RecentActivity } from './types'

const ACTIVITY_VERBS: Record<string, string> = {
  EMPLOYEE_CREATED: 'created an employee record',
  EMPLOYEE_UPDATED: 'updated an employee record',
  EMPLOYEE_DEACTIVATED: 'deactivated an employee record',
  EMPLOYEE_ACTIVATED: 'reactivated an employee record',
  EMPLOYEE_DELETED: 'deleted an employee record',
  LEAVE_APPLIED: 'submitted a leave request',
  LEAVE_APPROVED: 'approved a leave request',
  LEAVE_REJECTED: 'rejected a leave request',
  LEAVE_CANCELLED: 'cancelled a leave request',
  TENANT_CREATED: 'created the workspace',
}

function activityText(activity: RecentActivity): string {
  const verb = ACTIVITY_VERBS[activity.eventType]
  if (!verb) {
    return activity.summary
  }
  return activity.actorName ? `${activity.actorName} ${verb}` : `A user ${verb}`
}

function activityLink(activity: RecentActivity): string | null {
  if (!activity.referenceId) {
    return null
  }
  switch (activity.referenceType) {
    case 'EMPLOYEE':
      return `/dashboard/employees/${activity.referenceId}`
    case 'ATTENDANCE':
      return `/dashboard/attendance/records/${activity.referenceId}`
    case 'LEAVE_REQUEST':
      return '/dashboard/leave/approvals'
    default:
      return null
  }
}

export function AdminDashboard() {
  const { user } = useAuth()
  const query = useQuery({
    queryKey: ['dashboard', 'admin'],
    queryFn: fetchAdminDashboard,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  })

  const lastUpdated = query.dataUpdatedAt
    ? new Date(query.dataUpdatedAt).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null
  const canReadAuditLog = user?.permissions.includes('AUDIT_LOG_READ') ?? false

  const header = (
    <PageHeader
      title={`Welcome, ${user?.fullName ?? 'there'}`}
      description="Today at a glance across your organisation."
      meta={
        <>
          {lastUpdated ? `As of ${lastUpdated}` : 'Loading…'}
          {query.data?.attendanceToday
            ? ` · ${formatLeaveDate(query.data.attendanceToday.date)}`
            : ''}
        </>
      }
      actions={
        <Button
          variant="secondary"
          size="sm"
          onClick={() => query.refetch()}
          loading={query.isFetching}
        >
          <RotateCw className="h-4 w-4" aria-hidden="true" />
          Refresh
        </Button>
      }
    />
  )

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        {header}
        <SkeletonCards count={8} />
      </div>
    )
  }

  if (query.isError) {
    return (
      <div className="space-y-4">
        {header}
        <DashboardError
          error={query.error}
          fallback="Unable to load the dashboard."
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
      {header}

      {/* DASH-005: a new tenant is directed to its next four actions. */}
      {dashboard.setupProgress && (
        <SetupChecklist setup={dashboard.setupProgress} tenantSlug={user?.tenantSlug} />
      )}

      {dashboard.employees && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <StatCard
            label="Total employees"
            value={dashboard.employees.totalEmployees}
            to="/dashboard/employees"
          />
          <StatCard
            label="Active"
            value={dashboard.employees.activeEmployees}
            tone="positive"
            to="/dashboard/employees"
          />
          <StatCard
            label="Inactive"
            value={dashboard.employees.inactiveEmployees}
            to="/dashboard/employees"
          />
          <StatCard
            label="On notice"
            value={dashboard.employees.onNoticeEmployees}
            tone="warning"
            to="/dashboard/employees"
          />
          <StatCard
            label="Former employees"
            value={dashboard.employees.terminatedEmployees}
            to="/dashboard/employees"
          />
        </div>
      )}

      {dashboard.attendanceToday && (
        <Card>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-text-primary">Attendance today</h2>
            <span className="text-sm text-text-secondary">
              {formatLeaveDate(dashboard.attendanceToday.date)}
            </span>
          </div>
          <div className="mt-4">
            <AttendanceBreakdown counts={dashboard.attendanceToday} />
          </div>
        </Card>
      )}

      {(dashboard.attendanceTrend || dashboard.leaveByType) && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {dashboard.attendanceTrend && (
            <AttendanceTrendChart points={dashboard.attendanceTrend} />
          )}
          {dashboard.leaveByType && <LeaveByTypeChart items={dashboard.leaveByType} />}
        </div>
      )}

      {(dashboard.leave || dashboard.pendingRegularizations !== null) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {dashboard.leave && (
            <>
              <StatCard
                label="Pending leave approvals"
                value={dashboard.leave.pendingApprovals}
                tone="warning"
                to="/dashboard/leave/approvals"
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
              to="/dashboard/attendance/regularization/review"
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
        <Card>
          <h2 className="text-base font-semibold text-text-primary">
            Upcoming holidays · next 30 days
          </h2>
          <div className="mt-4">
            {dashboard.upcomingHolidays.length === 0 ? (
              <EmptyState title="No holidays scheduled in the next 30 days." />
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
          </div>
        </Card>
      )}

      {dashboard.recentActivity && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-text-primary">Recent activity</h2>
            {canReadAuditLog && (
              <Link
                to="/dashboard/audit-log"
                className="text-sm font-medium text-brand-blue hover:underline"
              >
                View all activity
              </Link>
            )}
          </div>
          <div className="mt-4">
            {dashboard.recentActivity.length === 0 ? (
              <EmptyState title="No recent activity yet." />
            ) : (
              <ol className="space-y-3">
                {dashboard.recentActivity.map((activity) => {
                  const link = activityLink(activity)
                  return (
                    <li
                      key={`${activity.eventType}-${activity.referenceId}-${activity.occurredAt}`}
                      className="flex gap-3"
                    >
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-teal" />
                      <div className="min-w-0">
                        <p className="text-sm text-text-primary">{activityText(activity)}</p>
                        <p className="text-xs text-text-muted">
                          {formatLeaveDateTime(activity.occurredAt)}
                          {activity.actorName ? ` · ${activity.actorName}` : ''}
                          {link && (
                            <>
                              {' · '}
                              <Link
                                to={link}
                                className="font-medium text-brand-blue hover:underline"
                              >
                                View record
                              </Link>
                            </>
                          )}
                        </p>
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </div>
        </Card>
      )}
    </div>
  )
}
