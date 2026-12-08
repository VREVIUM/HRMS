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
import { formatLeaveDate } from '../leave/format'
import { fetchManagerDashboard } from './api'
import { AttendanceBreakdown } from './components/AttendanceBreakdown'
import { DashboardError } from './components/DashboardError'
import type { TeamLeaveCalendarEntry } from './types'

const CALENDAR_DAYS = 14

function isoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`
}

function buildDays(startIso: string): { iso: string; label: string }[] {
  const parts = startIso.split('-')
  const year = Number(parts[0] ?? 0)
  const month = Number(parts[1] ?? 1)
  const day = Number(parts[2] ?? 1)
  const start = new Date(year, month - 1, day)
  return Array.from({ length: CALENDAR_DAYS }).map((_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    return {
      iso: isoDate(date),
      label: date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
    }
  })
}

function groupByEmployee(entries: TeamLeaveCalendarEntry[]) {
  const groups = new Map<string, TeamLeaveCalendarEntry[]>()
  for (const entry of entries) {
    const current = groups.get(entry.employeeId) ?? []
    current.push(entry)
    groups.set(entry.employeeId, current)
  }
  return Array.from(groups.entries())
}

export function ManagerDashboard() {
  const { user } = useAuth()
  const query = useQuery({
    queryKey: ['dashboard', 'manager'],
    queryFn: fetchManagerDashboard,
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
  const canApproveLeave = user?.permissions.includes('LEAVE_REQUEST_APPROVE') ?? false
  const canReviewRegularizations =
    user?.permissions.includes('ATTENDANCE_REGULARIZATION_REVIEW') ?? false

  const header = (
    <PageHeader
      title="Team dashboard"
      description="Your reporting chain at a glance."
      meta={
        <>
          {lastUpdated ? `As of ${lastUpdated}` : 'Loading…'}
          {query.data?.today ? ` · ${formatLeaveDate(query.data.today)}` : ''}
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
        <SkeletonCards count={4} />
      </div>
    )
  }

  if (query.isError) {
    return (
      <div className="space-y-4">
        {header}
        <DashboardError
          error={query.error}
          fallback="Unable to load the team dashboard."
          onRetry={() => query.refetch()}
        />
      </div>
    )
  }

  const dashboard = query.data
  if (!dashboard) {
    return null
  }

  // DASH-007: the grid is always built from the tenant-local date supplied by
  // the backend, never from the browser clock.
  const days = buildDays(dashboard.today)

  return (
    <div className="space-y-4">
      {header}

      {dashboard.team && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <StatCard label="Team size" value={dashboard.team.teamSize} />
          <StatCard label="Direct reports" value={dashboard.team.directReports} />
        </div>
      )}

      {dashboard.teamAttendanceToday && (
        <Card>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-text-primary">Team attendance</h2>
            <span className="text-sm text-text-secondary">
              {formatLeaveDate(dashboard.teamAttendanceToday.date)}
            </span>
          </div>
          <div className="mt-4">
            <AttendanceBreakdown counts={dashboard.teamAttendanceToday} />
          </div>
        </Card>
      )}

      {dashboard.pendingTeamApprovals && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* API-003: a null count means the caller may not read that section;
              it renders no card, no zero and no link. */}
          {dashboard.pendingTeamApprovals.leaveRequests !== null && (
            <StatCard
              label="Pending leave requests"
              value={dashboard.pendingTeamApprovals.leaveRequests}
              tone="warning"
            />
          )}
          {dashboard.pendingTeamApprovals.regularizations !== null && (
            <StatCard
              label="Pending regularizations"
              value={dashboard.pendingTeamApprovals.regularizations}
              tone="warning"
            />
          )}
        </div>
      )}

      {dashboard.pendingTeamApprovals &&
        (dashboard.pendingTeamApprovals.leaveRequests !== null ||
          dashboard.pendingTeamApprovals.regularizations !== null) && (
          <div className="flex flex-wrap gap-3">
            {dashboard.pendingTeamApprovals.leaveRequests !== null && canApproveLeave && (
              <Link
                to="/dashboard/leave/approvals"
                className="text-sm font-medium text-brand-blue hover:underline"
              >
                Review team leave
              </Link>
            )}
            {dashboard.pendingTeamApprovals.regularizations !== null &&
              canReviewRegularizations && (
                <Link
                  to="/dashboard/attendance/regularization/review"
                  className="text-sm font-medium text-brand-blue hover:underline"
                >
                  Review regularizations
                </Link>
              )}
          </div>
        )}

      {dashboard.teamLeaveCalendar && (
        <Card>
          <h2 className="text-base font-semibold text-text-primary">
            Team leave calendar · next 14 days
          </h2>
          <div className="mt-4">
            {dashboard.teamLeaveCalendar.length === 0 ? (
              <EmptyState title="No approved team leave in the next 14 days." />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-xs">
                  <thead>
                    <tr>
                      <th className="sticky left-0 bg-surface-white px-2 py-2 text-left font-semibold text-text-secondary">
                        Employee
                      </th>
                      {days.map((day) => (
                        <th
                          key={day.iso}
                          className="px-1 py-2 text-center font-medium text-text-muted"
                        >
                          {day.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {groupByEmployee(dashboard.teamLeaveCalendar).map(
                      ([employeeId, entries]) => (
                        <tr key={employeeId} className="border-t border-border-subtle">
                          <td className="sticky left-0 bg-surface-white px-2 py-2 text-sm font-medium text-text-primary whitespace-nowrap">
                            {entries[0]?.employeeName ?? entries[0]?.employeeCode ?? 'Employee'}
                            <span className="ml-1 text-xs text-text-muted">
                              {entries[0]?.leaveTypeCode}
                            </span>
                          </td>
                          {days.map((day) => {
                            const covering = entries.find(
                              (entry) => entry.startDate <= day.iso && entry.endDate >= day.iso
                            )
                            return (
                              <td key={day.iso} className="px-0.5 py-2">
                                <div
                                  title={
                                    covering
                                      ? `${covering.leaveTypeName ?? 'Leave'} ${covering.startDate} to ${covering.endDate}`
                                      : undefined
                                  }
                                  className={`h-4 rounded ${
                                    covering ? 'bg-brand-gradient' : 'bg-surface-muted'
                                  }`}
                                />
                              </td>
                            )
                          })}
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>
      )}
    </div>
  )
}
