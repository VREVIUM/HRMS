import { Badge, type BadgeTone } from '../../../components/ui/Badge'
import type { AttendanceCounts } from '../types'

type CountKey = Exclude<keyof AttendanceCounts, 'date'>

const ITEMS: { key: CountKey; label: string; tone: BadgeTone }[] = [
  { key: 'present', label: 'Present', tone: 'success' },
  { key: 'workFromHome', label: 'Work from home', tone: 'info' },
  { key: 'halfDays', label: 'Half day', tone: 'warning' },
  { key: 'absent', label: 'Absent', tone: 'error' },
  { key: 'onLeave', label: 'On leave', tone: 'info' },
  { key: 'weeklyOff', label: 'Weekly off', tone: 'neutral' },
  { key: 'holiday', label: 'Holiday', tone: 'info' },
  { key: 'notMarked', label: 'Not marked', tone: 'neutral' },
]

/**
 * One attendance presentation for the admin and manager dashboards
 * (DASH-001, DASH-002). Both screens render the same eight counts from the same
 * payload shape, so the documented parity holds by construction.
 */
export function AttendanceBreakdown({ counts }: { counts: AttendanceCounts }) {
  const marked =
    counts.present +
    counts.halfDays +
    counts.absent +
    counts.onLeave +
    counts.weeklyOff +
    counts.holiday
  const total = marked + counts.notMarked

  return (
    <div className="w-full min-w-0 space-y-4">
      <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        {ITEMS.map((item) => (
          <div
            key={item.key}
            className="w-full min-w-0 rounded-lg border border-border-subtle bg-surface-bg/40 p-3"
          >
            <Badge tone={item.tone}>{item.label}</Badge>
            <p className="mt-1.5 text-[18px] font-semibold leading-tight text-text-primary">
              {counts[item.key]}
            </p>
            <p className="text-xs text-text-muted">
              {item.key === 'present'
                ? `includes ${counts.workFromHome} WFH`
                : item.key === 'workFromHome'
                  ? 'subset of present'
                  : '\u00a0'}
            </p>
          </div>
        ))}
      </div>
      <p className="text-sm text-text-secondary">
        {marked} of {total} accounted for · {counts.notMarked} not marked yet
      </p>
    </div>
  )
}
