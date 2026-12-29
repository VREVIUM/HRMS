import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AttendanceTrendChart } from './AttendanceTrendChart'
import { LeaveByTypeChart } from './LeaveByTypeChart'

describe('AttendanceTrendChart', () => {
  it('renders seven points with a text alternative', () => {
    render(
      <AttendanceTrendChart
        points={[
          { date: '2026-12-05', present: 3, absent: 0, onLeave: 1, notMarked: 4 },
          { date: '2026-12-06', present: 2, absent: 1, onLeave: 0, notMarked: 2 },
        ]}
      />
    )

    expect(screen.getByText('Attendance trend · last 7 days')).toBeInTheDocument()
    expect(screen.getByText('05 Dec')).toBeInTheDocument()
    expect(screen.getByText('06 Dec')).toBeInTheDocument()
    expect(screen.getByText(/Seven-day attendance trend:/)).toBeInTheDocument()
  })

  it('renders an empty state when nothing was recorded', () => {
    render(<AttendanceTrendChart points={[]} />)

    expect(
      screen.getByText('No attendance recorded in the last seven days.')
    ).toBeInTheDocument()
  })
})

describe('LeaveByTypeChart', () => {
  it('renders a bar row per leave type', () => {
    render(
      <LeaveByTypeChart
        items={[
          {
            leaveTypeId: 'type-1',
            leaveTypeCode: 'CL',
            leaveTypeName: 'Casual Leave',
            requests: 4,
            days: 6,
          },
        ]}
      />
    )

    expect(screen.getByText('Leave by type · this month')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Leave requests approved this month, by leave type; percentage is the share of approved leave days.'
      )
    ).toBeInTheDocument()
    expect(screen.getByText('Casual Leave')).toBeInTheDocument()
    expect(screen.getByText('100.0%')).toBeInTheDocument()
    expect(screen.getByText('6 days · 4 requests')).toBeInTheDocument()
    expect(screen.getByText('6 approved days in total')).toBeInTheDocument()
  })

  it('renders grouped shares across multiple leave types', () => {
    render(
      <LeaveByTypeChart
        items={[
          {
            leaveTypeId: 'type-1',
            leaveTypeCode: 'CL',
            leaveTypeName: 'Casual Leave',
            requests: 1,
            days: 2,
          },
          {
            leaveTypeId: 'type-2',
            leaveTypeCode: 'SL',
            leaveTypeName: 'Sick Leave',
            requests: 2,
            days: 6,
          },
        ]}
      />
    )

    expect(screen.getByText('Casual Leave')).toBeInTheDocument()
    expect(screen.getByText('Sick Leave')).toBeInTheDocument()
    expect(screen.getByText('25.0%')).toBeInTheDocument()
    expect(screen.getByText('75.0%')).toBeInTheDocument()
    expect(screen.getByText('8 approved days in total')).toBeInTheDocument()
  })

  it('renders an empty state when there is no approved leave', () => {
    render(<LeaveByTypeChart items={[]} />)

    expect(screen.getByText('No approved leave this month.')).toBeInTheDocument()
  })
})
