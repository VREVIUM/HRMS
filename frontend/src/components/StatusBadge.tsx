import { Badge, type BadgeTone } from './ui/Badge'

const STATUS_TONES: Record<string, BadgeTone> = {
  ACTIVE: 'success',
  PRESENT: 'success',
  APPROVED: 'success',
  ON_NOTICE: 'warning',
  PENDING: 'warning',
  INACTIVE: 'neutral',
  TERMINATED: 'error',
  ABSENT: 'error',
  REJECTED: 'error',
  CANCELLED: 'neutral',
}

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  ON_NOTICE: 'On notice',
  TERMINATED: 'Terminated',
}

export function StatusBadge({ status }: { status: string }) {
  const label = STATUS_LABELS[status] ?? status
  const tone = STATUS_TONES[status] ?? 'neutral'
  return <Badge tone={tone}>{label}</Badge>
}

export function ActiveBadge({ active }: { active: boolean }) {
  return <Badge tone={active ? 'success' : 'neutral'}>{active ? 'Active' : 'Inactive'}</Badge>
}
