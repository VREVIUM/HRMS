import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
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
      permissions: ['AUDIT_LOG_READ'],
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
  setupProgress: {
    employees: 8,
    departments: 2,
    designations: 3,
    workLocations: 1,
    leaveTypes: 2,
    shifts: 1,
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
    notMarked: 2,
  },
  attendanceTrend: [
    { date: '2026-12-05', present: 3, absent: 0, onLeave: 1, notMarked: 4 },
    { date: '2026-12-06', present: 2, absent: 1, onLeave: 0, notMarked: 2 },
  ],
  leave: {
    pendingApprovals: 3,
    approvedThisMonth: 4,
    employeesOnLeaveToday: 1,
  },
  leaveByType: [
    {
      leaveTypeId: 'type-1',
      leaveTypeCode: 'CL',
      leaveTypeName: 'Casual Leave',
      requests: 4,
      days: 6,
    },
  ],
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
      eventType: 'LEAVE_APPROVED',
      occurredAt: '2026-12-06T09:00:00Z',
      actorUserId: 'user-1',
      actorName: 'Hana Hr',
      summary: 'Leave approved',
      referenceId: 'request-1',
      referenceType: 'LEAVE_REQUEST',
    },
  ],
}

const emptyDashboard: AdminDashboardData = {
  ...fullDashboard,
  employees: {
    totalEmployees: 0,
    activeEmployees: 0,
    inactiveEmployees: 0,
    onNoticeEmployees: 0,
    terminatedEmployees: 0,
  },
  setupProgress: {
    employees: 0,
    departments: 0,
    designations: 0,
    workLocations: 0,
    leaveTypes: 0,
    shifts: 0,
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
  attendanceTrend: [],
  leave: {
    pendingApprovals: 0,
    approvedThisMonth: 0,
    employeesOnLeaveToday: 0,
  },
  leaveByType: [],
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
    window.localStorage.clear()
  })

  it('renders all nine attendance counts and reconciles them to headcount', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: fullDashboard } as AxiosResponse)
    renderPage()

    const heading = await screen.findByText('Attendance today')
    const card = heading.closest('.rounded-xl') as HTMLElement
    expect(card).not.toBeNull()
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
      expect(within(card).getByText(label)).toBeInTheDocument()
    }
    expect(within(card).getByText('includes 1 WFH')).toBeInTheDocument()
    expect(
      within(card).getByText('6 of 8 accounted for · 2 not marked yet')
    ).toBeInTheDocument()
  })

  it('renders the seven-day trend and leave-by-type charts', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: fullDashboard } as AxiosResponse)
    renderPage()

    expect(
      await screen.findByText('Attendance trend · last 7 days')
    ).toBeInTheDocument()
    expect(screen.getByText('Leave by type · this month')).toBeInTheDocument()
    expect(screen.getByText('Casual Leave')).toBeInTheDocument()
    expect(screen.getByText('6 days · 4 requests')).toBeInTheDocument()
  })

  it('shows meaningful chart empty states', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: emptyDashboard } as AxiosResponse)
    renderPage()

    expect(
      await screen.findByText('No attendance recorded in the last seven days.')
    ).toBeInTheDocument()
    expect(screen.getByText('No approved leave this month.')).toBeInTheDocument()
  })

  it('shows the four-step setup checklist for a new tenant', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: emptyDashboard } as AxiosResponse)
    renderPage()

    expect(await screen.findByText('Set up your workspace')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Add your first employees/ })).toHaveAttribute(
      'href',
      '/dashboard/employees/new'
    )
    expect(screen.getByRole('link', { name: /Create departments/ })).toHaveAttribute(
      'href',
      '/dashboard/organization/departments'
    )
    expect(screen.getByRole('link', { name: /Configure leave types/ })).toHaveAttribute(
      'href',
      '/dashboard/leave/types'
    )
    expect(screen.getByRole('link', { name: /Create a shift/ })).toHaveAttribute(
      'href',
      '/dashboard/shifts/new'
    )
  })

  it('shows freshness and a working refresh control', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: fullDashboard } as AxiosResponse)
    renderPage()

    expect(await screen.findByText(/As of /)).toBeInTheDocument()
    const refresh = screen.getByRole('button', { name: 'Refresh' })
    refresh.click()
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('turns recent activity into a linked, human sentence', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: fullDashboard } as AxiosResponse)
    renderPage()

    expect(
      await screen.findByText('Hana Hr approved a leave request')
    ).toBeInTheDocument()
    const activity = screen.getByText('Hana Hr approved a leave request').closest('li')
    expect(activity).not.toBeNull()
    expect(within(activity as HTMLElement).getByRole('link', { name: 'View record' }))
      .toHaveAttribute('href', '/dashboard/leave/approvals')
    expect(screen.getByRole('link', { name: 'View all activity' })).toHaveAttribute(
      'href',
      '/dashboard/audit-log'
    )
  })

  it('uses the full shell width instead of a capped column', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: fullDashboard } as AxiosResponse)
    const { container } = renderPage()

    await screen.findByText('Total employees')
    expect(container.querySelector('[class*="max-w-6xl"]')).toBeNull()
    expect(container.querySelector('[class*="max-w-5xl"]')).toBeNull()
  })

  it('shows a retry card on a generic error', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('network'))
    renderPage()

    expect(await screen.findByText('network')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Retry/ })).toBeInTheDocument()
  })
})
