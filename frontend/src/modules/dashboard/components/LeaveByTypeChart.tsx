import { formatDays } from '../../leave/format'
import { ChartCard } from '../../../components/ui/ChartCard'
import type { LeaveByType } from '../types'

/**
 * DASH-006: horizontal CSS bars for leave requests approved by type this
 * month (by approval date). The total equals `leave.approvedThisMonth` because
 * both use the same window.
 */
export function LeaveByTypeChart({ items }: { items: LeaveByType[] }) {
  const max = Math.max(1, ...items.map((item) => item.days))
  const totalDays = items.reduce((sum, item) => sum + item.days, 0)
  const summary =
    items.length === 0
      ? 'No approved leave this month.'
      : `Approved leave by type this month: ${items
          .map(
            (item) =>
              `${item.leaveTypeName ?? item.leaveTypeCode ?? 'Leave'} ${formatDays(item.days)} days`
          )
          .join('; ')}.`

  return (
    <ChartCard
      title="Leave by type · this month"
      description="Leave requests approved this month, by leave type; percentage is the share of approved leave days."
      height={180}
      className="h-full"
      empty={items.length === 0}
      emptyMessage="No approved leave this month."
      summary={summary}
    >
      <ul className="space-y-2.5">
        {items.map((item) => {
          const percent = totalDays > 0 ? (item.days / totalDays) * 100 : 0
          return (
            <li key={item.leaveTypeId}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate text-sm font-medium text-text-primary">
                  {item.leaveTypeName ?? item.leaveTypeCode ?? 'Leave'}
                </span>
                <span className="shrink-0 text-xs font-semibold text-brand-blue">
                  {percent.toFixed(1)}%
                </span>
              </div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full rounded-full bg-brand-blue"
                  style={{ width: `${Math.max(4, (item.days / max) * 100)}%` }}
                />
              </div>
              <p className="mt-1 text-xs text-text-secondary">
                {formatDays(item.days)} day{item.days === 1 ? '' : 's'} · {item.requests}{' '}
                request{item.requests === 1 ? '' : 's'}
              </p>
            </li>
          )
        })}
      </ul>
      <p className="mt-4 text-xs text-text-muted">
        {formatDays(totalDays)} approved day{totalDays === 1 ? '' : 's'} in total
      </p>
    </ChartCard>
  )
}
