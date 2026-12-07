import { describe, expect, it } from 'vitest'
import {
  adminDashboardFixture,
  managerDashboardFixture,
  platformDashboardFixture,
} from './contractFixtures'

describe('dashboard contract fixtures', () => {
  it('admin employee totals reconcile', () => {
    const employees = adminDashboardFixture.employees
    expect(employees.totalEmployees).toBe(
      employees.activeEmployees +
        employees.inactiveEmployees +
        employees.onNoticeEmployees +
        employees.terminatedEmployees
    )
  })

  it('admin attendance counts add up to the active roster', () => {
    const attendance = adminDashboardFixture.attendanceToday
    const marked =
      attendance.present +
      attendance.halfDays +
      attendance.absent +
      attendance.onLeave +
      attendance.weeklyOff +
      attendance.holiday
    expect(marked + attendance.notMarked).toBe(40)
    // present already includes work-from-home
    expect(attendance.workFromHome).toBeLessThanOrEqual(attendance.present)
  })

  it('manager approval sub-fields are independently nullable', () => {
    expect(managerDashboardFixture.pendingTeamApprovals.leaveRequests).toBe(2)
    expect(managerDashboardFixture.pendingTeamApprovals.regularizations).toBeNull()
  })

  it('platform tenant totals reconcile', () => {
    const tenants = platformDashboardFixture.tenants
    expect(tenants.totalTenants).toBe(
      tenants.activeTenants + tenants.suspendedTenants + tenants.inactiveTenants
    )
  })
})
