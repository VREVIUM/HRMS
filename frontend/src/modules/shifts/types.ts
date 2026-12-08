export interface Shift {
  shiftId: string
  shiftCode: string
  shiftName: string
  startTime: string
  endTime: string
  isOvernight: boolean
  breakDurationMinutes: number
  gracePeriodMinutes: number
  workingDays: number[]
  workingDaysSummary: string
  weeklyOffSummary: string
  applicableWorkLocationId: string | null
  applicableWorkLocationName: string | null
  description: string | null
  active: boolean
  createdAt: string
  updatedAt: string
}

export interface ShiftRequest {
  shiftCode: string
  shiftName: string
  startTime: string
  endTime: string
  breakDurationMinutes: number
  gracePeriodMinutes: number
  workingDays: number[]
  applicableWorkLocationId: string | null
  description?: string | null
  active: boolean
}

export interface ShiftListParams {
  page: number
  size: number
  q?: string
  active?: boolean
  applicableWorkLocationId?: string
  sort?: string
  direction?: 'asc' | 'desc'
}

export interface ShiftAssignment {
  shiftAssignmentId: string
  employeeId: string
  employeeCode: string | null
  employeeName: string | null
  shiftId: string
  shiftCode: string | null
  shiftName: string | null
  startTime: string | null
  endTime: string | null
  isOvernight: boolean
  effectiveFrom: string
  effectiveTo: string | null
  assignedBy: string
  changeReason: string | null
  active: boolean
  createdAt: string
  updatedAt: string
}

export interface CurrentShift {
  shiftAssignmentId: string
  employeeId: string
  employeeCode: string | null
  employeeName: string | null
  shiftId: string
  shiftCode: string | null
  shiftName: string | null
  startTime: string | null
  endTime: string | null
  isOvernight: boolean
  effectiveFrom: string
  effectiveTo: string | null
  assignedBy: string
  changeReason: string | null
  asOfDate: string
  endsAtLocal: string | null
  endsAtNextDay: boolean
}

export interface MyShift {
  employeeId: string
  employeeCode: string
  employeeName: string
  current: CurrentShift | null
  history: ShiftAssignment[]
}

export interface ShiftAssignmentRequest {
  shiftId: string
  effectiveFrom: string
  effectiveTo?: string | null
  changeReason?: string | null
}
