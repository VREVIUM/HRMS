import { ChartCard } from '../../../components/ui/ChartCard'
import type { AttendanceTrendPoint } from '../types'

const SERIES = [
  { key: 'present', label: 'Present', className: 'bg-green-500' },
  { key: 'absent', label: 'Absent', className: 'bg-red-500' },
  { key: 'onLeave', label: 'On leave', className: 'bg-amber-400' },
  { key: 'notMarked', label: 'Not marked', className: 'bg-slate-300' },
] as const

const BAR_HEIGHT = 112

function shortDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  if (!year || !month || !day) {
    return iso
  }
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  })
}

function total(point: AttendanceTrendPoint): number {
  return point.present + point.absent + point.onLeave + point.notMarked
}

/**
 * DASH-006: seven stacked CSS bars, no chart dependency. The last bar is today
 * and reconciles with the attendance breakdown above it.
 */
export function AttendanceTrendChart({ points }: { points: AttendanceTrendPoint[] }) {
  const max = Math.max(1, ...points.map(total))
  const empty = points.length === 0 || points.every((point) => total(point) === 0)
  const summary =
    points.length === 0
      ? 'No attendance recorded in the last seven days.'
      : `Seven-day attendance trend: ${points
          .map(
            (point) =>
              `${point.date} ${point.present} present, ${point.absent} absent, ${point.onLeave} on leave, ${point.notMarked} not marked`
          )
          .join('; ')}.`

  return (
    <ChartCard
      title="Attendance trend · last 7 days"
      description="Stacked daily totals: present, absent, on leave, not marked."
      height={180}
      className="h-full"
      empty={empty}
      emptyMessage="No attendance recorded in the last seven days."
      summary={summary}
    >
      <div>
        <div className="flex items-end gap-2">
          {points.map((point) => (
            <div key={point.date} className="flex min-w-0 flex-1 flex-col items-center">
              <div
                className="flex w-full max-w-12 flex-col justify-end overflow-hidden rounded-t"
                style={{ height: BAR_HEIGHT }}
                title={`${point.date}: ${point.present} present, ${point.absent} absent, ${point.onLeave} on leave, ${point.notMarked} not marked`}
              >
                {SERIES.map((series) => {
                  const value = point[series.key]
                  return value > 0 ? (
                    <div
                      key={series.key}
                      className={`w-full ${series.className}`}
                      style={{ height: `${(value / max) * BAR_HEIGHT}px` }}
                    />
                  ) : null
                })}
              </div>
              <span className="mt-2 w-full truncate text-center text-[10px] text-text-muted">
                {shortDate(point.date)}
              </span>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-4">
          {SERIES.map((series) => (
            <span key={series.key} className="flex items-center gap-1.5 text-xs text-text-secondary">
              <span className={`h-2.5 w-2.5 rounded-sm ${series.className}`} aria-hidden="true" />
              {series.label}
            </span>
          ))}
        </div>
      </div>
    </ChartCard>
  )
}
