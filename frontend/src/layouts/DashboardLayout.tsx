import {
  Suspense,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react'
import { useQuery } from '@tanstack/react-query'
import { Outlet, NavLink, Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  ArrowLeftRight,
  Bell,
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileClock,
  FileText,
  GitBranch,
  LayoutDashboard,
  Layers,
  Lock,
  LogOut,
  MapPin,
  Menu as MenuIcon,
  ScrollText,
  Search,
  Settings,
  Settings2,
  ShieldCheck,
  User,
  UserPlus,
  Users,
  UsersRound,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { primaryRoleLabel } from '../auth/roleLabels'
import { AppErrorBoundary } from '../components/AppErrorBoundary'
import { Avatar } from '../components/ui/Avatar'
import { Drawer } from '../components/ui/Drawer'
import { Menu } from '../components/ui/Menu'
import { SkeletonPage } from '../components/ui/Skeleton'
import { Tooltip } from '../components/ui/Tooltip'
import { fetchAdminDashboard } from '../modules/dashboard/api'
import { dashboardKindForRoles } from '../modules/dashboard/dashboardRoles'
import { fetchEmployees } from '../modules/employees/api'

interface DashboardLayoutProps {
  children?: ReactNode
}

interface NavigationItem {
  name: string
  href: string
  end: boolean
  icon: LucideIcon
  /** Colour applied to this sub-menu icon only. */
  iconClassName?: string
  permission?: string
  anyPermissions?: string[]
  roles?: string[]
}

interface NavigationGroup {
  key: string
  title: string
  icon: LucideIcon
  /** Colour applied to the group icon only; labels stay neutral. */
  iconClassName: string
  items: NavigationItem[]
}

const DASHBOARD_ITEM: NavigationItem = {
  name: 'Dashboard',
  href: '/dashboard',
  end: true,
  icon: LayoutDashboard,
}

const DASHBOARD_ICON_CLASS = 'text-blue-400'

// The tree is declarative: groups own their items, and a group disappears when
// permissions hide every item inside it.
const NAVIGATION_GROUPS: NavigationGroup[] = [
  {
    key: 'workspace',
    title: 'My Workspace',
    icon: User,
    iconClassName: 'text-emerald-400',
    items: [
      {
        name: 'My Profile',
        iconClassName: 'text-emerald-400',
        href: '/dashboard/my-profile',
        end: false,
        permission: 'EMPLOYEE_READ_SELF',
        icon: User,
      },
      {
        name: 'My Attendance',
        iconClassName: 'text-blue-400',
        href: '/dashboard/attendance/my',
        end: false,
        permission: 'ATTENDANCE_SELF_READ',
        icon: CalendarCheck,
      },
      {
        name: 'My Leave',
        iconClassName: 'text-amber-400',
        href: '/dashboard/leave/my',
        end: false,
        anyPermissions: ['LEAVE_REQUEST_SELF_READ', 'LEAVE_REQUEST_SELF_CREATE'],
        icon: CalendarDays,
      },
      {
        name: 'My Shift',
        iconClassName: 'text-purple-400',
        href: '/dashboard/my-shift',
        end: false,
        permission: 'SHIFT_SELF_READ',
        icon: Clock,
      },
                {
            name: 'Shift Swaps',
            iconClassName: 'text-indigo-400',
            href: '/dashboard/shifts/swap',
            end: false,
            anyPermissions: ['SHIFT_SWAP_CREATE', 'SHIFT_SWAP_REVIEW'],
            icon: ArrowLeftRight,
          },
          {
            name: 'My Regularizations',
        iconClassName: 'text-pink-400',
        href: '/dashboard/attendance/regularization',
        end: false,
        permission: 'ATTENDANCE_REGULARIZATION_SELF_CREATE',
        icon: FileClock,
      },
    ],
  },
  {
    key: 'people',
    title: 'People & Teams',
    icon: Users,
    iconClassName: 'text-purple-400',
    items: [
      {
        name: 'My Team',
        iconClassName: 'text-sky-400',
        href: '/dashboard/my-team',
        end: false,
        permission: 'EMPLOYEE_READ_TEAM',
        icon: Users,
      },
      {
        name: 'Employees',
        iconClassName: 'text-violet-400',
        href: '/dashboard/employees',
        end: false,
        permission: 'EMPLOYEE_READ',
        icon: UsersRound,
      },
      {
        name: 'Shifts',
        iconClassName: 'text-fuchsia-400',
        href: '/dashboard/shifts',
        end: false,
        permission: 'SHIFT_READ',
        icon: Clock,
      },
      {
        name: 'Shift Rotations',
        iconClassName: 'text-cyan-400',
        href: '/dashboard/shifts/rotation-patterns',
        end: false,
        permission: 'SHIFT_READ',
        icon: Layers,
      },
    ],
  },
  {
    key: 'approvals',
    title: 'Approvals & Reviews',
    icon: CheckSquare,
    iconClassName: 'text-amber-400',
    items: [
      {
        name: 'Leave Approvals',
        iconClassName: 'text-green-400',
        href: '/dashboard/leave/approvals',
        end: false,
        permission: 'LEAVE_REQUEST_APPROVE',
        icon: CheckCheck,
      },
      {
        name: 'Attendance Review',
        iconClassName: 'text-orange-400',
        href: '/dashboard/attendance/records',
        end: false,
        anyPermissions: ['ATTENDANCE_READ', 'ATTENDANCE_TEAM_READ'],
        icon: ClipboardList,
      },
      {
        name: 'Regularization Review',
        iconClassName: 'text-rose-400',
        href: '/dashboard/attendance/regularization/review',
        end: false,
        permission: 'ATTENDANCE_REGULARIZATION_REVIEW',
        icon: ClipboardCheck,
      },
      {
        name: 'Overtime',
        iconClassName: 'text-cyan-400',
        href: '/dashboard/attendance/overtime',
        end: false,
        permission: 'ATTENDANCE_READ',
        icon: Clock,
      },
      {
        name: 'Missing Punches',
        iconClassName: 'text-amber-400',
        href: '/dashboard/attendance/missing-punches',
        end: false,
        permission: 'ATTENDANCE_READ',
        icon: FileClock,
      },
    ],
  },
  {
    key: 'time-leave',
    title: 'Time & Leave Setup',
    icon: CalendarClock,
    iconClassName: 'text-pink-400',
    items: [
      {
        name: 'Attendance Policy',
        iconClassName: 'text-cyan-400',
        href: '/dashboard/attendance/policy',
        end: false,
        permission: 'ATTENDANCE_POLICY_READ',
        icon: ShieldCheck,
      },
      {
        name: 'Holidays',
        iconClassName: 'text-amber-300',
        href: '/dashboard/attendance/holidays',
        end: false,
        permission: 'ATTENDANCE_POLICY_READ',
        icon: CalendarDays,
      },
      {
        name: 'Period Locks',
        iconClassName: 'text-red-400',
        href: '/dashboard/attendance/period-locks',
        end: false,
        permission: 'ATTENDANCE_PERIOD_LOCK_WRITE',
        icon: Lock,
      },
      {
        name: 'Leave Types',
        iconClassName: 'text-teal-400',
        href: '/dashboard/leave/types',
        end: false,
        permission: 'LEAVE_TYPE_READ',
        icon: FileText,
      },
      {
        name: 'Leave Policies',
        iconClassName: 'text-lime-400',
        href: '/dashboard/leave/policies',
        end: false,
        permission: 'LEAVE_POLICY_READ',
        icon: ShieldCheck,
      },
      {
        name: 'Statutory Leave',
        iconClassName: 'text-rose-300',
        href: '/dashboard/leave/policies/maternity',
        end: false,
        permission: 'LEAVE_POLICY_READ',
        icon: ShieldCheck,
      },
      {
        name: 'Leave Encashment',
        iconClassName: 'text-emerald-400',
        href: '/dashboard/leave/encashment',
        end: false,
        anyPermissions: ['LEAVE_BALANCE_ADJUST', 'LEAVE_REQUEST_SELF_CREATE'],
        icon: Wallet,
      },
      {
        name: 'Leave Balances',
        iconClassName: 'text-violet-300',
        href: '/dashboard/leave/balances',
        end: false,
        anyPermissions: [
          'LEAVE_BALANCE_READ',
          'LEAVE_BALANCE_READ_TEAM',
          'LEAVE_BALANCE_ADJUST',
          'LEAVE_BALANCE_INITIALIZE',
        ],
        icon: Wallet,
      },
    ],
  },
  {
    key: 'organization',
    title: 'Organization',
    icon: Building2,
    iconClassName: 'text-indigo-400',
    items: [
      {
        name: 'Org Masters',
        iconClassName: 'text-indigo-400',
        href: '/dashboard/organization/structure',
        end: false,
        anyPermissions: [
          'ORG_DEPARTMENT_READ',
          'ORG_DIVISION_READ',
          'ORG_TEAM_READ',
          'ORG_JOB_GRADE_READ',
          'ORG_COST_CENTER_READ',
          'ORG_POSITION_READ',
        ],
        icon: Layers,
      },
      {
        name: 'Org Chart',
        iconClassName: 'text-cyan-400',
        href: '/dashboard/organization/chart',
        end: false,
        permission: 'ORG_CHART_READ',
        icon: GitBranch,
      },
      {
        name: 'Organization Profile',
        iconClassName: 'text-indigo-400',
        href: '/dashboard/organization/profile',
        end: false,
        permission: 'ORG_PROFILE_READ',
        icon: Building2,
      },
      {
        name: 'Departments',
        iconClassName: 'text-blue-400',
        href: '/dashboard/organization/departments',
        end: false,
        permission: 'ORG_DEPARTMENT_READ',
        icon: Layers,
      },
      {
        name: 'Designations',
        iconClassName: 'text-purple-400',
        href: '/dashboard/organization/designations',
        end: false,
        permission: 'ORG_DESIGNATION_READ',
        icon: Briefcase,
      },
      {
        name: 'Branches',
        iconClassName: 'text-teal-400',
        href: '/dashboard/organization/branches',
        end: false,
        permission: 'ORG_BRANCH_READ',
        icon: MapPin,
      },
      {
        name: 'Work Locations',
        iconClassName: 'text-sky-400',
        href: '/dashboard/organization/work-locations',
        end: false,
        permission: 'ORG_WORK_LOCATION_READ',
        icon: Building2,
      },
      {
        name: 'Employment Types',
        iconClassName: 'text-orange-400',
        href: '/dashboard/organization/employment-types',
        end: false,
        permission: 'ORG_EMPLOYMENT_TYPE_READ',
        icon: FileText,
      },
      {
        name: 'Notification Overrides',
        iconClassName: 'text-sky-400',
        href: '/dashboard/settings/notifications',
        end: false,
        permission: 'TENANT_NOTIFICATION_READ',
        icon: Bell,
      },
      {
        name: 'Roles & Permissions',
        iconClassName: 'text-indigo-400',
        href: '/dashboard/settings/roles',
        end: false,
        permission: 'TENANT_SETTINGS_MANAGE',
        icon: ShieldCheck,
      },
      {
        name: 'Subscription & Usage',
        iconClassName: 'text-emerald-400',
        href: '/dashboard/settings/subscription',
        end: false,
        permission: 'TENANT_SETTINGS_MANAGE',
        icon: Wallet,
      },
    ],
  },
  {
    key: 'system',
    title: 'System & Logs',
    icon: ShieldCheck,
    iconClassName: 'text-slate-400',
    items: [
      {
        name: 'Operations',
        iconClassName: 'text-blue-400',
        href: '/dashboard/operations',
        end: false,
        permission: 'SCHEDULER_JOB_RUN',
        icon: Activity,
      },
      {
        name: 'Audit Log',
        iconClassName: 'text-slate-400',
        href: '/dashboard/audit-log',
        end: false,
        permission: 'AUDIT_LOG_READ',
        icon: ScrollText,
      },
    ],
  },
  {
    key: 'platform',
    title: 'Platform',
    icon: Layers,
    iconClassName: 'text-rose-400',
    items: [
      {
        name: 'Tenants',
        iconClassName: 'text-cyan-400',
        href: '/dashboard/platform/tenants',
        end: false,
        roles: ['PLATFORM_ADMIN'],
        icon: Building2,
      },
      {
        name: 'Global Masters',
        iconClassName: 'text-indigo-400',
        href: '/dashboard/platform/masters',
        end: false,
        roles: ['PLATFORM_ADMIN'],
        icon: Layers,
      },
      {
        name: 'Subscription Plans',
        iconClassName: 'text-emerald-400',
        href: '/dashboard/platform/plans',
        end: false,
        roles: ['PLATFORM_ADMIN'],
        icon: Wallet,
      },
      {
        name: 'Notification Templates',
        iconClassName: 'text-sky-400',
        href: '/dashboard/platform/notifications',
        end: false,
        roles: ['PLATFORM_ADMIN'],
        icon: Bell,
      },
      {
        name: 'Workflow Templates',
        iconClassName: 'text-violet-400',
        href: '/dashboard/platform/workflows',
        end: false,
        roles: ['PLATFORM_ADMIN'],
        icon: GitBranch,
      },
      {
        name: 'Platform Audit',
        iconClassName: 'text-amber-400',
        href: '/dashboard/platform/audit',
        end: false,
        roles: ['PLATFORM_ADMIN'],
        icon: ScrollText,
      },
      {
        name: 'System Health',
        iconClassName: 'text-green-400',
        href: '/dashboard/health',
        end: false,
        roles: ['PLATFORM_ADMIN'],
        icon: ShieldCheck,
      },
    ],
  },
]

const COLLAPSE_KEY = 'vrevium.sidebar.collapsed'

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === 'true'
  } catch {
    return false
  }
}

function isHrefActive(pathname: string, href: string, end: boolean): boolean {
  return end ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)
}

// Formatters are module constants so the once-a-second tick never rebuilds
// them. `en-GB` keeps the zero-padded day; `en-US` gives the `PM` meridiem.
const SIDEBAR_DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})
const SIDEBAR_SHORT_DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
})
const SIDEBAR_TIME_FORMAT = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
})

interface SidebarClock {
  /** `Tue, 08 Dec 2026` */
  date: string
  /** `08 Dec` — the collapsed rail has no room for the full date. */
  shortDate: string
  /** `10:46 PM` */
  time: string
}

function formatSidebarClock(date: Date): SidebarClock {
  return {
    date: SIDEBAR_DATE_FORMAT.format(date),
    shortDate: SIDEBAR_SHORT_DATE_FORMAT.format(date),
    time: SIDEBAR_TIME_FORMAT.format(date),
  }
}

function groupKeyForPath(pathname: string): string | null {
  const group = NAVIGATION_GROUPS.find((candidate) =>
    candidate.items.some((item) => isHrefActive(pathname, item.href, item.end)),
  )
  return group?.key ?? null
}

interface SidebarFlyoutProps {
  group: NavigationGroup
  top: number
  /** Set when the popup was opened from the keyboard so it can take focus. */
  initialFocus: 'first' | 'last' | null
  onHoverChange: (hovering: boolean) => void
  onNavigate: () => void
  onDismiss: () => void
}

/**
 * Collapsed-rail flyout. `position: fixed` keeps it above the page and outside
 * the scroll container that would otherwise clip it; the layout clamps `top`
 * so a tall group never falls off the viewport. Arrow keys, Home/End and Escape
 * give the popup menu-style keyboard control once it holds focus.
 */
function SidebarFlyout({
  group,
  top,
  initialFocus,
  onHoverChange,
  onNavigate,
  onDismiss,
}: SidebarFlyoutProps) {
  const listRef = useRef<HTMLUListElement | null>(null)
  const focusTaken = useRef(false)
  const titleId = `sidebar-flyout-title-${group.key}`

  // A ref callback rather than an effect: a keyboard open needs focus as soon as
  // the list exists, and `focusTaken` stops later renders (the clock ticks once
  // a second) from dragging focus back to the first item.
  const attachList = (node: HTMLUListElement | null) => {
    listRef.current = node
    if (!node || !initialFocus || focusTaken.current) {
      return
    }
    focusTaken.current = true
    const links = node.querySelectorAll<HTMLAnchorElement>('a[href]')
    const target = initialFocus === 'first' ? links[0] : links[links.length - 1]
    target?.focus()
  }

  const focusLink = (where: 'first' | 'last' | 'next' | 'prev') => {
    const links = listRef.current?.querySelectorAll<HTMLAnchorElement>('a[href]')
    if (!links || links.length === 0) {
      return
    }
    if (where === 'first' || where === 'last') {
      links[where === 'first' ? 0 : links.length - 1]?.focus()
      return
    }
    const index = Array.prototype.findIndex.call(
      links,
      (link: HTMLAnchorElement) => link === document.activeElement,
    )
    const step = where === 'next' ? 1 : -1
    const nextIndex = index === -1 ? 0 : Math.min(Math.max(index + step, 0), links.length - 1)
    links[nextIndex]?.focus()
  }

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onDismiss()
      return
    }
    if (
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return
    }
    event.preventDefault()
    if (event.key === 'ArrowDown') {
      focusLink('next')
    } else if (event.key === 'ArrowUp') {
      focusLink('prev')
    } else if (event.key === 'Home') {
      focusLink('first')
    } else {
      focusLink('last')
    }
  }

  return (
    <div
      id="sidebar-flyout"
      data-sidebar-flyout=""
      role="group"
      aria-labelledby={titleId}
      style={{ top, left: '4.75rem' }}
      className="sidebar-scrollbar fixed z-50 max-h-[calc(100vh-1rem)] w-52 overflow-y-auto rounded-lg border border-white/10 bg-brand-navy p-1.5 shadow-xl ring-1 ring-black/30"
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      onKeyDown={handleKeyDown}
    >
      <p
        id={titleId}
        className="px-3 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-white/50"
      >
        {group.title}
      </p>
      <ul ref={attachList} className="space-y-0.5">
        {group.items.map((item) => {
          const Icon = item.icon
          return (
            <li key={item.href}>
              <NavLink
                to={item.href}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `flex items-center gap-2 rounded-md px-3 py-2 text-[13px] font-medium transition-colors ${
                    isActive
                      ? 'bg-white/10 text-white'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`
                }
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${item.iconClassName ?? 'text-slate-400'}`}
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span className="truncate">{item.name}</span>
              </NavLink>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** A header action that only exists for pages the user can actually open. */
const HEADER_ACTION_CLASS =
  'flex h-8 items-center justify-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue'

interface SearchEntry {
  name: string
  href: string
  /** Owning navigation group, shown as the result's secondary line. */
  groupTitle: string
  icon: LucideIcon
  iconClassName?: string
}

interface SearchResult {
  id: string
  name: string
  subtitle: string
  href: string
  icon: LucideIcon
  iconClassName?: string
}

/**
 * Header search. It filters the pages and actions this account can open (the
 * same gated tree the sidebar renders), searches employees through the
 * existing employee API when the caller has EMPLOYEE_READ, navigates on click
 * or Enter, and can be focused from anywhere with Ctrl+K (or `/`).
 */
function HeaderSearch({
  entries,
  onNavigate,
  canSearchEmployees,
}: {
  entries: SearchEntry[]
  onNavigate: (href: string) => void
  canSearchEmployees: boolean
}) {
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [query])

  const trimmed = query.trim().toLowerCase()
  const pageResults: SearchResult[] = trimmed
    ? entries
        .filter((entry) => entry.name.toLowerCase().includes(trimmed))
        .slice(0, 6)
        .map((entry) => ({
          id: `page-${entry.name}-${entry.href}`,
          name: entry.name,
          subtitle: entry.groupTitle,
          href: entry.href,
          icon: entry.icon,
          iconClassName: entry.iconClassName,
        }))
    : []

  const employeesQuery = useQuery({
    queryKey: ['header-employee-search', debounced],
    queryFn: () => fetchEmployees({ page: 0, size: 5, q: debounced }),
    enabled: canSearchEmployees && debounced.length >= 2,
    staleTime: 30_000,
    retry: false,
  })

  const employeeResults: SearchResult[] =
    canSearchEmployees && trimmed.length >= 2
      ? (employeesQuery.data?.content ?? []).map((employee) => ({
          id: `employee-${employee.employeeId}`,
          name: `${employee.firstName} ${employee.lastName}`.trim(),
          subtitle:
            [employee.employeeCode, employee.departmentName].filter(Boolean).join(' · ') ||
            'Employee',
          href: `/dashboard/employees/${employee.employeeId}`,
          icon: User,
          iconClassName: 'text-violet-500',
        }))
      : []

  const results = [...pageResults, ...employeeResults].slice(0, 10)
  const showResults = open && trimmed !== ''

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return
      }
      const isShortcut =
        (event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey)) ||
        (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey)
      if (!isShortcut) {
        return
      }
      event.preventDefault()
      inputRef.current?.focus()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  const choose = (entry: SearchResult) => {
    setQuery('')
    setDebounced('')
    setOpen(false)
    inputRef.current?.blur()
    onNavigate(entry.href)
  }

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setOpen(false)
      setQuery('')
      event.currentTarget.blur()
      return
    }
    if (results.length === 0) {
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((index) => (index + 1) % results.length)
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((index) => (index - 1 + results.length) % results.length)
      return
    }
    if (event.key === 'Enter' && showResults) {
      event.preventDefault()
      const entry = results[Math.min(activeIndex, results.length - 1)]
      if (entry) {
        choose(entry)
      }
    }
  }

  return (
    <div className="relative hidden w-full max-w-md md:block">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label="Search pages, modules and actions"
        aria-expanded={showResults}
        aria-controls="header-search-results"
        aria-autocomplete="list"
        aria-activedescendant={
          showResults && results.length > 0 ? `header-search-result-${activeIndex}` : undefined
        }
        value={query}
        placeholder="Search employees, modules, actions..."
        onChange={(event) => {
          setQuery(event.target.value)
          setActiveIndex(0)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
        className="h-9 w-full rounded-full border border-border-default bg-surface-muted pl-9 pr-16 text-sm text-text-primary placeholder:text-text-muted transition-colors focus:border-brand-blue/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-blue/15"
      />
      <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-border-default bg-white px-1.5 py-0.5 text-[10px] font-medium leading-none text-text-muted lg:block">
        Ctrl K
      </kbd>
      {showResults && (
        <div className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-border-default bg-white p-1 shadow-lg">
          {results.length === 0 ? (
            <p className="px-3 py-2 text-sm text-text-muted">
              {employeesQuery.isFetching && canSearchEmployees && trimmed.length >= 2
                ? 'Searching employees…'
                : `No results match “${query.trim()}”.`}
            </p>
          ) : (
            <ul id="header-search-results" role="listbox" aria-label="Search results">
              {results.map((entry, index) => {
                const Icon = entry.icon
                return (
                  <li key={entry.id} role="none">
                    <button
                      id={`header-search-result-${index}`}
                      type="button"
                      role="option"
                      aria-selected={index === activeIndex}
                      // Keep focus in the input so the click lands before blur closes the list.
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => choose(entry)}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                        index === activeIndex ? 'bg-surface-muted' : ''
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${entry.iconClassName ?? 'text-text-muted'}`}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-text-primary">
                          {entry.name}
                        </span>
                        <span className="block truncate text-xs text-text-muted">
                          {entry.subtitle}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Header notifications. There is no notification feed API yet, so the bell
 * reports real pending approval counts from the cached admin dashboard payload
 * and links to the matching approval queues.
 */
function HeaderNotifications({
  pendingLeave,
  pendingRegularizations,
  leaveTo,
  regularizationTo,
  countsLoaded,
}: {
  pendingLeave: number | null
  pendingRegularizations: number | null
  leaveTo?: string
  regularizationTo?: string
  /** False when an approver has no cached dashboard payload yet. */
  countsLoaded: boolean
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const items: { label: string; count: number; to: string }[] = []
  if (pendingLeave !== null && pendingLeave > 0 && leaveTo) {
    items.push({ label: 'Pending leave approvals', count: pendingLeave, to: leaveTo })
  }
  if (pendingRegularizations !== null && pendingRegularizations > 0 && regularizationTo) {
    items.push({
      label: 'Pending regularizations',
      count: pendingRegularizations,
      to: regularizationTo,
    })
  }
  const count = items.reduce((sum, item) => sum + item.count, 0)

  const close = (restoreFocus = false) => {
    setOpen(false)
    if (restoreFocus) {
      buttonRef.current?.focus()
    }
  }

  useEffect(() => {
    if (!open) {
      return
    }
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    // Move focus into the popover so keyboard and screen-reader users reach it.
    const firstLink = panelRef.current?.querySelector<HTMLElement>('a[href]')
    ;(firstLink ?? panelRef.current)?.focus()
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      close(true)
      return
    }
    if (event.key !== 'Tab') {
      return
    }
    const root = containerRef.current
    if (!root) {
      return
    }
    const focusables = Array.from(
      root.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]')
    )
    if (focusables.length === 0) {
      return
    }
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    if (!first || !last) {
      return
    }
    if (event.shiftKey) {
      if (document.activeElement === first || !root.contains(document.activeElement)) {
        event.preventDefault()
        last.focus()
      }
    } else if (document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div ref={containerRef} className="relative" onKeyDown={handleKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={count > 0 ? `Notifications, ${count} pending approvals` : 'Notifications'}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? 'header-notifications-panel' : undefined}
        onClick={() => setOpen((value) => !value)}
        className={`${HEADER_ACTION_CLASS} relative w-8 px-0`}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {count > 0 && (
          <span
            className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-none text-white"
            aria-hidden="true"
          >
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>
      {open && (
        <div
          id="header-notifications-panel"
          ref={panelRef}
          role="dialog"
          aria-label="Notifications"
          tabIndex={-1}
          className="absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border border-border-default bg-white p-2 shadow-lg focus:outline-none"
        >
          <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
            Pending approvals
          </p>
          {!countsLoaded && items.length === 0 ? (
            <p className="px-2 py-2 text-sm text-text-muted">
              Pending approval counts load with the dashboard.
            </p>
          ) : items.length === 0 ? (
            <p className="px-2 py-2 text-sm text-text-muted">You&apos;re all caught up.</p>
          ) : (
            <ul className="space-y-0.5">
              {items.map((item) => (
                <li key={item.label}>
                  <Link
                    to={item.to}
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-sm text-text-primary hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-blue"
                  >
                    <span>{item.label}</span>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                      {item.count}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, logout } = useAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(readCollapsed)
  // The open accordion group is stored with the history entry it was chosen on,
  // so a navigation always opens the group that owns the new URL without an
  // effect (and a manual toggle never survives a page change).
  const [openGroup, setOpenGroup] = useState<{ entryKey: string; key: string | null }>({
    entryKey: location.key,
    key: groupKeyForPath(location.pathname),
  })
  const [flyout, setFlyout] = useState<{
    key: string
    top: number
    entryKey: string
    focus: 'first' | 'last' | null
  } | null>(null)
  const flyoutCloseTimer = useRef<number | null>(null)
  // Live header clock: one interval for the shell, cleared on unmount.
  const [now, setNow] = useState<Date>(() => new Date())

  // Shares the AdminDashboard query cache without starting a second request.
  // The badge is only shown to tenant administrators who can act on approvals.
  const isAdminDashboard = user ? dashboardKindForRoles(user.roles) === 'admin' : false
  const canSeeApprovalBadges =
    isAdminDashboard &&
    ((user?.permissions.includes('LEAVE_REQUEST_APPROVE') ?? false) ||
      (user?.permissions.includes('ATTENDANCE_REGULARIZATION_REVIEW') ?? false))
  const badgeQuery = useQuery({
    queryKey: ['dashboard', 'admin'],
    queryFn: fetchAdminDashboard,
    enabled: false,
    staleTime: 60_000,
  })
  const pendingLeaveBadge = canSeeApprovalBadges
    ? (badgeQuery.data?.leave?.pendingApprovals ?? null)
    : null
  const pendingRegularizationBadge = canSeeApprovalBadges
    ? (badgeQuery.data?.pendingRegularizations ?? null)
    : null
  const pendingApprovalBadge =
    (pendingLeaveBadge ?? 0) + (pendingRegularizationBadge ?? 0)

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(intervalId)
  }, [])

  const sidebarClock = formatSidebarClock(now)

  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSE_KEY, String(collapsed))
    } catch {
      // Storage can be unavailable (private mode); the preference is cosmetic.
    }
  }, [collapsed])

  // The group that owns the current URL is always the open one, so the active
  // page is visible after navigating (from a flyout, the header or a link).
  const activeGroupKey = groupKeyForPath(location.pathname)
  const expandedGroup = openGroup.entryKey === location.key ? openGroup.key : activeGroupKey
  // A flyout belongs to the entry it was opened on, so any navigation dismisses it.
  const activeFlyout = flyout?.entryKey === location.key ? flyout : null

  const cancelFlyoutClose = () => {
    if (flyoutCloseTimer.current !== null) {
      window.clearTimeout(flyoutCloseTimer.current)
      flyoutCloseTimer.current = null
    }
  }

  const showFlyout = (
    key: string,
    triggerTop: number,
    focus: 'first' | 'last' | null = null,
  ) => {
    cancelFlyoutClose()
    const maxTop = Math.max(window.innerHeight - 320, 8)
    setFlyout({
      key,
      top: Math.min(Math.max(triggerTop - 8, 8), maxTop),
      entryKey: location.key,
      focus,
    })
  }

  // Escape inside the popup closes it and hands focus back to its rail button.
  const dismissFlyout = () => {
    const key = activeFlyout?.key
    setFlyout(null)
    if (key) {
      document.getElementById(`sidebar-flyout-trigger-${key}`)?.focus()
    }
  }

  // Arrow keys on the rail button move into an already open popup, or open it
  // at the first/last item when it is still closed.
  const focusFlyoutEdge = (where: 'first' | 'last') => {
    const links = document
      .getElementById('sidebar-flyout')
      ?.querySelectorAll<HTMLAnchorElement>('a[href]')
    if (!links || links.length === 0) {
      return false
    }
    links[where === 'first' ? 0 : links.length - 1]?.focus()
    return true
  }

  const scheduleFlyoutClose = () => {
    cancelFlyoutClose()
    flyoutCloseTimer.current = window.setTimeout(() => setFlyout(null), 120)
  }

  useEffect(() => cancelFlyoutClose, [])

  useEffect(() => {
    if (!activeFlyout) {
      return
    }
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target?.closest('[data-sidebar-flyout]') ||
        target?.closest('[data-flyout-trigger]')
      ) {
        return
      }
      setFlyout(null)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFlyout(null)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [activeFlyout])

  const canAccess = (item: NavigationItem): boolean => {
    const roleMatch = item.roles?.some((role) => user?.roles.includes(role)) ?? false
    const permissionMatch = item.permission
      ? (user?.permissions.includes(item.permission) ?? false)
      : false
    const anyMatch = item.anyPermissions?.some((permission) => user?.permissions.includes(permission)) ?? false
    // An item without any gate (the Dashboard home link) is available to every
    // authenticated user; the route itself decides what to render.
    const ungated = !item.roles && !item.permission && !item.anyPermissions
    return roleMatch || permissionMatch || anyMatch || ungated
  }

  // Gate every item first, then drop any group left empty (NAV-001, SEC-002).
  const visibleGroups = NAVIGATION_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(canAccess),
  })).filter((group) => group.items.length > 0)

  const visibleItems = [...visibleGroups.flatMap((group) => group.items), DASHBOARD_ITEM]
  const currentItem = visibleItems
    .filter((item) => isHrefActive(location.pathname, item.href, item.end))
    .sort((a, b) => b.href.length - a.href.length)[0]
  const currentGroup = currentItem
    ? visibleGroups.find((group) => group.items.includes(currentItem))
    : undefined

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  const tenantContextName = user?.tenantDisplayName ?? user?.tenantSlug ?? null
  const tenantLabel = tenantContextName ?? 'Platform Administration'
  const displayName = user?.fullName || user?.email || 'User'

  const accountMenuItems = user
    ? [
        ...(user.permissions.includes('EMPLOYEE_READ_SELF')
          ? [{ label: 'My profile', onSelect: () => navigate('/dashboard/my-profile') }]
          : []),
        ...(user.permissions.includes('EMPLOYEE_READ_TEAM')
          ? [{ label: 'My team', onSelect: () => navigate('/dashboard/my-team') }]
          : []),
        {
          label: 'Sign out',
          destructive: true,
          icon: <LogOut className="h-4 w-4" aria-hidden="true" />,
          onSelect: () => void handleLogout(),
        },
      ]
    : []

  // The header dropdown is its own list: it points at the profile page and a
  // settings placeholder, so it stays useful even for self-service accounts.
  const headerMenuItems = user
    ? [
        {
          label: 'Profile',
          icon: <User className="h-3.5 w-3.5" aria-hidden="true" />,
          onSelect: () => navigate('/dashboard/my-profile'),
        },
        {
          label: 'Account Settings',
          icon: <Settings className="h-3.5 w-3.5" aria-hidden="true" />,
          onSelect: () => navigate('/dashboard/my-profile'),
        },
        {
          label: 'Sign out',
          className: 'text-red-500 hover:bg-red-50',
          separatorBefore: true,
          icon: <LogOut className="h-3.5 w-3.5" aria-hidden="true" />,
          onSelect: () => void handleLogout(),
        },
      ]
    : []

  const roleLabel = primaryRoleLabel(user?.roles ?? [])
  const permissions = user?.permissions ?? []
  const can = (permission: string) => permissions.includes(permission)
  const actionEntries: SearchEntry[] = [
    ...(can('EMPLOYEE_WRITE')
      ? [
          {
            name: 'Add Employee',
            href: '/dashboard/employees/new',
            groupTitle: 'Quick action',
            icon: UserPlus,
            iconClassName: 'text-blue-500',
          },
        ]
      : []),
    ...(can('LEAVE_REQUEST_APPROVE')
      ? [
          {
            name: 'Manage Leave',
            href: '/dashboard/leave/approvals',
            groupTitle: 'Quick action',
            icon: CalendarDays,
            iconClassName: 'text-emerald-500',
          },
        ]
      : []),
    ...(can('LEAVE_REQUEST_APPROVE') || can('ATTENDANCE_REGULARIZATION_REVIEW')
      ? [
          {
            name: 'View Approvals',
            href: can('LEAVE_REQUEST_APPROVE')
              ? '/dashboard/leave/approvals'
              : '/dashboard/attendance/regularization/review',
            groupTitle: 'Quick action',
            icon: CheckCheck,
            iconClassName: 'text-amber-500',
          },
        ]
      : []),
    ...(can('AUDIT_LOG_READ') || can('ATTENDANCE_READ')
      ? [
          {
            // There is no reports module yet, so the label names the real target.
            name: can('AUDIT_LOG_READ') ? 'Audit Log' : 'Attendance Records',
            href: can('AUDIT_LOG_READ')
              ? '/dashboard/audit-log'
              : '/dashboard/attendance/records',
            groupTitle: 'Quick action',
            icon: can('AUDIT_LOG_READ') ? ScrollText : ClipboardList,
            iconClassName: 'text-violet-500',
          },
        ]
      : []),
    ...(can('ORG_PROFILE_READ') || can('ORG_DEPARTMENT_READ')
      ? [
          {
            name: 'Organization Setup',
            href: can('ORG_PROFILE_READ')
              ? '/dashboard/organization/profile'
              : '/dashboard/organization/structure',
            groupTitle: 'Quick action',
            icon: Settings2,
            iconClassName: 'text-cyan-500',
          },
        ]
      : []),
  ]
  const actionSearchEntries = actionEntries.filter(
    (action) =>
      !visibleItems.some(
        (item) => item.name === action.name && item.href === action.href
      )
  )
  const searchEntries: SearchEntry[] = [
    {
      name: DASHBOARD_ITEM.name,
      href: DASHBOARD_ITEM.href,
      groupTitle: 'Overview',
      icon: DASHBOARD_ITEM.icon,
      iconClassName: DASHBOARD_ICON_CLASS,
    },
    ...visibleGroups.flatMap((group) =>
      group.items.map((item) => ({
        name: item.name,
        href: item.href,
        groupTitle: group.title,
        icon: item.icon,
        iconClassName: item.iconClassName,
      })),
    ),
    ...actionSearchEntries,
  ]
  const sidebarContent = (isCollapsed: boolean, closeOnNavigate: boolean) => {
    const closeDrawer = closeOnNavigate ? () => setSidebarOpen(false) : undefined
    const flyoutGroup = activeFlyout
      ? visibleGroups.find((group) => group.key === activeFlyout.key)
      : undefined

    return (
      <>
        {isCollapsed ? (
          <div className="flex shrink-0 flex-col items-center gap-1.5 border-b border-white/10 px-2 py-3">
            <Link
              to="/dashboard"
              aria-label="VREVIUM HRIS dashboard"
              className="flex items-center justify-center"
            >
              <img
                src="/brand/vrevium-hris-icon.png"
                alt="VREVIUM HRIS"
                className="h-8 w-8 rounded-lg object-contain"
              />
            </Link>
            <div className="flex flex-col items-center text-center text-[10px] font-medium leading-tight tracking-wide text-white/60 tabular-nums">
              <span>{sidebarClock.shortDate}</span>
              <span className="text-white/75">{sidebarClock.time}</span>
            </div>
          </div>
        ) : (
          <div className="shrink-0 border-b border-white/10 px-4 py-4">
            <div className="relative flex w-full items-center justify-center">
              <Link
                to="/dashboard"
                className="flex min-w-0 items-center justify-center"
                aria-label="VREVIUM HRIS dashboard"
                onClick={closeDrawer}
              >
                <img
                  src="/brand/vrevium-hris-logo-transparent.png"
                  alt="VREVIUM HRIS"
                  className="h-10 w-auto object-contain"
                />
              </Link>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="absolute right-0 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
                aria-label="Close navigation"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-2.5 flex flex-col items-center gap-1 text-center tabular-nums">
              <p className="text-xs font-medium tracking-wide text-white/70">
                {sidebarClock.date}
              </p>
              <p className="text-sm font-semibold tracking-wide text-white/85">
                {sidebarClock.time}
              </p>
            </div>
          </div>
        )}

        <nav
          className="sidebar-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 py-4"
          aria-label="Main navigation"
          onScroll={() => {
            // A scrolled rail would leave the popup pinned to the wrong row.
            if (activeFlyout) {
              setFlyout(null)
            }
          }}
        >
          <h2 id="sidebar-title" className="sr-only">
            Main navigation
          </h2>

          {isCollapsed ? (
            <ul className="flex flex-col items-center gap-1">
              <li className="w-full">
                <Tooltip label={DASHBOARD_ITEM.name} delay={200}>
                  <NavLink
                    to={DASHBOARD_ITEM.href}
                    end={DASHBOARD_ITEM.end}
                    aria-label={DASHBOARD_ITEM.name}
                    className={({ isActive }) =>
                      `flex h-10 w-full items-center justify-center rounded-lg transition-colors ${
                        isActive
                          ? 'bg-white/10 text-white'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`
                    }
                  >
                    <LayoutDashboard
                      className={`h-5 w-5 ${DASHBOARD_ICON_CLASS}`}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  </NavLink>
                </Tooltip>
              </li>
              {visibleGroups.map((group) => {
                const Icon = group.icon
                const groupActive = group.items.some((item) =>
                  isHrefActive(location.pathname, item.href, item.end),
                )
                const isOpen = activeFlyout?.key === group.key
                return (
                  <li key={group.key} className="w-full">
                    <button
                      type="button"
                      id={`sidebar-flyout-trigger-${group.key}`}
                      data-flyout-trigger=""
                      aria-label={group.title}
                      aria-haspopup="true"
                      aria-expanded={isOpen}
                      aria-controls={isOpen ? 'sidebar-flyout' : undefined}
                      onMouseEnter={(event) =>
                        showFlyout(group.key, event.currentTarget.getBoundingClientRect().top)
                      }
                      onMouseLeave={scheduleFlyoutClose}
                      onKeyDown={(event) => {
                        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
                          return
                        }
                        event.preventDefault()
                        const where = event.key === 'ArrowDown' ? 'first' : 'last'
                        // Only an already open popup can take focus here; the
                        // closed case waits for the mount ref callback.
                        if (isOpen) {
                          focusFlyoutEdge(where)
                          return
                        }
                        showFlyout(
                          group.key,
                          event.currentTarget.getBoundingClientRect().top,
                          where,
                        )
                      }}
                      onClick={(event) => {
                        if (isOpen) {
                          setFlyout(null)
                          return
                        }
                        showFlyout(
                          group.key,
                          event.currentTarget.getBoundingClientRect().top,
                        )
                      }}
                      className={`relative flex h-10 w-full items-center justify-center rounded-lg transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-teal ${
                        isOpen || groupActive
                          ? 'bg-brand-teal/15 text-white'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <Icon
                        className={`h-5 w-5 ${group.iconClassName}`}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      {group.key === 'approvals' && pendingApprovalBadge > 0 && (
                        <span
                          className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <ul className="space-y-1">
              <li>
                <NavLink
                  to={DASHBOARD_ITEM.href}
                  end={DASHBOARD_ITEM.end}
                  onClick={closeDrawer}
                  className={({ isActive }) =>
                    `flex items-center gap-2 rounded-lg border-l-4 py-2 pl-2.5 pr-2 text-[13px] font-medium transition-colors ${
                      isActive
                        ? 'border-brand-teal bg-brand-teal/15 text-white'
                        : 'border-transparent text-slate-300 hover:bg-white/5 hover:text-white'
                    }`
                  }
                >
                  <LayoutDashboard
                    className={`h-[18px] w-[18px] shrink-0 ${DASHBOARD_ICON_CLASS}`}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span className="truncate">{DASHBOARD_ITEM.name}</span>
                </NavLink>
              </li>

              {visibleGroups.map((group) => {
                const Icon = group.icon
                const isOpen = expandedGroup === group.key
                const groupActive = group.items.some((item) =>
                  isHrefActive(location.pathname, item.href, item.end),
                )
                return (
                  <li key={group.key}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`sidebar-group-${group.key}`}
                      onClick={() =>
                        setOpenGroup({
                          entryKey: location.key,
                          key: isOpen ? null : group.key,
                        })
                      }
                      className={`flex w-full items-center gap-2 rounded-lg border-l-4 border-transparent py-2 pl-2.5 pr-2 text-[13px] font-medium transition-colors ${
                        isOpen || groupActive
                          ? 'text-white'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <Icon
                        className={`h-[18px] w-[18px] shrink-0 ${group.iconClassName}`}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      <span className="flex-1 truncate text-left">{group.title}</span>
                      {group.key === 'approvals' && pendingApprovalBadge > 0 && (
                        <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                          {pendingApprovalBadge > 99 ? '99+' : pendingApprovalBadge}
                        </span>
                      )}
                      <ChevronDown
                        className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    <div
                      id={`sidebar-group-${group.key}`}
                      inert={!isOpen}
                      className={`grid transition-all duration-200 ease-in-out ${
                        isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                      }`}
                    >
                      <ul className="ml-2 space-y-0.5 overflow-hidden pt-0.5">
                        {group.items.map((item) => {
                          const ItemIcon = item.icon
                          return (
                            <li key={item.href}>
                              <NavLink
                                to={item.href}
                                end={item.end}
                                onClick={closeDrawer}
                                className={({ isActive }) =>
                                  `flex items-center gap-1.5 rounded-lg border-l-4 py-1.5 pl-2.5 pr-2 text-xs transition-colors ${
                                    isActive
                                      ? 'border-brand-teal bg-brand-teal/15 font-medium text-white'
                                      : 'border-transparent text-slate-300 hover:bg-white/5 hover:text-white'
                                  }`
                                }
                              >
                                <ItemIcon
                                  className={`h-3.5 w-3.5 shrink-0 ${
                                    item.iconClassName ?? 'text-slate-400'
                                  }`}
                                  strokeWidth={2}
                                  aria-hidden="true"
                                />
                                <span>{item.name}</span>
                              </NavLink>
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </nav>

        {isCollapsed && activeFlyout && flyoutGroup && (
          <SidebarFlyout
            key={flyoutGroup.key}
            group={flyoutGroup}
            top={activeFlyout.top}
            initialFocus={activeFlyout.focus}
            onDismiss={dismissFlyout}
            onHoverChange={(hovering) => {
              if (hovering) {
                cancelFlyoutClose()
              } else {
                scheduleFlyoutClose()
              }
            }}
            onNavigate={() => setFlyout(null)}
          />
        )}

        <div className="shrink-0 border-t border-white/10 p-3">
          {user && (
            <Menu
              label="Account menu"
              align="left"
              placement="top"
              triggerClassName={`w-full px-2 py-2 hover:bg-white/10 ${
                isCollapsed ? 'lg:justify-center lg:px-0' : ''
              }`}
              trigger={
                <>
                  <Avatar name={displayName} />
                  <span className={`min-w-0 text-left ${isCollapsed ? 'lg:hidden' : ''}`}>
                    <span className="block truncate text-sm font-medium text-white">
                      {displayName}
                    </span>
                    <span className="block truncate text-xs text-slate-400">
                      {roleLabel || tenantLabel}
                    </span>
                  </span>
                </>
              }
              items={accountMenuItems}
            />
          )}
          {/* Collapsed rail shows the avatar only; Sign out lives in the menu above. */}
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            className={`mt-1 flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white ${
              isCollapsed ? 'lg:hidden' : ''
            }`}
          >
            <LogOut className="h-[18px] w-[18px] shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>Sign Out</span>
          </button>
          <p
            className={`mt-2 text-center text-[10px] tracking-wide text-slate-500 ${
              isCollapsed ? 'lg:hidden' : ''
            }`}
          >
            VREVIUM-HRIS v1.0.0
          </p>
        </div>
      </>
    )
  }

  return (
    <div className="min-h-screen bg-surface-bg">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-brand-blue focus:shadow-lg"
      >
        Skip to content
      </a>

      <aside
        aria-label="Main navigation"
        className={`fixed inset-y-0 left-0 z-40 hidden flex-col bg-brand-navy text-slate-300 transition-all duration-300 ease-in-out lg:flex ${
          collapsed ? 'lg:w-[68px]' : 'lg:w-[210px]'
        }`}
      >
        {sidebarContent(collapsed, false)}
      </aside>

      <Drawer open={sidebarOpen} onClose={() => setSidebarOpen(false)} labelledBy="sidebar-title">
        {sidebarContent(false, true)}
      </Drawer>

      <div
        className={`transition-all duration-300 ease-in-out ${
          collapsed ? 'lg:pl-[68px]' : 'lg:pl-[210px]'
        }`}
      >
        <header className="sticky top-0 z-30 border-b border-border-default bg-white">
          <div className="flex h-14 items-center gap-2 py-0 px-4 sm:gap-3 sm:px-6">
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                className="rounded-lg p-2 text-text-secondary hover:bg-surface-hover hover:text-text-primary lg:hidden"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open navigation"
                aria-expanded={sidebarOpen}
              >
                <MenuIcon className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="hidden rounded-lg p-2 text-text-secondary hover:bg-surface-hover hover:text-text-primary lg:inline-flex"
                onClick={() => setCollapsed((value) => !value)}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                aria-expanded={!collapsed}
              >
                {collapsed ? (
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            </div>

            <HeaderSearch
              entries={searchEntries}
              canSearchEmployees={can('EMPLOYEE_READ')}
              onNavigate={(href) => {
                setSidebarOpen(false)
                navigate(href)
              }}
            />

            <div className="ml-auto flex shrink-0 items-center gap-2">
              <HeaderNotifications
                pendingLeave={pendingLeaveBadge}
                pendingRegularizations={pendingRegularizationBadge}
                leaveTo={can('LEAVE_REQUEST_APPROVE') ? '/dashboard/leave/approvals' : undefined}
                regularizationTo={
                  can('ATTENDANCE_REGULARIZATION_REVIEW')
                    ? '/dashboard/attendance/regularization/review'
                    : undefined
                }
                countsLoaded={!canSeeApprovalBadges || badgeQuery.data !== undefined}
              />

              {can('ORG_PROFILE_READ') ? (
                <Link
                  to="/dashboard/organization/profile"
                  title="Organization profile"
                  className="hidden max-w-[13rem] items-center gap-1.5 rounded-full px-2 py-1 text-xs text-text-secondary transition-colors hover:bg-surface-muted xl:flex"
                >
                  <Building2 className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
                  <span className="truncate">{tenantLabel}</span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden="true" />
                </Link>
              ) : (
                <span className="hidden max-w-[13rem] items-center gap-1.5 rounded-full px-2 py-1 text-xs text-text-secondary xl:flex">
                  <Building2 className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
                  <span className="truncate">{tenantLabel}</span>
                </span>
              )}

              {user && (
                <Menu
                  label="Account menu"
                  panelClassName="w-56"
                  triggerClassName="gap-2 rounded-full px-1 py-0.5 hover:bg-surface-muted"
                  trigger={
                    <>
                      <Avatar name={displayName} />
                      <span className="hidden max-w-[9rem] truncate text-sm font-medium text-text-primary md:block">
                        {displayName}
                      </span>
                      <ChevronDown className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
                    </>
                  }
                  header={
                    <div className="border-b border-border-subtle px-3 py-2">
                      <p className="truncate text-sm font-semibold text-text-primary">{displayName}</p>
                      <p className="truncate text-[11px] text-text-secondary">{user.email}</p>
                      {tenantContextName && (
                        <p className="mt-0.5 truncate text-[11px] text-text-muted">
                          Tenant: {tenantContextName}
                        </p>
                      )}
                      {roleLabel && (
                        <span className="mt-1.5 inline-flex items-center rounded bg-blue-100 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-blue-700">
                          {roleLabel}
                        </span>
                      )}
                    </div>
                  }
                  items={headerMenuItems}
                />
              )}
            </div>
          </div>

          <div className="flex h-6 items-center gap-2 border-t border-border-subtle px-4 sm:px-6">
            <nav aria-label="Breadcrumb" className="min-w-0">
              <ol className="flex items-center gap-1 text-[11px] leading-none">
                <li className="min-w-0">
                  <Link
                    to="/dashboard"
                    aria-current={location.pathname === '/dashboard' ? 'page' : undefined}
                    className="text-text-muted transition-colors hover:text-text-primary"
                  >
                    Dashboard
                  </Link>
                </li>
                {currentGroup && (
                  <>
                    <li aria-hidden="true" className="flex items-center text-text-muted">
                      <ChevronRight className="h-3 w-3" />
                    </li>
                    <li className="truncate text-text-muted">{currentGroup.title}</li>
                  </>
                )}
                {currentItem && currentItem.href !== '/dashboard' && (
                  <>
                    <li aria-hidden="true" className="flex items-center text-text-muted">
                      <ChevronRight className="h-3 w-3" />
                    </li>
                    <li aria-current="page" className="truncate font-medium text-text-primary">
                      {currentItem.name}
                    </li>
                  </>
                )}
              </ol>
            </nav>
          </div>
        </header>

        {/* 56px action row + 24px breadcrumb row keeps short pages from scrolling. */}
        <main id="main" tabIndex={-1} className="min-h-[calc(100vh-5rem)] bg-surface-bg">
          <div className="mx-auto w-full max-w-[1440px] p-4 sm:p-6">
            <AppErrorBoundary>
              {/* FE-009: route modules are lazily imported; this boundary keeps
                  the shell and navigation visible while a page chunk loads. */}
              <Suspense fallback={<SkeletonPage />}>{children ?? <Outlet />}</Suspense>
            </AppErrorBoundary>
          </div>
        </main>
      </div>
    </div>
  )
}
