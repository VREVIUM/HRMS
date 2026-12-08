import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { AxiosResponse } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ManagerDashboard } from './ManagerDashboard'
import { api } from '../../services/api'
import type { ManagerDashboard as ManagerDashboardData } from './types'

const authState = vi.hoisted(() => ({
  permissions: [] as string[],
}))

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({
    user: {
      userId: 'manager-1',
      tenantId: 'tenant-1',
      tenantSlug: 'acme',
      email: 'manager@example.com',
      fullName: 'Mona Manager',
      roles: ['MANAGER'],
      permissions: authState.permissions,
      emailVerified: true,
    },
    status: 'authenticated',
    login: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn(),
  }),
}))

vi.mock('../../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}))

const dashboard: ManagerDashboardData = {
  today: '2030-01-15',
  team: { teamSize: 5, directReports: 3 },
  teamAttendanceToday: {
    date: '2030-01-15',
    present: 2,
    workFromHome: 1,
    halfDays: 1,
    absent: 1,
    onLeave: 1,
    weeklyOff: 0,
    holiday: 0,
    notMarked: 1,
  },
  pendingTeamApprovals: { leaveRequests: 2, regularizations: 1 },
  teamLeaveCalendar: [
    {
      employeeId: 'employee-1',
      employeeCode: 'EMP-001',
      employeeName: 'Dana One',
      leaveTypeCode: 'CL',
      leaveTypeName: 'Casual Leave',
      startDate: '2030-01-16',
      endDate: '2030-01-17',
      halfDay: false,
    },
  ],
}

const withoutAttendance: ManagerDashboardData = {
  ...dashboard,
  today: '2031-06-30',
  teamAttendanceToday: null,
  teamLeaveCalendar: [
    {
      employeeId: 'employee-1',
      employeeCode: 'EMP-001',
      employeeName: 'Dana One',
      leaveTypeCode: 'CL',
      leaveTypeName: 'Casual Leave',
      startDate: '2031-07-01',
      endDate: '2031-07-02',
      halfDay: false,
    },
  ],
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ManagerDashboard />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

describe('ManagerDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    authState.permissions = [
      'LEAVE_REQUEST_APPROVE',
      'ATTENDANCE_REGULARIZATION_REVIEW',
    ]
  })

  it('renders the same eight-count breakdown as the admin dashboard', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: dashboard } as AxiosResponse)
    renderPage()

    expect(await screen.findByText('Team attendance')).toBeInTheDocument()
    for (const label of [
      'Present',
      'Work from home',
      'Half day',
      'Absent',
      'On leave',
      'Weekly off',
      'Holiday',
      'Not marked',
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
    expect(screen.getByText('5 of 6 accounted for · 1 not marked yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Review team leave' })).toHaveAttribute(
      'href',
      '/dashboard/leave/approvals'
    )
  })

  it('builds the leave calendar from the tenant date when attendance is not permitted', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: withoutAttendance } as AxiosResponse)
    renderPage()

    expect(await screen.findByText('Team leave calendar · next 14 days')).toBeInTheDocument()
    // The tenant date is 30 June 2031; the grid must start there, not at the
    // browser's date captured at module load.
    expect(screen.getByText('30 Jun')).toBeInTheDocument()
    expect(screen.getByText('01 Jul')).toBeInTheDocument()
    expect(screen.getByText(/30-06-2031/)).toBeInTheDocument()
  })

  it('does not render approval links without approval permissions', async () => {
    authState.permissions = []
    vi.mocked(api.get).mockResolvedValue({ data: dashboard } as AxiosResponse)
    renderPage()

    await screen.findByText('Pending leave requests')
    expect(screen.queryByRole('link', { name: 'Review team leave' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Review regularizations' })).toBeNull()
  })

  it('offers the linking panel on the documented 404 canLink response', async () => {
    vi.mocked(api.get).mockRejectedValue({
      isAxiosError: true,
      response: { status: 404, data: { canLink: false, correlationId: 'ref-1' } },
    })
    renderPage()

    expect(
      await screen.findByText('No employee profile linked yet')
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Retry/ })).toBeNull()
  })

  it('renders access denied for 403', async () => {
    vi.mocked(api.get).mockRejectedValue({
      isAxiosError: true,
      response: { status: 403, data: { code: 'FORBIDDEN' } },
    })
    renderPage()

    expect(await screen.findByText('Access denied')).toBeInTheDocument()
  })
})
