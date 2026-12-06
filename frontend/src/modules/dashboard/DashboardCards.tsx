import type { ReactNode } from 'react'

export function SectionCard({
  title,
  action,
  children,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="bg-white rounded-xl border border-border-default shadow-sm p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-text-primary">{title}</h2>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  )
}

export function StatCard({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string
  value: number | string
  hint?: string
  tone?: 'default' | 'positive' | 'warning' | 'danger'
}) {
  const toneClass =
    tone === 'positive'
      ? 'text-green-700'
      : tone === 'warning'
        ? 'text-amber-700'
        : tone === 'danger'
          ? 'text-red-700'
          : 'text-text-primary'
  return (
    <div className="bg-white rounded-xl border border-border-default shadow-sm p-4">
      <p className="text-sm text-text-muted">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${toneClass}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-text-muted">{hint}</p>}
    </div>
  )
}

export function SkeletonCards({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="bg-white rounded-xl border border-border-default shadow-sm p-4"
        >
          <div className="h-3 w-24 animate-pulse rounded bg-surface-muted" />
          <div className="mt-3 h-7 w-12 animate-pulse rounded bg-surface-muted" />
        </div>
      ))}
    </div>
  )
}

export function ErrorCard({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  return (
    <div className="bg-white rounded-lg shadow-sm border border-red-200 p-6">
      <p className="text-sm text-red-700">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
      >
        Retry
      </button>
    </div>
  )
}

export function EmptyState({ message }: { message: string }) {
  return <p className="text-sm text-text-secondary">{message}</p>
}
