export type AttendanceStatus =
  | 'PRESENT'
  | 'ABSENT'
  | 'HALF_DAY'
  | 'WEEKLY_OFF'
  | 'HOLIDAY'
  | 'ON_LEAVE'
  | 'WORK_FROM_HOME'
  | 'NOT_MARKED'

export const ATTENDANCE_STATUSES: AttendanceStatus[] = [
  'PRESENT',
  'ABSENT',
  'HALF_DAY',
  'WEEKLY_OFF',
  'HOLIDAY',
  'ON_LEAVE',
  'WORK_FROM_HOME',
  'NOT_MARKED',
]

export const PRESENCE_STATUSES: AttendanceStatus[] = [
  'PRESENT',
  'HALF_DAY',
  'WORK_FROM_HOME',
]

export interface AttendanceRecord {
  attendanceId: string
  employeeId: string
  employeeCode: string | null
  employeeName: string | null
  attendanceDate: string
  status: AttendanceStatus
  shiftId: string | null
  shiftCode: string | null
  shiftName: string | null
  shiftStartTime: string | null
  shiftEndTime: string | null
  shiftOvernight: boolean
  expectedStartAt: string | null
  expectedEndAt: string | null
  checkInAt: string | null
  checkOutAt: string | null
  checkInSource: 'SELF' | 'HR' | null
  checkOutSource: 'SELF' | 'HR' | null
  breakMinutes: number
  workedMinutes: number | null
  lateMinutes: number
  earlyDepartureMinutes: number
  remarks: string | null
  createdAt: string
  updatedAt: string
}

export interface AttendanceSummary {
  employeeId: string
  employeeCode: string | null
  employeeName: string | null
  from: string
  to: string
  totalDays: number
  expectedWorkingDays: number
  presentDays: number
  workFromHomeDays: number
  halfDays: number
  absentDays: number
  weeklyOffDays: number
  holidayDays: number
  onLeaveDays: number
  notMarkedDays: number
  totalWorkedMinutes: number
  lateCount: number
  earlyDepartureCount: number
}

export interface MyAttendance {
  employeeId: string
  employeeCode: string
  employeeName: string
  from: string
  to: string
  records: AttendanceRecord[]
  summary: AttendanceSummary
}

export interface AttendanceHistoryEntry {
  attendanceHistoryId: string
  changeType: string
  oldValue: Record<string, unknown> | null
  newValue: Record<string, unknown> | null
  effectiveFrom: string
  changedBy: string
  changeReason: string | null
}

export interface AttendanceListParams {
  page: number
  size: number
  from?: string
  to?: string
  employeeId?: string
  status?: string
  sort?: string
  direction?: 'asc' | 'desc'
}

export interface AttendanceCheckInRequest {
  workFromHome?: boolean
  remarks?: string | null
}

export interface AttendanceCheckOutRequest {
  remarks?: string | null
}

export interface AttendanceManualEntryRequest {
  employeeId: string
  attendanceDate: string
  status: AttendanceStatus
  checkInAt?: string | null
  checkOutAt?: string | null
  remarks?: string | null
}

export interface AttendanceCorrectionRequest {
  status: AttendanceStatus
  checkInAt?: string | null
  checkOutAt?: string | null
  remarks?: string | null
  changeReason: string
}

export interface AttendancePolicy {
  attendancePolicyId: string
  policyName: string
  standardStartTime: string
  standardEndTime: string
  gracePeriodMinutes: number
  earlyDepartureGraceMinutes: number
  halfDayMinimumMinutes: number
  fullDayMinimumMinutes: number
  weeklyOffDays: number[]
  maxRegularizationDaysBack: number
  description: string | null
  active: boolean
  createdAt: string
  updatedAt: string
}

export interface AttendancePolicyRequest {
  policyName: string
  standardStartTime: string
  standardEndTime: string
  gracePeriodMinutes: number
  earlyDepartureGraceMinutes: number
  halfDayMinimumMinutes: number
  fullDayMinimumMinutes: number
  weeklyOffDays: number[]
  maxRegularizationDaysBack: number
  description?: string | null
}

export interface AttendanceHoliday {
  holidayId: string
  holidayDate: string
  holidayName: string
  applicableWorkLocationId: string | null
  applicableWorkLocationName: string | null
  description: string | null
  createdAt: string
  updatedAt: string
}

export interface AttendanceHolidayRequest {
  holidayDate: string
  holidayName: string
  applicableWorkLocationId?: string | null
  description?: string | null
}

export type RegularizationStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED'

export interface RegularizationRequest {
  regularizationRequestId: string
  employeeId: string
  employeeCode: string | null
  employeeName: string | null
  attendanceDate: string
  requestedCheckInAt: string | null
  requestedCheckOutAt: string | null
  status: RegularizationStatus
  reason: string
  reviewedBy: string | null
  reviewedAt: string | null
  reviewRemarks: string | null
  attendanceId: string | null
  createdAt: string
  updatedAt: string
}

export interface RegularizationCreateRequest {
  attendanceDate: string
  requestedCheckIn?: string | null
  requestedCheckOut?: string | null
  reason: string
}

export interface RegularizationListParams {
  page: number
  size: number
  status?: string
  employeeId?: string
  from?: string
  to?: string
}

export interface RegularizationReviewRequest {
  reviewRemarks?: string | null
}

export interface AttendancePeriodLock {
  periodLockId: string
  year: number
  month: number
  locked: boolean
  lockedAt: string | null
  lockedBy: string | null
  reopenedAt: string | null
  reopenedBy: string | null
  createdAt: string
}
