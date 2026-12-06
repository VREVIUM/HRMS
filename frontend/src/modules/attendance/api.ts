import { api } from '../../services/api'
import type { PageResponse } from '../../types/auth'
import type {
  AttendanceCheckInRequest,
  AttendanceCheckOutRequest,
  AttendanceCorrectionRequest,
  AttendanceHoliday,
  AttendanceHolidayRequest,
  AttendanceHistoryEntry,
  AttendanceListParams,
  AttendanceManualEntryRequest,
  AttendancePeriodLock,
  AttendancePolicy,
  AttendancePolicyRequest,
  AttendanceRecord,
  MyAttendance,
  RegularizationCreateRequest,
  RegularizationListParams,
  RegularizationRequest,
  RegularizationReviewRequest,
} from './types'

export async function fetchMyAttendance(params: {
  from: string
  to: string
}): Promise<MyAttendance> {
  const response = await api.get<MyAttendance>('/attendance/me', { params })
  return response.data
}

export async function checkIn(payload: AttendanceCheckInRequest): Promise<AttendanceRecord> {
  const response = await api.post<AttendanceRecord>('/attendance/check-in', payload)
  return response.data
}

export async function checkOut(payload: AttendanceCheckOutRequest): Promise<AttendanceRecord> {
  const response = await api.post<AttendanceRecord>('/attendance/check-out', payload)
  return response.data
}

export async function fetchAttendanceRecords(
  params: AttendanceListParams
): Promise<PageResponse<AttendanceRecord>> {
  const response = await api.get<PageResponse<AttendanceRecord>>('/attendance', { params })
  return response.data
}

export async function fetchAttendanceRecord(attendanceId: string): Promise<AttendanceRecord> {
  const response = await api.get<AttendanceRecord>(`/attendance/${attendanceId}`)
  return response.data
}

export async function fetchAttendanceHistory(
  attendanceId: string
): Promise<AttendanceHistoryEntry[]> {
  const response = await api.get<AttendanceHistoryEntry[]>(
    `/attendance/${attendanceId}/history`
  )
  return response.data
}

export async function createAttendanceRecord(
  payload: AttendanceManualEntryRequest
): Promise<AttendanceRecord> {
  const response = await api.post<AttendanceRecord>('/attendance', payload)
  return response.data
}

export async function correctAttendanceRecord(
  attendanceId: string,
  payload: AttendanceCorrectionRequest
): Promise<AttendanceRecord> {
  const response = await api.put<AttendanceRecord>(`/attendance/${attendanceId}`, payload)
  return response.data
}

export async function fetchCurrentPolicy(): Promise<AttendancePolicy> {
  const response = await api.get<AttendancePolicy>('/attendance/policies/current')
  return response.data
}

export async function updateCurrentPolicy(
  payload: AttendancePolicyRequest
): Promise<AttendancePolicy> {
  const response = await api.put<AttendancePolicy>('/attendance/policies/current', payload)
  return response.data
}

export async function fetchHolidays(params: {
  from?: string
  to?: string
  workLocationId?: string
}): Promise<AttendanceHoliday[]> {
  const response = await api.get<AttendanceHoliday[]>('/attendance/holidays', { params })
  return response.data
}

export async function createHoliday(
  payload: AttendanceHolidayRequest
): Promise<AttendanceHoliday> {
  const response = await api.post<AttendanceHoliday>('/attendance/holidays', payload)
  return response.data
}

export async function updateHoliday(
  holidayId: string,
  payload: AttendanceHolidayRequest
): Promise<AttendanceHoliday> {
  const response = await api.put<AttendanceHoliday>(
    `/attendance/holidays/${holidayId}`,
    payload
  )
  return response.data
}

export async function deleteHoliday(holidayId: string): Promise<void> {
  await api.delete(`/attendance/holidays/${holidayId}`)
}

export async function fetchMyRegularizations(): Promise<RegularizationRequest[]> {
  const response = await api.get<RegularizationRequest[]>('/attendance/regularization/me')
  return response.data
}

export async function createRegularization(
  payload: RegularizationCreateRequest
): Promise<RegularizationRequest> {
  const response = await api.post<RegularizationRequest>(
    '/attendance/regularization',
    payload
  )
  return response.data
}

export async function fetchRegularizations(
  params: RegularizationListParams
): Promise<PageResponse<RegularizationRequest>> {
  const response = await api.get<PageResponse<RegularizationRequest>>(
    '/attendance/regularization',
    { params }
  )
  return response.data
}

export async function fetchRegularization(
  requestId: string
): Promise<RegularizationRequest> {
  const response = await api.get<RegularizationRequest>(
    `/attendance/regularization/${requestId}`
  )
  return response.data
}

export async function approveRegularization(
  requestId: string,
  payload: RegularizationReviewRequest
): Promise<RegularizationRequest> {
  const response = await api.post<RegularizationRequest>(
    `/attendance/regularization/${requestId}/approve`,
    payload
  )
  return response.data
}

export async function rejectRegularization(
  requestId: string,
  payload: RegularizationReviewRequest
): Promise<RegularizationRequest> {
  const response = await api.post<RegularizationRequest>(
    `/attendance/regularization/${requestId}/reject`,
    payload
  )
  return response.data
}

export async function cancelRegularization(
  requestId: string
): Promise<RegularizationRequest> {
  const response = await api.post<RegularizationRequest>(
    `/attendance/regularization/${requestId}/cancel`
  )
  return response.data
}

export async function fetchPeriodLocks(year?: number): Promise<AttendancePeriodLock[]> {
  const response = await api.get<AttendancePeriodLock[]>('/attendance/period-locks', {
    params: year ? { year } : undefined,
  })
  return response.data
}

export async function lockPeriod(payload: {
  year: number
  month: number
}): Promise<AttendancePeriodLock> {
  const response = await api.post<AttendancePeriodLock>('/attendance/period-locks', payload)
  return response.data
}

export async function reopenPeriod(periodLockId: string): Promise<AttendancePeriodLock> {
  const response = await api.post<AttendancePeriodLock>(
    `/attendance/period-locks/${periodLockId}/reopen`
  )
  return response.data
}
