export type EmploymentStatus = 'ACTIVE' | 'INACTIVE' | 'ON_NOTICE' | 'TERMINATED'

export type EmployeeHistoryChangeType =
  | 'EMPLOYMENT_STATUS'
  | 'DEPARTMENT'
  | 'DESIGNATION'
  | 'REPORTING_MANAGER'
  | 'WORK_LOCATION'
  | 'EMPLOYMENT_TYPE'

export interface EmployeeHistoryEntry {
  employeeHistoryId: string
  employeeId: string
  changeType: EmployeeHistoryChangeType
  oldValue: Record<string, unknown> | null
  newValue: Record<string, unknown> | null
  effectiveFrom: string
  changedBy: string
  changeReason: string | null
}

export interface EmployeeSummary {
  employeeId: string
  employeeCode: string
  firstName: string
  middleName: string | null
  lastName: string
  officialEmail: string
  dateOfJoining: string
  departmentId: string | null
  departmentName: string | null
  designationId: string | null
  designationName: string | null
  workLocationId: string | null
  workLocationName: string | null
  branchId: string | null
  branchName: string | null
  reportingManagerId: string | null
  reportingManagerName: string | null
  employmentStatus: EmploymentStatus
  profilePhotoUrl: string | null
  active: boolean
  createdAt: string
  updatedAt: string
}

export interface EmployeeDetail extends EmployeeSummary {
  tenantUserId: string | null
  provisioned: boolean
  dateOfBirth: string | null
  gender: string | null
  personalEmail: string | null
  contactNumber: string | null
  employmentTypeId: string | null
  employmentTypeName: string | null
  qualification: string | null
  workExperienceYears: number | null
}

export interface EmployeeRequest {
  employeeCode?: string
  firstName: string
  middleName?: string
  lastName: string
  dateOfBirth?: string
  gender?: string
  personalEmail?: string
  officialEmail: string
  contactNumber?: string
  dateOfJoining: string
  departmentId?: string
  designationId?: string
  reportingManagerId?: string
  employmentTypeId?: string
  workLocationId?: string
  qualification?: string
  workExperienceYears?: number
  profilePhotoUrl?: string
}

export interface Address {
  employeeAddressId: string
  employeeId: string
  addressType: 'CURRENT' | 'PERMANENT'
  addressLine1: string
  addressLine2: string | null
  city: string
  state: string
  pinCode: string | null
  country: string | null
  createdAt: string
  updatedAt: string
}

export interface AddressRequest {
  addressType: 'CURRENT' | 'PERMANENT'
  addressLine1: string
  addressLine2?: string
  city: string
  state: string
  pinCode?: string
  country?: string
}

export interface Contact {
  employeeContactId: string
  employeeId: string
  contactType: 'PERSONAL_EMAIL' | 'PERSONAL_PHONE' | 'EMERGENCY'
  contactValue: string
  contactName: string | null
  relationship: string | null
  createdAt: string
  updatedAt: string
}

export interface ContactRequest {
  contactType: 'PERSONAL_EMAIL' | 'PERSONAL_PHONE' | 'EMERGENCY'
  contactValue: string
  contactName?: string
  relationship?: string
}

export interface EmployeeDocument {
  employeeDocumentId: string
  employeeId: string
  documentType: string
  documentName: string
  documentUrl: string
  issuedDate: string | null
  expiryDate: string | null
  createdAt: string
  updatedAt: string
}

export interface EmployeeDocumentRequest {
  documentType: string
  documentName: string
  documentUrl: string
  issuedDate?: string
  expiryDate?: string
}

export const EMPLOYMENT_STATUSES: EmploymentStatus[] = [
  'ACTIVE',
  'INACTIVE',
  'ON_NOTICE',
  'TERMINATED',
]

export interface EmployeeListParams {
  page: number
  size: number
  q?: string
  departmentId?: string
  designationId?: string
  branchId?: string
  employmentStatus?: string
  reportingManagerId?: string
  sort?: string
  direction?: 'asc' | 'desc'
}
