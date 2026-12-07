import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { AxiosResponse } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminDashboard } from './AdminDashboard'
import { api } from '../../services/api'
import type { AdminDashboard as AdminDashboardData } from './types'

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({
    user: {
      userId: 'user-1',
      tenantId: 'tenant-1',
      tenantSlug: 'acme',
      email: 'hr@example.com',
      fullName: 'Hana Hr',
      roles: ['HR_ADMIN'],
      permissions: [],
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

const fullDashboard: AdminDashboardData = {
  employees: {
    totalEmployees: 8,
    activeEmployees: 6,
    inactiveEmployees: 1,
    onNoticeEmployees: 1,
    terminatedEmployees: 0,
  },
  attendanceToday: {
    date: '2026-12-06',
    present: 2,
    workFromHome: 1,
    halfDays: 1,
    absent: 1,
    onLeave: 0,
    weeklyOff: 1,
    holiday: 1,
    notMarked: 1,
  },
  leave: {
    pendingApprovals: 3,
    approvedThisMonth: 4,
    employeesOnLeaveToday: 1,
  },
  upcomingHolidays: [
    {
      holidayDate: '2026-12-09',
      holidayName: 'Dashboard Day',
      applicableWorkLocationId: null,
      applicableWorkLocationName: null,
    },
  ],
  pendingRegularizations: 2,
  recentActivity: [
    {
      eventType: 'LEAVE_DECIDED',
      occurredAt: '2026-12-06T09:00:00Z',
      actorUserId: 'user-1',
      actorName: 'Hana Hr',
      summary: 'Leave request approved',
      referenceId: 'request-1',
      referenceType: 'LEAVE_REQUEST',
    },
  ],
}

const emptyDashboard: AdminDashboardData = {
  employees: {
    totalEmployees: 0,
    activeEmployees: 0,
    inactiveEmployees: 0,
    onNoticeEmployees: 0,
    terminatedEmployees: 0,
  },
  attendanceToday: {
    date: '2026-12-06',
    present: 0,
    workFromHome: 0,
    halfDays: 0,
    absent: 0,
    onLeave: 0,
    weeklyOff: 0,
    holiday: 0,
    notMarked: 0,
  },
  leave: {
    pendingApprovals: 0,
    approvedThisMonth: 0,
    employeesOnLeaveToday: 0,
  },
  upcomingHolidays: [],
  pendingRegularizations: 0,
  recentActivity: [],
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
        <AdminDashboard />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

describe('AdminDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders employee, attendance, leave, and activity sections', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: fullDashboard } as AxiosResponse)
    renderPage()

    expect(await screen.findByText('Total employees')).toBeInTheDocument()
    expect(screen.getByText('8')).toBeInTheDocument()
    expect(screen.getByText('Pending leave approvals')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('Pending regularizations')).toBeInTheDocument()
    expect(screen.getByText('Dashboard Day')).toBeInTheDocument()
    expect(screen.getByText('Leave request approved')).toBeInTheDocument()
    expect(screen.getByText('Review leave approvals')).toBeInTheDocument()
  })

  it('shows clean empty states for a new tenant', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: emptyDashboard } as AxiosResponse)
    renderPage()

    expect(await screen.findByText('Total employees')).toBeInTheDocument()
    expect(
      screen.getByText('No holidays scheduled in the next 30 days.')
    ).toBeInTheDocument()
    expect(screen.getByText('No recent activity yet.')).toBeInTheDocument()
  })

  it('shows a retry card on error', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('network'))
    renderPage()

    expect(await screen.findByText('Unable to load the dashboard.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })
})
