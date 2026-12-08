import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { Outlet, NavLink, Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileClock,
  FileText,
  LayoutDashboard,
  Layers,
  Lock,
  LogOut,
  MapPin,
  Menu as MenuIcon,
  ScrollText,
  ShieldCheck,
  User,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { AppErrorBoundary } from '../components/AppErrorBoundary'
import { Avatar } from '../components/ui/Avatar'
import { Drawer } from '../components/ui/Drawer'
import { Menu } from '../components/ui/Menu'
import { SkeletonPage } from '../components/ui/Skeleton'
import { Tooltip } from '../components/ui/Tooltip'

interface DashboardLayoutProps {
  children?: ReactNode
}

interface NavigationItem {
  name: string
  href: string
  end: boolean
  icon: LucideIcon
  permission?: string
  anyPermissions?: string[]
  roles?: string[]
}

interface NavigationSection {
  title: string
  items: NavigationItem[]
}

const mineNavigation: NavigationItem[] = [
  { name: 'My Dashboard', href: '/dashboard', end: true, icon: LayoutDashboard },
  { name: 'My Profile', href: '/dashboard/my-profile', end: false, permission: 'EMPLOYEE_READ_SELF', icon: User },
  { name: 'My Attendance', href: '/dashboard/attendance/my', end: false, permission: 'ATTENDANCE_SELF_READ', icon: CalendarCheck },
  { name: 'My Leave', href: '/dashboard/leave/my', end: false, anyPermissions: ['LEAVE_REQUEST_SELF_READ', 'LEAVE_REQUEST_SELF_CREATE'], icon: CalendarDays },
  { name: 'My Shift', href: '/dashboard/my-shift', end: false, permission: 'SHIFT_SELF_READ', icon: Clock },
  { name: 'My Team', href: '/dashboard/my-team', end: false, permission: 'EMPLOYEE_READ_TEAM', icon: Users },
  { name: 'My Regularizations', href: '/dashboard/attendance/regularization', end: false, permission: 'ATTENDANCE_REGULARIZATION_SELF_CREATE', icon: FileClock },
]

const peopleNavigation: NavigationItem[] = [
  { name: 'Employees', href: '/dashboard/employees', end: false, permission: 'EMPLOYEE_READ', icon: Users },
  { name: 'Shifts', href: '/dashboard/shifts', end: false, permission: 'SHIFT_READ', icon: Clock },
]

const timeNavigation: NavigationItem[] = [
  { name: 'Attendance Records', href: '/dashboard/attendance/records', end: false, anyPermissions: ['ATTENDANCE_READ', 'ATTENDANCE_TEAM_READ'], icon: ClipboardList },
  { name: 'Regularization Review', href: '/dashboard/attendance/regularization/review', end: false, permission: 'ATTENDANCE_REGULARIZATION_REVIEW', icon: ClipboardCheck },
  { name: 'Attendance Policy', href: '/dashboard/attendance/policy', end: false, permission: 'ATTENDANCE_POLICY_READ', icon: ShieldCheck },
  { name: 'Holidays', href: '/dashboard/attendance/holidays', end: false, permission: 'ATTENDANCE_POLICY_READ', icon: CalendarDays },
  { name: 'Period Locks', href: '/dashboard/attendance/period-locks', end: false, permission: 'ATTENDANCE_PERIOD_LOCK_WRITE', icon: Lock },
  { name: 'Leave Approvals', href: '/dashboard/leave/approvals', end: false, permission: 'LEAVE_REQUEST_APPROVE', icon: ClipboardCheck },
  { name: 'Leave Types', href: '/dashboard/leave/types', end: false, permission: 'LEAVE_TYPE_READ', icon: FileText },
  { name: 'Leave Policies', href: '/dashboard/leave/policies', end: false, permission: 'LEAVE_POLICY_READ', icon: ShieldCheck },
  { name: 'Leave Balances', href: '/dashboard/leave/balances', end: false, anyPermissions: ['LEAVE_BALANCE_READ', 'LEAVE_BALANCE_READ_TEAM', 'LEAVE_BALANCE_ADJUST', 'LEAVE_BALANCE_INITIALIZE'], icon: Wallet },
]

const organizationNavigation: NavigationItem[] = [
  { name: 'Profile', href: '/dashboard/organization/profile', end: false, permission: 'ORG_PROFILE_READ', icon: Building2 },
  { name: 'Departments', href: '/dashboard/organization/departments', end: false, permission: 'ORG_DEPARTMENT_READ', icon: Layers },
  { name: 'Designations', href: '/dashboard/organization/designations', end: false, permission: 'ORG_DESIGNATION_READ', icon: Briefcase },
  { name: 'Branches', href: '/dashboard/organization/branches', end: false, permission: 'ORG_BRANCH_READ', icon: MapPin },
  { name: 'Work Locations', href: '/dashboard/organization/work-locations', end: false, permission: 'ORG_WORK_LOCATION_READ', icon: Building2 },
  { name: 'Employment Types', href: '/dashboard/organization/employment-types', end: false, permission: 'ORG_EMPLOYMENT_TYPE_READ', icon: FileText },
]

const platformNavigation: NavigationItem[] = [
  { name: 'Tenants', href: '/dashboard/platform/tenants', end: false, roles: ['PLATFORM_ADMIN'], icon: Building2 },
  { name: 'Platform Audit', href: '/dashboard/platform/audit', end: false, roles: ['PLATFORM_ADMIN'], icon: ScrollText },
]

const systemNavigation: NavigationItem[] = [
  { name: 'Operations', href: '/dashboard/operations', end: false, permission: 'SCHEDULER_JOB_RUN', icon: Activity },
  { name: 'Audit Log', href: '/dashboard/audit-log', end: false, permission: 'AUDIT_LOG_READ', icon: ScrollText },
  { name: 'System Health', href: '/dashboard/health', end: false, roles: ['PLATFORM_ADMIN'], icon: ShieldCheck },
]

const COLLAPSE_KEY = 'vrevium.sidebar.collapsed'

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === 'true'
  } catch {
    return false
  }
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, logout } = useAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(readCollapsed)

  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSE_KEY, String(collapsed))
    } catch {
      // Storage can be unavailable (private mode); the preference is cosmetic.
    }
  }, [collapsed])

  const canAccess = (item: NavigationItem): boolean => {
    const roleMatch = item.roles?.some((role) => user?.roles.includes(role)) ?? false
    const permissionMatch = item.permission
      ? (user?.permissions.includes(item.permission) ?? false)
      : false
    const anyMatch = item.anyPermissions?.some((permission) => user?.permissions.includes(permission)) ?? false
    return roleMatch || permissionMatch || anyMatch
  }

  // Every group goes through the same filter, including System and Platform
  // (NAV-001, SEC-002). An empty group is dropped.
  const sections: NavigationSection[] = [
    { title: 'Mine', items: mineNavigation.filter(canAccess) },
    { title: 'People', items: peopleNavigation.filter(canAccess) },
    { title: 'Time', items: timeNavigation.filter(canAccess) },
    { title: 'Organization', items: organizationNavigation.filter(canAccess) },
    { title: 'Platform', items: platformNavigation.filter(canAccess) },
    { title: 'System', items: systemNavigation.filter(canAccess) },
  ].filter((section) => section.items.length > 0)

  const visibleItems = sections.flatMap((section) => section.items)
  const currentItem = visibleItems
    .filter((item) => location.pathname === item.href || location.pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]
  const currentSection = currentItem
    ? sections.find((section) => section.items.includes(currentItem))
    : undefined

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  const tenantLabel = user?.tenantDisplayName ?? user?.tenantSlug ?? 'Platform Administration'
  const displayName = user?.fullName || user?.email || 'User'

  const sidebarContent = (isCollapsed: boolean, closeOnNavigate: boolean) => (
    <>
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
        <Link
          to="/dashboard"
          className={`flex items-center ${isCollapsed ? 'lg:mx-auto' : ''}`}
          aria-label="VREVIUM HRIS dashboard"
          onClick={closeOnNavigate ? () => setSidebarOpen(false) : undefined}
        >
          <img
            src="/brand/vrevium-hris-logo-transparent.png"
            alt="VREVIUM HRIS"
            className="h-8 w-auto"
          />
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <nav className="min-h-0 flex-1 space-y-6 overflow-y-auto px-3 py-4" aria-label="Main navigation">
        <h2 id="sidebar-title" className="sr-only">
          Main navigation
        </h2>
        {sections.map((section) => (
          <div key={section.title}>
            <p
              className={`px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 ${
                isCollapsed ? 'lg:hidden' : ''
              }`}
            >
              {section.title}
            </p>
            <div className="space-y-1">
              {section.items.map((item) => {
                const Icon = item.icon
                const link = (
                  <NavLink
                    key={item.name}
                    to={item.href}
                    end={item.end}
                    aria-label={item.name}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      `flex w-full items-center gap-3 border-l-4 px-3 py-2 text-sm font-medium transition-colors ${
                        isActive
                          ? 'border-brand-teal bg-white/10 text-white'
                          : 'border-transparent text-slate-300 hover:bg-white/5 hover:text-white'
                      } ${isCollapsed ? 'lg:justify-center lg:px-1' : ''}`
                    }
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span className={`truncate ${isCollapsed ? 'lg:sr-only' : ''}`}>{item.name}</span>
                  </NavLink>
                )
                return isCollapsed ? (
                  <Tooltip key={item.name} label={item.name}>
                    {link}
                  </Tooltip>
                ) : (
                  link
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-white/10 p-3">
        <div className={`mb-2 flex items-center gap-3 rounded-lg px-2 py-2 ${isCollapsed ? 'lg:justify-center' : ''}`}>
          <Avatar name={displayName} />
          <div className={`min-w-0 ${isCollapsed ? 'lg:hidden' : ''}`}>
            <p className="truncate text-sm font-medium text-white">{displayName}</p>
            <p className="truncate text-xs text-slate-400">{tenantLabel}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          aria-label="Sign out"
          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white ${
            isCollapsed ? 'lg:justify-center lg:px-0' : ''
          }`}
        >
          <LogOut className="h-[18px] w-[18px] shrink-0" strokeWidth={2} aria-hidden="true" />
          <span className={isCollapsed ? 'lg:sr-only' : ''}>Sign Out</span>
        </button>
      </div>
    </>
  )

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
        className={`fixed inset-y-0 left-0 z-40 hidden flex-col bg-brand-navy text-slate-300 transition-all duration-200 lg:flex ${
          collapsed ? 'lg:w-20' : 'lg:w-64'
        }`}
      >
        {sidebarContent(collapsed, false)}
      </aside>

      <Drawer open={sidebarOpen} onClose={() => setSidebarOpen(false)} labelledBy="sidebar-title">
        {sidebarContent(false, true)}
      </Drawer>

      <div className={`transition-all duration-200 ${collapsed ? 'lg:pl-20' : 'lg:pl-64'}`}>
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border-default bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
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
            <nav aria-label="Breadcrumb" className="min-w-0">
              <ol className="flex items-center gap-2 text-sm">
                <li>
                  <Link to="/dashboard" className="text-text-muted transition-colors hover:text-text-primary">
                    Dashboard
                  </Link>
                </li>
                {currentSection && currentSection.title !== 'Mine' && (
                  <>
                    <li aria-hidden="true" className="text-text-muted">
                      /
                    </li>
                    <li className="hidden text-text-muted sm:block">{currentSection.title}</li>
                  </>
                )}
                {currentItem && currentItem.href !== '/dashboard' && (
                  <>
                    <li aria-hidden="true" className="text-text-muted">
                      /
                    </li>
                    <li className="truncate font-medium text-text-primary">{currentItem.name}</li>
                  </>
                )}
              </ol>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-3 sm:gap-4">
            <span className="hidden max-w-[14rem] truncate text-sm text-text-secondary sm:block">
              {tenantLabel}
            </span>
            {user && (
              <Menu
                label="Account menu"
                trigger={
                  <>
                    <Avatar name={displayName} />
                    <span className="hidden max-w-[10rem] truncate text-sm font-medium text-text-primary md:block">
                      {displayName}
                    </span>
                  </>
                }
                items={[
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
                ]}
              />
            )}
          </div>
        </header>

        <main id="main" tabIndex={-1} className="min-h-[calc(100vh-4rem)] bg-surface-bg">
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
