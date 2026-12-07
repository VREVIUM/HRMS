import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AxiosResponse } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EmployeeDashboard } from './EmployeeDashboard'
import { api } from '../../services/api'
import type { EmployeeDashboard as EmployeeDashboardData } from './types'

vi.mock('../../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}))

const authState = vi.hoisted(() => ({
  permissions: [] as string[],
}))

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({
    user: {
      userId: 'user-1',
      tenantId: 'tenant-1',
      tenantSlug: 'acme',
      email: 'employee@example.com',
      fullName: 'Eli Employee',
      roles: ['EMPLOYEE'],
      permissions: authState.permissions,
      emailVerified: true,
    },
    status: 'authenticated',
    login: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn(),
  }),
}))

const dashboard: EmployeeDashboardData = {
  profile: {
    employeeId: 'employee-1',
    employeeCode: 'EMP-001',
    fullName: 'Eli Employee',
    designationName: 'Engineer',
    departmentName: 'Platform',
    workLocationName: 'Bengaluru',
    employmentStatus: 'ACTIVE',
    dateOfJoining: '2025-01-01',
    reportingManagerName: 'Mona Manager',
  },
  todayShift: {
    shiftId: 'shift-1',
    shiftCode: 'NIGHT',
    shiftName: 'Night Shift',
    startTime: '22:00:00',
    endTime: '06:00:00',
    isOvernight: true,
    endsAtLocal: '2026-12-07T06:00:00',
    endsAtNextDay: true,
  },
  todayAttendance: {
    attendanceId: null,
    attendanceDate: '2026-12-06',
    status: 'NOT_MARKED',
    checkInAt: null,
    checkOutAt: null,
    workedMinutes: null,
    canCheckIn: true,
    canCheckOut: false,
  },
  monthAttendance: {
    year: 2026,
    month: 12,
    presentDays: 4,
    halfDays: 1,
    absentDays: 0,
    onLeaveDays: 1,
    weeklyOffDays: 2,
    holidayDays: 0,
    notMarkedDays: 0,
    totalWorkedMinutes: 2400,
    lateDays: 1,
    earlyDepartures: 0,
  },
  leaveBalances: [
    {
      leaveTypeId: 'type-1',
      leaveTypeCode: 'CL',
      leaveTypeName: 'Casual Leave',
      balanceDays: 10,
      usedDays: 2,
      annualEntitlementDays: 12,
    },
  ],
  pendingLeaveRequests: 1,
  recentLeaveRequests: [
    {
      leaveRequestId: 'request-1',
      leaveTypeCode: 'CL',
      startDate: '2026-12-10',
      endDate: '2026-12-10',
      totalDays: 1,
      status: 'PENDING',
      appliedAt: '2026-12-06T09:00:00Z',
    },
  ],
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <EmployeeDashboard />
    </QueryClientProvider>
  )
}

describe('EmployeeDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    authState.permissions = ['ATTENDANCE_CHECK_IN', 'ATTENDANCE_CHECK_OUT']
    vi.mocked(api.get).mockResolvedValue({ data: dashboard } as AxiosResponse)
    vi.mocked(api.post).mockResolvedValue({ data: {} } as AxiosResponse)
  })

  it('renders profile, overnight shift, attendance, and leave data', async () => {
    renderPage()

    expect(await screen.findByText('Welcome, Eli Employee')).toBeInTheDocument()
    expect(screen.getByText('Night Shift')).toBeInTheDocument()
    expect(screen.getByText('Overnight · ends next day')).toBeInTheDocument()
    expect(screen.getByText('Casual Leave')).toBeInTheDocument()
    expect(screen.getByText('10')).toBeInTheDocument()
    expect(screen.getByText('Pending leave requests')).toBeInTheDocument()
    expect(screen.getByText('PENDING')).toBeInTheDocument()
  })

  it('checks in from the dashboard when allowed', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Check in' }))

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/attendance/check-in', {})
    )
  })

  it('shows empty states when there are no balances or leave requests', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        ...dashboard,
        leaveBalances: [],
        recentLeaveRequests: [],
        pendingLeaveRequests: 0,
        todayShift: null,
      },
    } as AxiosResponse)
    renderPage()

    expect(
      await screen.findByText('No leave balances are configured for this year.')
    ).toBeInTheDocument()
    expect(screen.getByText('You have no leave requests yet.')).toBeInTheDocument()
  })
})
