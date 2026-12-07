import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { fetchManagerDashboard } from './api'
import {
  EmptyState,
  ErrorCard,
  SectionCard,
  SkeletonCards,
  StatCard,
} from './DashboardCards'
import { formatLeaveDate } from '../leave/format'
import type { TeamLeaveCalendarEntry } from './types'

const CALENDAR_DAYS = 14

/**
 * Fallback calendar start for managers without the team attendance section.
 * Computed once at module load so render stays pure.
 */
const FALLBACK_TODAY = isoDate(new Date())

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
  const query = useQuery({
    queryKey: ['dashboard', 'manager'],
    queryFn: fetchManagerDashboard,
    retry: false,
    staleTime: 0,
  })

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-text-primary">Team dashboard</h1>
        <SkeletonCards count={4} />
      </div>
    )
  }

  if (query.isError) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-text-primary">Team dashboard</h1>
        <ErrorCard
          message="Unable to load the team dashboard."
          onRetry={() => query.refetch()}
        />
      </div>
    )
  }

  const dashboard = query.data
  if (!dashboard) {
    return null
  }
  const calendarStart = dashboard.teamAttendanceToday?.date ?? FALLBACK_TODAY
  const days = buildDays(calendarStart)

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-text-primary">Team dashboard</h1>
        <p className="text-text-secondary mt-1">Your reporting chain at a glance.</p>
      </div>

      {dashboard.team && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <StatCard label="Team size" value={dashboard.team.teamSize} />
          <StatCard label="Direct reports" value={dashboard.team.directReports} />
        </div>
      )}

      {dashboard.teamAttendanceToday && (
        <SectionCard
          title={`Team attendance · ${formatLeaveDate(dashboard.teamAttendanceToday.date)}`}
        >
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-2 rounded-full bg-green-100 px-3 py-1 text-sm font-medium text-green-800">
              Present <span className="font-semibold">{dashboard.teamAttendanceToday.present}</span>
            </span>
            <span className="inline-flex items-center gap-2 rounded-full bg-red-100 px-3 py-1 text-sm font-medium text-red-800">
              Absent <span className="font-semibold">{dashboard.teamAttendanceToday.absent}</span>
            </span>
            <span className="inline-flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-800">
              On leave <span className="font-semibold">{dashboard.teamAttendanceToday.onLeave}</span>
            </span>
            <span className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">
              Not marked <span className="font-semibold">{dashboard.teamAttendanceToday.notMarked}</span>
            </span>
          </div>
        </SectionCard>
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
            {dashboard.pendingTeamApprovals.leaveRequests !== null && (
              <Link
                to="/dashboard/leave/approvals"
                className="text-sm font-medium text-brand-blue hover:underline"
              >
                Review team leave
              </Link>
            )}
            {dashboard.pendingTeamApprovals.regularizations !== null && (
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
        <SectionCard title="Team leave calendar · next 14 days">
          {dashboard.teamLeaveCalendar.length === 0 ? (
            <EmptyState message="No approved team leave in the next 14 days." />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs">
                <thead>
                  <tr>
                    <th className="sticky left-0 bg-white px-2 py-2 text-left font-semibold text-text-secondary">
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
                  {groupByEmployee(dashboard.teamLeaveCalendar).map(([employeeId, entries]) => (
                    <tr key={employeeId} className="border-t border-border-subtle">
                      <td className="sticky left-0 bg-white px-2 py-2 text-sm font-medium text-text-primary whitespace-nowrap">
                        {entries[0]?.employeeName ?? entries[0]?.employeeCode ?? 'Employee'}
                        <span className="ml-1 text-xs text-text-muted">
                          {entries[0]?.leaveTypeCode}
                        </span>
                      </td>
                      {days.map((day) => {
                        const covering = entries.find(
                          (entry) =>
                            entry.startDate <= day.iso && entry.endDate >= day.iso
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
                                covering ? 'bg-brand-blue' : 'bg-surface-muted'
                              }`}
                            />
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}
    </div>
  )
}
