import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DashboardLayout } from './DashboardLayout'

const authState = vi.hoisted(() => ({
  user: null as null | Record<string, unknown>,
  logout: vi.fn(),
}))

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: authState.user, logout: authState.logout }),
}))

function renderLayout(seed?: unknown) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  if (seed) {
    queryClient.setQueryData(['dashboard', 'admin'], seed)
  }
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/dashboard']}>
        <DashboardLayout>
          <p>Page content</p>
        </DashboardLayout>
      </MemoryRouter>
    </QueryClientProvider>
  )
}

function user(overrides: Record<string, unknown>) {
  return {
    userId: 'u1',
    tenantId: 't1',
    tenantSlug: 'acme',
    tenantDisplayName: 'Acme Pvt Ltd',
    email: 'user@example.com',
    fullName: 'Test User',
    roles: ['EMPLOYEE'],
    permissions: [],
    emailVerified: true,
    ...overrides,
  }
}

describe('DashboardLayout navigation', () => {
  beforeEach(() => {
    authState.logout.mockReset()
    window.localStorage.clear()
  })

  it('shows an employee only self-service links and no audit or health', () => {
    authState.user = user({
      permissions: [
        'EMPLOYEE_READ_SELF',
        'ATTENDANCE_SELF_READ',
        'LEAVE_REQUEST_SELF_READ',
        'SHIFT_SELF_READ',
      ],
    })
    renderLayout()

    expect(screen.getAllByRole('link', { name: 'My Profile' }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: 'Audit Log' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'System Health' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Employees' })).not.toBeInTheDocument()
    expect(screen.queryByText('Organization')).not.toBeInTheDocument()
  })

  it('shows a manager team links and no Organization group', () => {
    authState.user = user({
      roles: ['MANAGER'],
      permissions: [
        'EMPLOYEE_READ_SELF',
        'EMPLOYEE_READ_TEAM',
        'ATTENDANCE_SELF_READ',
        'ATTENDANCE_TEAM_READ',
        'LEAVE_REQUEST_READ_TEAM',
      ],
    })
    renderLayout()

    expect(screen.getAllByRole('link', { name: 'My Team' }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('link', { name: 'Attendance Review' }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: 'Audit Log' })).not.toBeInTheDocument()
    expect(screen.queryByText('Organization')).not.toBeInTheDocument()
  })

  it('shows an HR admin the audit log and organization but not platform or health', () => {
    authState.user = user({
      roles: ['HR_ADMIN'],
      permissions: [
        'EMPLOYEE_READ',
        'EMPLOYEE_READ_SELF',
        'AUDIT_LOG_READ',
        'ORG_DEPARTMENT_READ',
      ],
    })
    renderLayout()

    expect(screen.getAllByRole('link', { name: 'Audit Log' }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('link', { name: 'Departments' }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: 'Tenants' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'System Health' })).not.toBeInTheDocument()
    expect(screen.queryByText('Platform')).not.toBeInTheDocument()
  })

  it('shows a platform administrator platform and health, but no tenant modules', () => {
    authState.user = user({
      roles: ['PLATFORM_ADMIN'],
      tenantId: null,
      tenantSlug: null,
      tenantDisplayName: null,
      permissions: [],
    })
    renderLayout()

    expect(screen.getAllByRole('link', { name: 'Tenants' }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('link', { name: 'System Health' }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: 'Employees' })).not.toBeInTheDocument()
    expect(screen.queryByText('Mine')).not.toBeInTheDocument()
  })

  it('opens the mobile drawer and toggles an accordion group inside it', async () => {
    authState.user = user({ permissions: ['EMPLOYEE_READ_SELF', 'ATTENDANCE_SELF_READ'] })
    const actor = userEvent.setup()
    renderLayout()

    await actor.click(screen.getByRole('button', { name: 'Open navigation' }))
    const drawer = screen.getByRole('dialog', { name: 'Main navigation' })

    const groupToggle = within(drawer).getByRole('button', { name: 'My Workspace' })
    expect(groupToggle).toHaveAttribute('aria-expanded', 'false')

    await actor.click(groupToggle)
    expect(groupToggle).toHaveAttribute('aria-expanded', 'true')
    expect(within(drawer).getByRole('link', { name: 'My Profile' })).toBeInTheDocument()
  })

  it('opens the collapsed rail flyout with the keyboard and restores focus on Escape', async () => {
    authState.user = user({ permissions: ['EMPLOYEE_READ_SELF', 'ATTENDANCE_SELF_READ'] })
    window.localStorage.setItem('vrevium.sidebar.collapsed', 'true')
    const actor = userEvent.setup()
    renderLayout()

    const trigger = screen.getByRole('button', { name: 'My Workspace' })
    trigger.focus()
    await actor.keyboard('{ArrowDown}')

    const flyout = screen.getByRole('group', { name: 'My Workspace' })
    expect(within(flyout).getByRole('link', { name: 'My Profile' })).toHaveFocus()

    await actor.keyboard('{ArrowDown}')
    expect(within(flyout).getByRole('link', { name: 'My Attendance' })).toHaveFocus()

    await actor.keyboard('{Escape}')
    expect(screen.queryByRole('group', { name: 'My Workspace' })).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('exposes a skip link and an account menu with sign out', () => {
    authState.user = user({ permissions: ['EMPLOYEE_READ_SELF'] })
    renderLayout()

    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main')
    // One trigger in the header, one on the sidebar footer.
    expect(screen.getAllByRole('button', { name: 'Account menu' }).length).toBeGreaterThan(0)
  })

  it('shows approval badges and notification links from cached dashboard data', async () => {
    authState.user = user({
      roles: ['HR_ADMIN'],
      permissions: [
        'LEAVE_REQUEST_APPROVE',
        'ATTENDANCE_REGULARIZATION_REVIEW',
        'ORG_PROFILE_READ',
      ],
    })
    renderLayout({
      leave: { pendingApprovals: 3, approvedThisMonth: 0, employeesOnLeaveToday: 0 },
      pendingRegularizations: 2,
    })

    expect(screen.getByRole('button', { name: /Approvals & Reviews/ })).toBeInTheDocument()
    expect(screen.getAllByText('5').length).toBeGreaterThan(0)
    const actor = userEvent.setup()
    const bell = screen.getByRole('button', {
      name: 'Notifications, 5 pending approvals',
    })
    await actor.click(bell)
    const leaveLink = screen.getByRole('link', { name: /Pending leave approvals/ })
    expect(leaveLink).toHaveAttribute('href', '/dashboard/leave/approvals')
    expect(leaveLink).toHaveFocus()
    expect(screen.getByRole('link', { name: /Pending regularizations/ })).toHaveAttribute(
      'href',
      '/dashboard/attendance/regularization/review'
    )
    // Focus is trapped inside the popover and Escape restores it to the bell.
    await actor.tab()
    expect(screen.getByRole('link', { name: /Pending regularizations/ })).toHaveFocus()
    await actor.tab()
    expect(bell).toHaveFocus()
    await actor.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Notifications' })).not.toBeInTheDocument()
    expect(bell).toHaveFocus()
  })

  it('does not claim the approver is caught up before dashboard counts are loaded', async () => {
    authState.user = user({
      roles: ['HR_ADMIN'],
      permissions: ['LEAVE_REQUEST_APPROVE'],
    })
    const actor = userEvent.setup()
    renderLayout()

    const bell = screen.getByRole('button', { name: 'Notifications' })
    await actor.click(bell)
    expect(screen.getByRole('dialog', { name: 'Notifications' })).toBeInTheDocument()
    expect(
      screen.getByText('Pending approval counts load with the dashboard.')
    ).toBeInTheDocument()
  })

  it('shows the tenant context in the header account menu on narrow layouts', async () => {
    authState.user = user({ permissions: ['EMPLOYEE_READ_SELF'] })
    const actor = userEvent.setup()
    renderLayout()

    const banner = screen.getByRole('banner')
    await actor.click(within(banner).getByRole('button', { name: 'Account menu' }))
    expect(await screen.findByText('Tenant: Acme Pvt Ltd')).toBeInTheDocument()
  })

  it('focuses the global search with Ctrl+K and finds permitted actions', async () => {
    authState.user = user({ permissions: ['EMPLOYEE_WRITE'] })
    const actor = userEvent.setup()
    renderLayout()

    const search = screen.getByRole('combobox', { name: 'Search pages, modules and actions' })
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
    })
    expect(search).toHaveFocus()

    await actor.type(search, 'Add Employee')
    expect(screen.getByRole('option', { name: /Add Employee/ })).toBeInTheDocument()
    await actor.keyboard('{Enter}')
    expect(screen.queryByRole('listbox', { name: 'Search results' })).not.toBeInTheDocument()
  })
})
