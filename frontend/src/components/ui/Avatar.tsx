export interface AvatarProps {
  name: string
  size?: 'sm' | 'md'
}

/** Initial-based avatar. The accessible name is always the full name. */
export function Avatar({ name, size = 'md' }: AvatarProps) {
  const initial = name.trim().charAt(0).toUpperCase() || '?'
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full bg-brand-blue/10 font-semibold text-brand-blue ${
        size === 'sm' ? 'h-7 w-7 text-xs' : 'h-8 w-8 text-sm'
      }`}
    >
      {initial}
    </span>
  )
}
