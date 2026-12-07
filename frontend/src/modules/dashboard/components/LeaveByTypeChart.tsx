import { formatDays } from '../../leave/format'
import { ChartCard } from '../../../components/ui/ChartCard'
import type { LeaveByType } from '../types'

/**
 * DASH-006: horizontal CSS bars for approved leave by type this month. The
 * total equals `leave.approvedThisMonth` because both use the same window.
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
      description="Approved requests that start this month."
      height={220}
      empty={items.length === 0}
      emptyMessage="No approved leave this month."
      summary={summary}
    >
      <ul className="space-y-3">
        {items.map((item) => (
          <li key={item.leaveTypeId}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="truncate text-sm font-medium text-text-primary">
                {item.leaveTypeName ?? item.leaveTypeCode ?? 'Leave'}
              </span>
              <span className="shrink-0 text-xs text-text-secondary">
                {formatDays(item.days)} day{item.days === 1 ? '' : 's'} · {item.requests}{' '}
                request{item.requests === 1 ? '' : 's'}
              </span>
            </div>
            <div className="mt-1 h-3 w-full overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full rounded-full bg-brand-gradient"
                style={{ width: `${Math.max(4, (item.days / max) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-text-muted">
        {formatDays(totalDays)} approved day{totalDays === 1 ? '' : 's'} in total
      </p>
    </ChartCard>
  )
}
