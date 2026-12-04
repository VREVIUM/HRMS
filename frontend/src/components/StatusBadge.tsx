const STATUS_STYLES: Record<string, string> = {
  ACTIVE: 'bg-green-50 text-green-700',
  INACTIVE: 'bg-gray-100 text-gray-700',
  ON_NOTICE: 'bg-amber-50 text-amber-800',
  TERMINATED: 'bg-red-50 text-red-700',
}

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  ON_NOTICE: 'On notice',
  TERMINATED: 'Terminated',
}

export function StatusBadge({ status }: { status: string }) {
  const label = STATUS_LABELS[status] ?? status
  const classes = STATUS_STYLES[status] ?? 'bg-gray-100 text-gray-700'
  return (
    <span className={`px-2 py-1 rounded-full text-xs font-medium ${classes}`}>{label}</span>
  )
}

export function ActiveBadge({ active }: { active: boolean }) {
  return active ? (
    <span className="px-2 py-1 rounded-full text-xs font-medium bg-green-50 text-green-700">
      Active
    </span>
  ) : (
    <span className="px-2 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-700">
      Inactive
    </span>
  )
}
