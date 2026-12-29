import { useQuery } from '@tanstack/react-query'
import { CalendarClock, ClipboardCheck, UserCheck, UserPlus, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { Skeleton } from '../../components/ui/Skeleton'
import { formatLeaveDate } from '../leave/format'
import { fetchAdminDashboard } from './api'
import { AttendanceBreakdown } from './components/AttendanceBreakdown'
import { AttendanceTrendChart } from './components/AttendanceTrendChart'
import { DashboardError } from './components/DashboardError'
import { DepartmentOverview } from './components/DepartmentOverview'
import { EmployeeStatusDonut } from './components/EmployeeStatusDonut'
import { EmployeeTrendChart } from './components/EmployeeTrendChart'
import { KpiCard } from './components/KpiCard'
import { LeaveByTypeChart } from './components/LeaveByTypeChart'
import { QuickActions } from './components/QuickActions'
import { RecentActivityPanel } from './components/RecentActivityPanel'
import { SetupChecklist } from './components/SetupChecklist'
import { UpcomingLeaves } from './components/UpcomingLeaves'
import { WelcomeBanner } from './components/WelcomeBanner'

function DashboardSkeleton({ name }: { name: string }) {
  return (
    <div className="space-y-4" aria-busy="true" role="status">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_288px]">
        <div className="min-w-0 xl:col-start-1 xl:row-start-1">
          <div className="rounded-xl border border-blue-100 bg-sky-50/60 p-4">
            <Skeleton className="h-7 w-64" />
            <Skeleton className="mt-3 h-4 w-80" />
            <Skeleton className="mt-3 h-3 w-56" />
          </div>
        </div>
        <div className="min-w-0 space-y-4 self-start xl:col-start-2 xl:row-start-1 xl:row-span-2">
          <div className="h-56 rounded-xl border border-border-default bg-white p-4">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="mt-4 h-36 w-full" />
          </div>
          <div className="h-48 rounded-xl border border-border-default bg-white p-4">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="mt-4 h-28 w-full" />
          </div>
        </div>
        <div className="min-w-0 space-y-4 xl:col-start-1 xl:row-start-2">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, index) => (
              <div
                key={index}
                className="rounded-xl border border-border-default bg-white p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-9 w-9 rounded-full" />
                </div>
                <Skeleton className="mt-3 h-8 w-16" />
                <Skeleton className="mt-3 h-3 w-28" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <div className="h-72 rounded-xl border border-border-default bg-white p-4">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="mt-4 h-52 w-full" />
            </div>
            <div className="h-72 rounded-xl border border-border-default bg-white p-4">
              <Skeleton className="h-5 w-36" />
              <Skeleton className="mt-4 h-52 w-full" />
            </div>
          </div>
        </div>
      </div>
      <p className="sr-only">Loading the dashboard for {name}…</p>
    </div>
  )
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

  const permissions = user?.permissions ?? []
  const can = (permission: string) => permissions.includes(permission)
  const canEmployeeRead = can('EMPLOYEE_READ')
  const canApproveLeave = can('LEAVE_REQUEST_APPROVE')
  const canReviewRegularizations = can('ATTENDANCE_REGULARIZATION_REVIEW')
  const canReadAuditLog = can('AUDIT_LOG_READ')
  const canViewDepartments = can('ORG_DEPARTMENT_READ')
  const canSelfLeave =
    can('LEAVE_REQUEST_SELF_READ') || can('LEAVE_REQUEST_SELF_CREATE')

  const leaveManagementTo = canApproveLeave
    ? '/dashboard/leave/approvals'
    : canSelfLeave
      ? '/dashboard/leave/my'
      : undefined

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <PageHeader
          title={`Welcome, ${user?.fullName ?? 'there'}`}
          description="Loading your organization overview…"
        />
        <DashboardSkeleton name={user?.fullName ?? 'your organization'} />
      </div>
    )
  }

  if (query.isError) {
    return (
      <div className="space-y-4">
        <PageHeader
          title={`Welcome, ${user?.fullName ?? 'there'}`}
          description="Today at a glance across your organisation."
        />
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

  const employees = dashboard.employees
  const onLeaveToday = dashboard.leave?.employeesOnLeaveToday ?? null
  const pendingLeave = dashboard.leave?.pendingApprovals ?? null
  const pendingRegularizations = dashboard.pendingRegularizations
  const pendingTotal =
    pendingLeave === null && pendingRegularizations === null
      ? null
      : (pendingLeave ?? 0) + (pendingRegularizations ?? 0)
  const pendingHintParts: string[] = []
  if (pendingLeave !== null) {
    pendingHintParts.push(`${pendingLeave} leave`)
  }
  if (pendingRegularizations !== null) {
    pendingHintParts.push(`${pendingRegularizations} regularization`)
  }
  const pendingTo = canApproveLeave
    ? '/dashboard/leave/approvals'
    : canReviewRegularizations
      ? '/dashboard/attendance/regularization/review'
      : undefined

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_288px]">
        <div className="min-w-0 xl:col-start-1 xl:row-start-1">
          <WelcomeBanner
            dashboard={dashboard}
            lastUpdated={query.dataUpdatedAt || null}
            isFetching={query.isFetching}
            onRefresh={() => query.refetch()}
          />
        </div>

        <aside
          className="min-w-0 space-y-4 self-start xl:col-start-2 xl:row-start-1 xl:row-span-2"
          aria-label="Dashboard actions and activity"
        >
          <QuickActions />
          <RecentActivityPanel
            activities={dashboard.recentActivity}
            canReadAuditLog={canReadAuditLog}
            timezone={dashboard.timezone}
          />
        </aside>

        <div className="min-w-0 space-y-4 xl:col-start-1 xl:row-start-2">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <KpiCard
              label="Total employees"
              value={employees?.totalEmployees ?? null}
              icon={Users}
              tone="blue"
              hint={canEmployeeRead ? 'All employee records' : 'Not available for your role'}
              to={canEmployeeRead ? '/dashboard/employees' : undefined}
            />
            <KpiCard
              label="Active employees"
              value={employees?.activeEmployees ?? null}
              icon={UserCheck}
              tone="green"
              hint={canEmployeeRead ? 'Currently active' : 'Not available for your role'}
              to={canEmployeeRead ? '/dashboard/employees' : undefined}
            />
            <KpiCard
              label="On leave today"
              value={onLeaveToday}
              icon={CalendarClock}
              tone="amber"
              hint={onLeaveToday === null ? 'Not available for your role' : 'Approved leave today'}
              to={leaveManagementTo}
            />
            <KpiCard
              label="Pending requests"
              value={pendingTotal}
              icon={ClipboardCheck}
              tone="violet"
              hint={
                pendingTotal === null
                  ? 'Not available for your role'
                  : pendingHintParts.length > 0
                    ? pendingHintParts.join(' · ')
                    : 'Nothing waiting'
              }
              to={pendingTo}
            />
            <KpiCard
              label="New joiners this month"
              value={dashboard.newJoinersThisMonth}
              icon={UserPlus}
              tone="cyan"
              hint={
                dashboard.newJoinersThisMonth === null
                  ? 'Not available for your role'
                  : 'Joined this month'
              }
              to={canEmployeeRead ? '/dashboard/employees' : undefined}
            />
          </div>

          {(dashboard.pendingOvertime !== null ||
            dashboard.openMissingPunches !== null ||
            dashboard.probationDue !== null ||
            dashboard.openExits !== null) && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {dashboard.pendingOvertime !== null && (
                <KpiCard
                  label="Pending overtime"
                  value={dashboard.pendingOvertime}
                  icon={ClipboardCheck}
                  tone="amber"
                  hint="Awaiting review"
                />
              )}
              {dashboard.openMissingPunches !== null && (
                <KpiCard
                  label="Missing punches"
                  value={dashboard.openMissingPunches}
                  icon={CalendarClock}
                  tone="amber"
                  hint="Open detections"
                />
              )}
              {dashboard.probationDue !== null && (
                <KpiCard
                  label="Probation due"
                  value={dashboard.probationDue}
                  icon={UserCheck}
                  tone="blue"
                  hint="Within 30 days"
                />
              )}
              {dashboard.openExits !== null && (
                <KpiCard
                  label="Open exits"
                  value={dashboard.openExits}
                  icon={UserPlus}
                  tone="violet"
                  hint="Clearance not complete"
                />
              )}
            </div>
          )}

          {dashboard.setupProgress && (
            <SetupChecklist setup={dashboard.setupProgress} tenantSlug={user?.tenantSlug} />
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <EmployeeTrendChart points={dashboard.employeeTrend} />
            <EmployeeStatusDonut employees={employees} onLeaveToday={onLeaveToday} />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <DepartmentOverview
              items={dashboard.departmentOverview}
              canViewDetails={canViewDepartments}
            />
            <UpcomingLeaves items={dashboard.upcomingLeaves} viewAllTo={leaveManagementTo} />
          </div>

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
            <div className="flex flex-wrap gap-4">
              {dashboard.leave && canApproveLeave && (
                <Link
                  to="/dashboard/leave/approvals"
                  className="text-sm font-medium text-brand-blue hover:underline"
                >
                  Review leave approvals
                </Link>
              )}
              {dashboard.pendingRegularizations !== null && canReviewRegularizations && (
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
        </div>
      </div>
    </div>
  )
}
