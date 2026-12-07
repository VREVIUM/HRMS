import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { AxiosResponse } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ManagerDashboard } from './ManagerDashboard'
import { api } from '../../services/api'
import type { ManagerDashboard as ManagerDashboardData } from './types'

vi.mock('../../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}))

const dashboard: ManagerDashboardData = {
  team: { teamSize: 5, directReports: 3 },
  teamAttendanceToday: {
    date: '2026-12-06',
    present: 2,
    workFromHome: 0,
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
      startDate: '2026-12-07',
      endDate: '2026-12-09',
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
  })

  it('renders team size, attendance, and pending approvals', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: dashboard } as AxiosResponse)
    renderPage()

    expect(await screen.findByText('Team size')).toBeInTheDocument()
    expect(screen.getByText('5')).toBeInTheDocument()
    expect(screen.getByText('Direct reports')).toBeInTheDocument()
    expect(screen.getByText('Pending leave requests')).toBeInTheDocument()
    expect(screen.getAllByText('2').length).toBeGreaterThan(0)
    expect(screen.getByText('Review team leave')).toBeInTheDocument()
  })

  it('renders one calendar row per employee with approved leave bars', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: dashboard } as AxiosResponse)
    renderPage()

    expect(await screen.findByText('Dana One')).toBeInTheDocument()
    expect(screen.getByText('CL')).toBeInTheDocument()
    expect(
      screen.getByText('Team leave calendar · next 14 days')
    ).toBeInTheDocument()
  })
})
