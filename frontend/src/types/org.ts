export interface OrganizationProfile {
  organizationProfileId: string
  tenantId: string
  legalName: string
  logoUrl: string | null
  website: string | null
  businessEmail: string | null
  contactNumber: string | null
  addressLine1: string | null
  addressLine2: string | null
  city: string | null
  state: string | null
  pinCode: string | null
  country: string | null
  currency: string
  timezone: string
  dateFormat: string
  weekStart: number
  financialYearStartMonth: number
  defaultWorkingDays: number
  employeeCodePrefix: string
  createdAt: string
  updatedAt: string
}

export interface OrganizationProfileUpdate {
  legalName?: string
  logoUrl?: string
  website?: string
  businessEmail?: string
  contactNumber?: string
  addressLine1?: string
  addressLine2?: string
  city?: string
  state?: string
  pinCode?: string
  country?: string
  currency?: string
  timezone: string
  dateFormat: string
  weekStart: number
  financialYearStartMonth: number
  defaultWorkingDays: number
  employeeCodePrefix: string
}

interface OrgMasterBase {
  active: boolean
  createdAt: string
  updatedAt: string
}

export interface Department extends OrgMasterBase {
  departmentId: string
  departmentCode: string
  departmentName: string
  parentDepartmentId: string | null
  parentDepartmentName: string | null
  description: string | null
}

export interface DepartmentRequest {
  departmentCode: string
  departmentName: string
  parentDepartmentId: string | null
  description: string | null
}

export interface Designation extends OrgMasterBase {
  designationId: string
  designationCode: string
  designationName: string
  description: string | null
}

export interface DesignationRequest {
  designationCode: string
  designationName: string
  description: string | null
}

export interface Branch extends OrgMasterBase {
  branchId: string
  branchCode: string
  branchName: string
  addressLine1: string | null
  addressLine2: string | null
  city: string | null
  state: string | null
  pinCode: string | null
  country: string | null
  timezone: string | null
}

export interface BranchRequest {
  branchCode: string
  branchName: string
  addressLine1: string | null
  addressLine2: string | null
  city: string | null
  state: string | null
  pinCode: string | null
  country: string | null
  timezone: string | null
}

export interface WorkLocation extends OrgMasterBase {
  workLocationId: string
  branchId: string
  branchName: string
  workLocationCode: string
  workLocationName: string
  addressLine1: string | null
  addressLine2: string | null
  city: string | null
  state: string | null
  pinCode: string | null
}

export interface WorkLocationRequest {
  branchId: string
  workLocationCode: string
  workLocationName: string
  addressLine1: string | null
  addressLine2: string | null
  city: string | null
  state: string | null
  pinCode: string | null
}

export interface EmploymentType extends OrgMasterBase {
  employmentTypeId: string
  employmentTypeCode: string
  employmentTypeName: string
  description: string | null
}

export interface EmploymentTypeRequest {
  employmentTypeCode: string
  employmentTypeName: string
  description: string | null
}
