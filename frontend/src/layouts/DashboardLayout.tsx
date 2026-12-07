import { useState, type ReactNode } from 'react'
import { Outlet, NavLink, Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell,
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
  Menu,
  ScrollText,
  ShieldCheck,
  User,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useAuth } from '../auth/AuthContext'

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
}

const mainNavigation: NavigationItem[] = [
  {
    name: 'Dashboard',
    href: '/dashboard',
    end: true,
    icon: LayoutDashboard,
  },
  {
    name: 'My Profile',
    href: '/dashboard/my-profile',
    end: false,
    permission: 'EMPLOYEE_READ_SELF',
    icon: User,
  },
  {
    name: 'My Team',
    href: '/dashboard/my-team',
    end: false,
    permission: 'EMPLOYEE_READ_TEAM',
    icon: Users,
  },
  {
    name: 'My Shift',
    href: '/dashboard/my-shift',
    end: false,
    permission: 'SHIFT_SELF_READ',
    icon: Clock,
  },
]

const peopleNavigation: NavigationItem[] = [
  {
    name: 'Employees',
    href: '/dashboard/employees',
    end: false,
    permission: 'EMPLOYEE_READ',
    icon: Users,
  },
  {
    name: 'Shifts',
    href: '/dashboard/shifts',
    end: false,
    permission: 'SHIFT_READ',
    icon: Clock,
  },
]

const organizationNavigation: NavigationItem[] = [
  {
    name: 'Profile',
    href: '/dashboard/organization/profile',
    end: false,
    permission: 'ORG_PROFILE_READ',
    icon: Building2,
  },
  {
    name: 'Departments',
    href: '/dashboard/organization/departments',
    end: false,
    permission: 'ORG_DEPARTMENT_READ',
    icon: Layers,
  },
  {
    name: 'Designations',
    href: '/dashboard/organization/designations',
    end: false,
    permission: 'ORG_DESIGNATION_READ',
    icon: Briefcase,
  },
  {
    name: 'Branches',
    href: '/dashboard/organization/branches',
    end: false,
    permission: 'ORG_BRANCH_READ',
    icon: MapPin,
  },
  {
    name: 'Work Locations',
    href: '/dashboard/organization/work-locations',
    end: false,
    permission: 'ORG_WORK_LOCATION_READ',
    icon: Building2,
  },
  {
    name: 'Employment Types',
    href: '/dashboard/organization/employment-types',
    end: false,
    permission: 'ORG_EMPLOYMENT_TYPE_READ',
    icon: FileText,
  },
]

const attendanceNavigation: NavigationItem[] = [
  {
    name: 'My Attendance',
    href: '/dashboard/attendance/my',
    end: false,
    permission: 'ATTENDANCE_SELF_READ',
    icon: CalendarCheck,
  },
  {
    name: 'My Regularizations',
    href: '/dashboard/attendance/regularization',
    end: false,
    permission: 'ATTENDANCE_REGULARIZATION_SELF_CREATE',
    icon: FileClock,
  },
  {
    name: 'Attendance Records',
    href: '/dashboard/attendance/records',
    end: false,
    anyPermissions: ['ATTENDANCE_READ', 'ATTENDANCE_TEAM_READ'],
    icon: ClipboardList,
  },
  {
    name: 'Review Requests',
    href: '/dashboard/attendance/regularization/review',
    end: false,
    permission: 'ATTENDANCE_REGULARIZATION_REVIEW',
    icon: ClipboardCheck,
  },
  {
    name: 'Attendance Policy',
    href: '/dashboard/attendance/policy',
    end: false,
    permission: 'ATTENDANCE_POLICY_READ',
    icon: ShieldCheck,
  },
  {
    name: 'Holidays',
    href: '/dashboard/attendance/holidays',
    end: false,
    permission: 'ATTENDANCE_POLICY_READ',
    icon: CalendarDays,
  },
  {
    name: 'Period Locks',
    href: '/dashboard/attendance/period-locks',
    end: false,
    permission: 'ATTENDANCE_PERIOD_LOCK_WRITE',
    icon: Lock,
  },
]

const leaveNavigation: NavigationItem[] = [
  {
    name: 'My Leave',
    href: '/dashboard/leave/my',
    end: false,
    anyPermissions: ['LEAVE_REQUEST_SELF_READ', 'LEAVE_REQUEST_SELF_CREATE'],
    icon: CalendarDays,
  },
  {
    name: 'Leave Approvals',
    href: '/dashboard/leave/approvals',
    end: false,
    permission: 'LEAVE_REQUEST_APPROVE',
    icon: ClipboardCheck,
  },
  {
    name: 'Leave Types',
    href: '/dashboard/leave/types',
    end: false,
    permission: 'LEAVE_TYPE_READ',
    icon: FileText,
  },
  {
    name: 'Leave Policies',
    href: '/dashboard/leave/policies',
    end: false,
    permission: 'LEAVE_POLICY_READ',
    icon: ShieldCheck,
  },
  {
    name: 'Leave Balances',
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
]

const systemNavigation: NavigationItem[] = [
  {
    name: 'System Health',
    href: '/dashboard/health',
    end: false,
    icon: ShieldCheck,
  },
  {
    name: 'Audit Log',
    href: '/dashboard/audit-log',
    end: false,
    permission: 'AUDIT_LOG_READ',
    icon: ScrollText,
  },
]

const platformNavigation: NavigationItem[] = [
  {
    name: 'Tenants',
    href: '/dashboard/platform/tenants',
    end: false,
    icon: Building2,
  },
  {
    name: 'Platform Audit',
    href: '/dashboard/platform/audit',
    end: false,
    icon: ScrollText,
  },
]

interface NavigationSection {
  title: string
  items: NavigationItem[]
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, logout } = useAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)

  const isPlatformAdmin = user?.roles.includes('PLATFORM_ADMIN') ?? false
  const canAccess = (permission?: string, anyPermissions?: string[]) =>
    (!permission && !anyPermissions) ||
    (permission ? (user?.permissions.includes(permission) ?? false) : false) ||
    (anyPermissions?.some((value) => user?.permissions.includes(value)) ?? false)

  const navigationSections: NavigationSection[] = [
    {
      title: 'Main',
      items: mainNavigation.filter((item) => canAccess(item.permission, item.anyPermissions)),
    },
    {
      title: 'Attendance',
      items: attendanceNavigation.filter((item) =>
        canAccess(item.permission, item.anyPermissions)
      ),
    },
    {
      title: 'Leave',
      items: leaveNavigation.filter((item) =>
        canAccess(item.permission, item.anyPermissions)
      ),
    },
    {
      title: 'People',
      items: peopleNavigation.filter((item) =>
        canAccess(item.permission, item.anyPermissions)
      ),
    },
    {
      title: 'Organization',
      items: organizationNavigation.filter((item) =>
        canAccess(item.permission, item.anyPermissions)
      ),
    },
    {
      title: 'System',
      items: [...systemNavigation, ...(isPlatformAdmin ? platformNavigation : [])],
    },
  ].filter((section) => section.items.length > 0)

  const allNavigationItems = [
    ...mainNavigation,
    ...attendanceNavigation,
    ...leaveNavigation,
    ...peopleNavigation,
    ...organizationNavigation,
    ...systemNavigation,
    ...platformNavigation,
  ]

  const currentItem = allNavigationItems
    .filter(
      (item) =>
        location.pathname === item.href || location.pathname.startsWith(`${item.href}/`)
    )
    .sort((a, b) => b.href.length - a.href.length)[0]

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  const tenantLabel = user?.tenantSlug ?? 'Platform Administration'
  const displayName = user?.fullName || user?.email || 'User'
  const initial = displayName.charAt(0).toUpperCase()

  return (
    <div className="min-h-screen bg-surface-bg">
      {sidebarOpen && (
        <button
          className="fixed inset-0 z-40 bg-brand-navy/60 lg:hidden"
          aria-label="Close sidebar"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        aria-label="Main navigation"
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-brand-navy text-slate-300 transition-all duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } lg:translate-x-0 ${collapsed ? 'lg:w-20' : 'lg:w-64'}`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
          <Link
            to="/dashboard"
            className={`flex items-center ${collapsed ? 'lg:mx-auto' : ''}`}
            aria-label="VREVIUM HRIS dashboard"
          >
            {collapsed ? (
              <>
                <img
                  src="/brand/vrevium-hris-icon.png"
                  alt="VREVIUM"
                  className="hidden h-8 w-8 object-contain lg:block"
                />
                <img
                  src="/brand/vrevium-hris-logo.png"
                  alt="VREVIUM HRIS"
                  className="h-8 w-auto brightness-0 invert lg:hidden"
                />
              </>
            ) : (
              <img
                src="/brand/vrevium-hris-logo.png"
                alt="VREVIUM HRIS"
                className="h-8 w-auto brightness-0 invert"
              />
            )}
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
          {navigationSections.map((section) => (
            <div key={section.title}>
              <p
                className={`px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 ${
                  collapsed ? 'lg:hidden' : ''
                }`}
              >
                {section.title}
              </p>
              <div className="space-y-1">
                {section.items.map((item) => {
                  const Icon = item.icon
                  return (
                    <NavLink
                      key={item.name}
                      to={item.href}
                      end={item.end}
                      title={collapsed ? item.name : undefined}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 border-l-4 px-3 py-2 text-sm font-medium transition-colors ${
                          isActive
                            ? 'border-brand-teal bg-white/10 text-white'
                            : 'border-transparent text-slate-300 hover:bg-white/5 hover:text-white'
                        } ${collapsed ? 'lg:justify-center lg:px-1' : ''}`
                      }
                    >
                      <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} aria-hidden="true" />
                      <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>
                        {item.name}
                      </span>
                    </NavLink>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-white/10 p-3">
          <div
            className={`mb-2 flex items-center gap-3 rounded-lg px-2 py-2 ${
              collapsed ? 'lg:justify-center' : ''
            }`}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-teal/20 text-sm font-semibold text-brand-teal">
              {initial}
            </div>
            <div className={`min-w-0 ${collapsed ? 'lg:hidden' : ''}`}>
              <p className="truncate text-sm font-medium text-white">{displayName}</p>
              <p className="truncate text-xs text-slate-400">{tenantLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title={collapsed ? 'Sign Out' : undefined}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white ${
              collapsed ? 'lg:justify-center lg:px-0' : ''
            }`}
          >
            <LogOut className="h-[18px] w-[18px] shrink-0" strokeWidth={2} aria-hidden="true" />
            <span className={collapsed ? 'lg:hidden' : ''}>Sign Out</span>
          </button>
        </div>
      </aside>

      <div
        className={`transition-all duration-200 ${collapsed ? 'lg:pl-20' : 'lg:pl-64'}`}
      >
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border-default bg-white px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              className="rounded-lg p-2 text-text-secondary hover:bg-surface-hover hover:text-text-primary lg:hidden"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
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
                  <Link
                    to="/dashboard"
                    className="text-text-muted transition-colors hover:text-text-primary"
                  >
                    Dashboard
                  </Link>
                </li>
                {currentItem && currentItem.href !== '/dashboard' && (
                  <>
                    <li aria-hidden="true" className="text-text-muted">
                      /
                    </li>
                    <li className="truncate font-medium text-text-primary">
                      {currentItem.name}
                    </li>
                  </>
                )}
              </ol>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-3 sm:gap-4">
            <span className="hidden text-sm text-text-secondary sm:block">{tenantLabel}</span>
            <button
              type="button"
              className="relative rounded-lg p-2 text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
              aria-label="Notifications"
            >
              <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2">
              <div
                className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-blue/10 text-sm font-semibold text-brand-blue"
                title={user?.email}
              >
                <span aria-hidden="true">{initial}</span>
                <span className="sr-only">{displayName}</span>
              </div>
              <span className="hidden max-w-[12rem] truncate text-sm font-medium text-text-primary md:block">
                {displayName}
              </span>
            </div>
          </div>
        </header>

        <main className="min-h-[calc(100vh-4rem)] bg-surface-bg">
          <div className="mx-auto w-full max-w-[1440px] p-4 sm:p-6">
            {children ?? <Outlet />}
          </div>
        </main>
      </div>
    </div>
  )
}
