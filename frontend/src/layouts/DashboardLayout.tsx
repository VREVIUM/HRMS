import { useState, type ReactNode } from 'react'
import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'

interface DashboardLayoutProps {
  children?: ReactNode
}

interface NavigationItem {
  name: string
  href: string
  end: boolean
  icon: string
  permission?: string
  anyPermissions?: string[]
}

const mainNavigation: NavigationItem[] = [
  {
    name: 'Dashboard',
    href: '/dashboard',
    end: true,
    icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
  },
  {
    name: 'My Profile',
    href: '/dashboard/my-profile',
    end: false,
    permission: 'EMPLOYEE_READ_SELF',
    icon: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z',
  },
  {
    name: 'My Team',
    href: '/dashboard/my-team',
    end: false,
    permission: 'EMPLOYEE_READ_TEAM',
    icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z',
  },
  {
    name: 'My Shift',
    href: '/dashboard/my-shift',
    end: false,
    permission: 'SHIFT_SELF_READ',
    icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  },
]

const peopleNavigation: NavigationItem[] = [
  {
    name: 'Employees',
    href: '/dashboard/employees',
    end: false,
    permission: 'EMPLOYEE_READ',
    icon: 'M10 6H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-5m-4 0V5a2 2 0 114 0v1m-4 0a2 2 0 104 0m-5 8a2 2 0 100-4 2 2 0 000 4zm0 0c1.306 0 2.417.835 2.83 2M9 14a3.001 3.001 0 00-2.83 2M15 11h3m-3 4h2',
  },
  {
    name: 'Shifts',
    href: '/dashboard/shifts',
    end: false,
    permission: 'SHIFT_READ',
    icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  },
]

const organizationNavigation: NavigationItem[] = [
  {
    name: 'Profile',
    href: '/dashboard/organization/profile',
    end: false,
    permission: 'ORG_PROFILE_READ',
    icon: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4',
  },
  {
    name: 'Departments',
    href: '/dashboard/organization/departments',
    end: false,
    permission: 'ORG_DEPARTMENT_READ',
    icon: 'M4 6h16M4 12h16M4 18h16',
  },
  {
    name: 'Designations',
    href: '/dashboard/organization/designations',
    end: false,
    permission: 'ORG_DESIGNATION_READ',
    icon: 'M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
  },
  {
    name: 'Branches',
    href: '/dashboard/organization/branches',
    end: false,
    permission: 'ORG_BRANCH_READ',
    icon: 'M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0zM15 11a3 3 0 11-6 0 3 3 0 016 0z',
  },
  {
    name: 'Work Locations',
    href: '/dashboard/organization/work-locations',
    end: false,
    permission: 'ORG_WORK_LOCATION_READ',
    icon: 'M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7',
  },
  {
    name: 'Employment Types',
    href: '/dashboard/organization/employment-types',
    end: false,
    permission: 'ORG_EMPLOYMENT_TYPE_READ',
    icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
  },
]

const attendanceNavigation: NavigationItem[] = [
  {
    name: 'My Attendance',
    href: '/dashboard/attendance/my',
    end: false,
    permission: 'ATTENDANCE_SELF_READ',
    icon: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
  },
  {
    name: 'My Regularizations',
    href: '/dashboard/attendance/regularization',
    end: false,
    permission: 'ATTENDANCE_REGULARIZATION_SELF_CREATE',
    icon: 'M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z',
  },
  {
    name: 'Attendance Records',
    href: '/dashboard/attendance/records',
    end: false,
    anyPermissions: ['ATTENDANCE_READ', 'ATTENDANCE_TEAM_READ'],
    icon: 'M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  },
  {
    name: 'Review Requests',
    href: '/dashboard/attendance/regularization/review',
    end: false,
    permission: 'ATTENDANCE_REGULARIZATION_REVIEW',
    icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4',
  },
  {
    name: 'Attendance Policy',
    href: '/dashboard/attendance/policy',
    end: false,
    permission: 'ATTENDANCE_POLICY_READ',
    icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z',
  },
  {
    name: 'Holidays',
    href: '/dashboard/attendance/holidays',
    end: false,
    permission: 'ATTENDANCE_POLICY_READ',
    icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
  },
  {
    name: 'Period Locks',
    href: '/dashboard/attendance/period-locks',
    end: false,
    permission: 'ATTENDANCE_PERIOD_LOCK_WRITE',
    icon: 'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z',
  },
]

const leaveNavigation: NavigationItem[] = [
  {
    name: 'My Leave',
    href: '/dashboard/leave/my',
    end: false,
    anyPermissions: ['LEAVE_REQUEST_SELF_READ', 'LEAVE_REQUEST_SELF_CREATE'],
    icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
  },
  {
    name: 'Leave Approvals',
    href: '/dashboard/leave/approvals',
    end: false,
    permission: 'LEAVE_REQUEST_APPROVE',
    icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4',
  },
  {
    name: 'Leave Types',
    href: '/dashboard/leave/types',
    end: false,
    permission: 'LEAVE_TYPE_READ',
    icon: 'M7 7h10M7 12h10M7 17h6m8-12v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h12l6 6z',
  },
  {
    name: 'Leave Policies',
    href: '/dashboard/leave/policies',
    end: false,
    permission: 'LEAVE_POLICY_READ',
    icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z',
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
    icon: 'M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3',
  },
]

const systemNavigation: NavigationItem[] = [
  {
    name: 'System Health',
    href: '/dashboard/health',
    end: false,
    icon: 'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
  },
  {
    name: 'Audit Log',
    href: '/dashboard/audit-log',
    end: false,
    permission: 'AUDIT_LOG_READ',
    icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01',
  },
]

const platformNavigation: NavigationItem[] = [
  {
    name: 'Tenants',
    href: '/dashboard/platform/tenants',
    end: false,
    icon: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4',
  },
  {
    name: 'Platform Audit',
    href: '/dashboard/platform/audit',
    end: false,
    icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01',
  },
]

interface NavigationSection {
  title: string
  items: NavigationItem[]
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)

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

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  const tenantLabel = user?.tenantSlug ?? 'Platform Administration'
  const initial = (user?.fullName || user?.email || 'U').charAt(0).toUpperCase()

  return (
    <div className="min-h-screen bg-gray-50">
      {sidebarOpen && (
        <button
          className="lg:hidden fixed inset-0 z-40 bg-black/50"
          aria-label="Close sidebar"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-gray-200 ${
          sidebarOpen ? 'block' : 'hidden'
        } lg:block`}
      >
        <div className="flex flex-col h-full">
          <div className="flex items-center justify-center h-16 border-b border-gray-200">
            <h1 className="text-xl font-bold text-gray-900">Vrevium HRIS</h1>
          </div>

          <nav className="flex-1 px-4 py-4 space-y-4 overflow-y-auto">
            {navigationSections.map((section) => (
              <div key={section.title}>
                <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-gray-400">
                  {section.title}
                </p>
                <div className="space-y-1">
                  {section.items.map((item) => (
                    <NavLink
                      key={item.name}
                      to={item.href}
                      end={item.end}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                          isActive
                            ? 'bg-primary-50 text-primary-700'
                            : 'text-gray-700 hover:bg-gray-100'
                        }`
                      }
                    >
                      <svg
                        className="w-5 h-5 mr-3"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d={item.icon}
                        />
                      </svg>
                      {item.name}
                    </NavLink>
                  ))}
                </div>
              </div>
            ))}
          </nav>

          <div className="p-4 border-t border-gray-200">
            <button
              onClick={handleLogout}
              className="w-full flex items-center px-3 py-2 text-sm font-medium text-gray-700 rounded-lg hover:bg-gray-100 transition-colors"
            >
              <svg
                className="w-5 h-5 mr-3"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                />
              </svg>
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 bg-white border-b border-gray-200">
          <div className="flex items-center justify-between h-16 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center">
              <button
                className="lg:hidden p-2 -ml-2 text-gray-500 hover:text-gray-700"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open sidebar"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <h1 className="text-lg font-semibold text-gray-900">Vrevium HRIS</h1>
            </div>
            <div className="flex items-center space-x-4">
              <span className="text-sm text-gray-500 hidden sm:block">{tenantLabel}</span>
              <div
                className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center"
                title={user?.email}
              >
                <span className="text-sm font-medium text-primary-700">{initial}</span>
              </div>
            </div>
          </div>
        </header>

        <main className="p-4 sm:p-6 lg:p-8">{children ?? <Outlet />}</main>
      </div>
    </div>
  )
}
