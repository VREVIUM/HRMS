import { api } from '../../services/api'
import type { PageResponse } from '../../types/auth'
import type {
  Address,
  AddressRequest,
  Contact,
  ContactRequest,
  EmployeeDetail,
  EmployeeDocument,
  EmployeeDocumentRequest,
  EmployeeHistoryEntry,
  EmployeeListParams,
  EmployeeRequest,
  EmployeeSummary,
  EmploymentStatus,
} from '../../types/employee'

export async function fetchEmployees(
  params: EmployeeListParams
): Promise<PageResponse<EmployeeSummary>> {
  const response = await api.get<PageResponse<EmployeeSummary>>('/employees', { params })
  return response.data
}

export async function fetchEmployee(employeeId: string): Promise<EmployeeDetail> {
  const response = await api.get<EmployeeDetail>(`/employees/${employeeId}`)
  return response.data
}

export async function fetchMyProfile(): Promise<EmployeeDetail> {
  const response = await api.get<EmployeeDetail>('/employees/me')
  return response.data
}

export async function fetchMyTeam(): Promise<EmployeeSummary[]> {
  const response = await api.get<EmployeeSummary[]>('/employees/me/team')
  return response.data
}

export async function createEmployee(payload: EmployeeRequest): Promise<EmployeeDetail> {
  const response = await api.post<EmployeeDetail>('/employees', payload)
  return response.data
}

export async function updateEmployee(
  employeeId: string,
  payload: EmployeeRequest
): Promise<EmployeeDetail> {
  const response = await api.put<EmployeeDetail>(`/employees/${employeeId}`, payload)
  return response.data
}

export async function updateEmployeeStatus(
  employeeId: string,
  employmentStatus: EmploymentStatus
): Promise<EmployeeDetail> {
  const response = await api.patch<EmployeeDetail>(`/employees/${employeeId}/status`, {
    employmentStatus,
  })
  return response.data
}

export async function deleteEmployee(employeeId: string): Promise<void> {
  await api.delete(`/employees/${employeeId}`)
}

export interface EmployeeProvisionResult {
  tenantUserId: string
  email: string
  onboardingEmailSent: boolean
}

export async function provisionEmployeeUser(
  employeeId: string
): Promise<EmployeeProvisionResult> {
  const response = await api.post<EmployeeProvisionResult>(
    `/employees/${employeeId}/provision-user`
  )
  return response.data
}

export async function deprovisionEmployeeUser(employeeId: string): Promise<void> {
  await api.post(`/employees/${employeeId}/deprovision-user`)
}

export async function fetchEmployeeHistory(
  employeeId: string
): Promise<EmployeeHistoryEntry[]> {
  const response = await api.get<EmployeeHistoryEntry[]>(`/employees/${employeeId}/history`)
  return response.data
}

export async function fetchAddresses(employeeId: string): Promise<Address[]> {
  const response = await api.get<Address[]>(`/employees/${employeeId}/addresses`)
  return response.data
}

export async function createAddress(
  employeeId: string,
  payload: AddressRequest
): Promise<Address> {
  const response = await api.post<Address>(`/employees/${employeeId}/addresses`, payload)
  return response.data
}

export async function updateAddress(
  employeeId: string,
  addressId: string,
  payload: AddressRequest
): Promise<Address> {
  const response = await api.put<Address>(
    `/employees/${employeeId}/addresses/${addressId}`,
    payload
  )
  return response.data
}

export async function deleteAddress(employeeId: string, addressId: string): Promise<void> {
  await api.delete(`/employees/${employeeId}/addresses/${addressId}`)
}

export async function fetchContacts(employeeId: string): Promise<Contact[]> {
  const response = await api.get<Contact[]>(`/employees/${employeeId}/contacts`)
  return response.data
}

export async function createContact(
  employeeId: string,
  payload: ContactRequest
): Promise<Contact> {
  const response = await api.post<Contact>(`/employees/${employeeId}/contacts`, payload)
  return response.data
}

export async function updateContact(
  employeeId: string,
  contactId: string,
  payload: ContactRequest
): Promise<Contact> {
  const response = await api.put<Contact>(
    `/employees/${employeeId}/contacts/${contactId}`,
    payload
  )
  return response.data
}

export async function deleteContact(employeeId: string, contactId: string): Promise<void> {
  await api.delete(`/employees/${employeeId}/contacts/${contactId}`)
}

export async function fetchDocuments(employeeId: string): Promise<EmployeeDocument[]> {
  const response = await api.get<EmployeeDocument[]>(`/employees/${employeeId}/documents`)
  return response.data
}

export async function createDocument(
  employeeId: string,
  payload: EmployeeDocumentRequest
): Promise<EmployeeDocument> {
  const response = await api.post<EmployeeDocument>(
    `/employees/${employeeId}/documents`,
    payload
  )
  return response.data
}

export async function updateDocument(
  employeeId: string,
  documentId: string,
  payload: EmployeeDocumentRequest
): Promise<EmployeeDocument> {
  const response = await api.put<EmployeeDocument>(
    `/employees/${employeeId}/documents/${documentId}`,
    payload
  )
  return response.data
}

export async function deleteDocument(
  employeeId: string,
  documentId: string
): Promise<void> {
  await api.delete(`/employees/${employeeId}/documents/${documentId}`)
}
