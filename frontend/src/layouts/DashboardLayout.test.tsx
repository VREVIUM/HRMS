import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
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

function renderLayout() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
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
    expect(screen.getAllByRole('link', { name: 'Attendance Records' }).length).toBeGreaterThan(0)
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

  it('exposes a skip link and an account menu with sign out', () => {
    authState.user = user({ permissions: ['EMPLOYEE_READ_SELF'] })
    renderLayout()

    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main')
    expect(screen.getByRole('button', { name: 'Account menu' })).toBeInTheDocument()
  })
})
