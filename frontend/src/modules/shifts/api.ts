import { api } from '../../services/api'
import type { PageResponse } from '../../types/auth'
import type {
  CurrentShift,
  MyShift,
  Shift,
  ShiftAssignment,
  ShiftAssignmentRequest,
  ShiftListParams,
  ShiftRequest,
} from './types'

export async function fetchShifts(params: ShiftListParams): Promise<PageResponse<Shift>> {
  const response = await api.get<PageResponse<Shift>>('/shifts', { params })
  return response.data
}

export async function fetchShift(shiftId: string): Promise<Shift> {
  const response = await api.get<Shift>(`/shifts/${shiftId}`)
  return response.data
}

export async function createShift(payload: ShiftRequest): Promise<Shift> {
  const response = await api.post<Shift>('/shifts', payload)
  return response.data
}

export async function updateShift(shiftId: string, payload: ShiftRequest): Promise<Shift> {
  const response = await api.put<Shift>(`/shifts/${shiftId}`, payload)
  return response.data
}

export async function updateShiftStatus(shiftId: string, active: boolean): Promise<Shift> {
  const response = await api.patch<Shift>(`/shifts/${shiftId}/status`, {
    status: active ? 'ACTIVE' : 'INACTIVE',
  })
  return response.data
}

export async function deleteShift(shiftId: string): Promise<void> {
  await api.delete(`/shifts/${shiftId}`)
}

export async function fetchShiftAssignments(shiftId: string): Promise<ShiftAssignment[]> {
  const response = await api.get<ShiftAssignment[]>(`/shifts/${shiftId}/assignments`)
  return response.data
}

export async function fetchEmployeeShiftAssignments(
  employeeId: string
): Promise<ShiftAssignment[]> {
  const response = await api.get<ShiftAssignment[]>(
    `/employees/${employeeId}/shift-assignments`
  )
  return response.data
}

export async function fetchEmployeeCurrentShift(
  employeeId: string,
  asOf?: string
): Promise<CurrentShift | null> {
  const response = await api.get<CurrentShift>(
    `/employees/${employeeId}/shift-assignments/current`,
    { params: asOf ? { asOf } : undefined }
  )
  if (response.status === 204 || !response.data) {
    return null
  }
  return response.data
}

export async function assignShift(
  employeeId: string,
  payload: ShiftAssignmentRequest
): Promise<ShiftAssignment> {
  const response = await api.post<ShiftAssignment>(
    `/employees/${employeeId}/shift-assignments`,
    payload
  )
  return response.data
}

export async function endShiftAssignment(
  employeeId: string,
  assignmentId: string,
  effectiveTo: string
): Promise<ShiftAssignment> {
  const response = await api.patch<ShiftAssignment>(
    `/employees/${employeeId}/shift-assignments/${assignmentId}/end`,
    { effectiveTo }
  )
  return response.data
}

export async function fetchMyShift(): Promise<MyShift> {
  const response = await api.get<MyShift>('/shifts/me')
  return response.data
}
