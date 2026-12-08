import { useEffect, useRef, useState, type ReactNode } from 'react'

export interface MenuItem {
  label: string
  onSelect: () => void
  destructive?: boolean
  icon?: ReactNode
}

export interface MenuProps {
  /** Accessible name for the trigger button, e.g. "Account menu". */
  label: string
  trigger: ReactNode
  items: MenuItem[]
  align?: 'left' | 'right'
  /** Which way the panel opens. Use `top` when the trigger sits at the viewport bottom. */
  placement?: 'bottom' | 'top'
  /** Extra classes for the trigger, e.g. to restyle it on a dark surface. */
  triggerClassName?: string
}

/**
 * Accessible menu: `role="menu"`, Arrow/Home/End navigation, Escape closes and
 * returns focus to the trigger, outside click closes. Used by the header
 * account menu (NAV-002).
 */
export function Menu({
  label,
  trigger,
  items,
  align = 'right',
  placement = 'bottom',
  triggerClassName,
}: MenuProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])

  useEffect(() => {
    if (!open) {
      return
    }
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    itemRefs.current[0]?.focus()
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  const close = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  const focusItem = (index: number) => {
    const bounded = (index + items.length) % items.length
    itemRefs.current[bounded]?.focus()
  }

  const triggerClasses = [
    'flex items-center gap-2 rounded-lg p-1 text-left hover:bg-surface-hover',
    triggerClassName,
  ]
    .filter(Boolean)
    .join(' ')

  const panelClasses = [
    'absolute z-50 w-52 overflow-hidden rounded-lg border border-border-default bg-white py-1 shadow-lg',
    placement === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
    align === 'right' ? 'right-0' : 'left-0',
  ].join(' ')

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={triggerClasses}
      >
        {trigger}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={label}
          className={panelClasses}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              close()
            } else if (event.key === 'ArrowDown') {
              event.preventDefault()
              const current = itemRefs.current.findIndex((item) => item === document.activeElement)
              focusItem(current + 1)
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              const current = itemRefs.current.findIndex((item) => item === document.activeElement)
              focusItem(current - 1)
            } else if (event.key === 'Home') {
              event.preventDefault()
              focusItem(0)
            } else if (event.key === 'End') {
              event.preventDefault()
              focusItem(items.length - 1)
            }
          }}
        >
          {items.map((item, index) => (
            <button
              key={item.label}
              ref={(element) => {
                itemRefs.current[index] = element
              }}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                item.onSelect()
                close()
              }}
              className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-surface-hover ${
                item.destructive ? 'text-red-700' : 'text-text-primary'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
