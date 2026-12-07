export interface EmployeeTotals {
  totalEmployees: number
  activeEmployees: number
  inactiveEmployees: number
  onNoticeEmployees: number
  terminatedEmployees: number
}

export interface AttendanceToday {
  date: string
  present: number
  workFromHome: number
  halfDays: number
  absent: number
  onLeave: number
  weeklyOff: number
  holiday: number
  notMarked: number
}

export interface LeaveSummary {
  pendingApprovals: number
  approvedThisMonth: number
  employeesOnLeaveToday: number
}

export interface UpcomingHoliday {
  holidayDate: string
  holidayName: string
  applicableWorkLocationId: string | null
  applicableWorkLocationName: string | null
}

export interface RecentActivity {
  eventType: string
  occurredAt: string
  actorUserId: string | null
  actorName: string | null
  summary: string
  referenceId: string | null
  referenceType: string | null
}

export interface AdminDashboard {
  employees: EmployeeTotals | null
  attendanceToday: AttendanceToday | null
  leave: LeaveSummary | null
  upcomingHolidays: UpcomingHoliday[] | null
  pendingRegularizations: number | null
  recentActivity: RecentActivity[] | null
}

export interface TeamSummary {
  teamSize: number
  directReports: number
}

export interface TeamAttendanceToday {
  date: string
  present: number
  workFromHome: number
  halfDays: number
  absent: number
  onLeave: number
  weeklyOff: number
  holiday: number
  notMarked: number
}

export interface PendingTeamApprovals {
  leaveRequests: number | null
  regularizations: number | null
}

export interface TeamLeaveCalendarEntry {
  employeeId: string
  employeeCode: string | null
  employeeName: string | null
  leaveTypeCode: string | null
  leaveTypeName: string | null
  startDate: string
  endDate: string
  halfDay: boolean
}

export interface ManagerDashboard {
  team: TeamSummary | null
  teamAttendanceToday: TeamAttendanceToday | null
  pendingTeamApprovals: PendingTeamApprovals | null
  teamLeaveCalendar: TeamLeaveCalendarEntry[] | null
}

export interface EmployeeProfile {
  employeeId: string
  employeeCode: string
  fullName: string
  designationName: string | null
  departmentName: string | null
  workLocationName: string | null
  employmentStatus: string
  dateOfJoining: string
  reportingManagerName: string | null
}

export interface TodayShift {
  shiftId: string
  shiftCode: string
  shiftName: string
  startTime: string
  endTime: string
  isOvernight: boolean
  endsAtLocal: string
  endsAtNextDay: boolean
}

export interface TodayAttendance {
  attendanceId: string | null
  attendanceDate: string
  status: string
  checkInAt: string | null
  checkOutAt: string | null
  workedMinutes: number | null
  canCheckIn: boolean
  canCheckOut: boolean
}

export interface MonthAttendanceSummary {
  year: number
  month: number
  presentDays: number
  halfDays: number
  absentDays: number
  onLeaveDays: number
  weeklyOffDays: number
  holidayDays: number
  notMarkedDays: number
  totalWorkedMinutes: number
  lateDays: number
  earlyDepartures: number
}

export interface LeaveBalanceSummary {
  leaveTypeId: string
  leaveTypeCode: string | null
  leaveTypeName: string | null
  balanceDays: number
  usedDays: number
  annualEntitlementDays: number | null
}

export interface RecentLeaveRequest {
  leaveRequestId: string
  leaveTypeCode: string | null
  startDate: string
  endDate: string
  totalDays: number
  status: string
  appliedAt: string
}

export interface EmployeeDashboard {
  profile: EmployeeProfile | null
  todayShift: TodayShift | null
  todayAttendance: TodayAttendance | null
  monthAttendance: MonthAttendanceSummary | null
  leaveBalances: LeaveBalanceSummary[] | null
  pendingLeaveRequests: number | null
  recentLeaveRequests: RecentLeaveRequest[] | null
}

export interface TenantTotals {
  totalTenants: number
  activeTenants: number
  suspendedTenants: number
  inactiveTenants: number
}

export interface RecentTenant {
  tenantId: string
  slug: string
  displayName: string
  status: number
  createdAt: string
}

export interface PlatformDashboard {
  tenants: TenantTotals
  recentTenants: RecentTenant[]
}
