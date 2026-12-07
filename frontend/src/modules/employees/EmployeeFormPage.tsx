import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { api } from '../../services/api'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { RequirePermission } from '../../components/RequirePermission'
import { SelectField, TextField } from '../../components/FormFields'
import type { PageResponse } from '../../types/auth'
import type { Department, Designation, EmploymentType, WorkLocation } from '../../types/org'
import type { EmployeeDetail, EmployeeRequest, EmployeeSummary } from '../../types/employee'
import { createEmployee, fetchEmployee, updateEmployee } from './api'

const optionalEmail = z.union([
  z.literal(''),
  z.string().email('Enter a valid email address').max(255),
])

const employeeSchema = z.object({
  employeeCode: z.string().max(40, 'Employee code supports up to 40 characters'),
  firstName: z.string().min(1, 'First name is required').max(100),
  middleName: z.string().max(100),
  lastName: z.string().min(1, 'Last name is required').max(100),
  dateOfBirth: z
    .string()
    .refine(
      (value) => value === '' || new Date(value).getTime() < Date.now(),
      'Date of birth must be in the past'
    ),
  gender: z.string(),
  personalEmail: optionalEmail,
  officialEmail: z
    .string()
    .min(1, 'Official email is required')
    .email('Official email must be valid')
    .max(255),
  contactNumber: z.string().max(30),
  dateOfJoining: z.string().min(1, 'Date of joining is required'),
  departmentId: z.string(),
  designationId: z.string(),
  reportingManagerId: z.string(),
  employmentTypeId: z.string(),
  workLocationId: z.string(),
  qualification: z.string().max(200),
  workExperienceYears: z
    .string()
    .refine(
      (value) => value === '' || /^\d{1,3}(\.\d)?$/.test(value),
      'Use up to 3 digits and one decimal place'
    ),
  profilePhotoUrl: z.string().max(500),
})

type EmployeeFormValues = z.infer<typeof employeeSchema>

const emptyEmployee: EmployeeFormValues = {
  employeeCode: '',
  firstName: '',
  middleName: '',
  lastName: '',
  dateOfBirth: '',
  gender: '',
  personalEmail: '',
  officialEmail: '',
  contactNumber: '',
  dateOfJoining: new Date().toISOString().slice(0, 10),
  departmentId: '',
  designationId: '',
  reportingManagerId: '',
  employmentTypeId: '',
  workLocationId: '',
  qualification: '',
  workExperienceYears: '',
  profilePhotoUrl: '',
}

function toFormValues(employee: EmployeeDetail): EmployeeFormValues {
  return {
    employeeCode: employee.employeeCode,
    firstName: employee.firstName,
    middleName: employee.middleName ?? '',
    lastName: employee.lastName,
    dateOfBirth: employee.dateOfBirth ?? '',
    gender: employee.gender ?? '',
    personalEmail: employee.personalEmail ?? '',
    officialEmail: employee.officialEmail,
    contactNumber: employee.contactNumber ?? '',
    dateOfJoining: employee.dateOfJoining,
    departmentId: employee.departmentId ?? '',
    designationId: employee.designationId ?? '',
    reportingManagerId: employee.reportingManagerId ?? '',
    employmentTypeId: employee.employmentTypeId ?? '',
    workLocationId: employee.workLocationId ?? '',
    qualification: employee.qualification ?? '',
    workExperienceYears:
      employee.workExperienceYears === null ? '' : String(employee.workExperienceYears),
    profilePhotoUrl: employee.profilePhotoUrl ?? '',
  }
}

function employeePayload(values: EmployeeFormValues): EmployeeRequest {
  return {
    employeeCode: values.employeeCode.trim() || undefined,
    firstName: values.firstName.trim(),
    middleName: values.middleName.trim() || undefined,
    lastName: values.lastName.trim(),
    dateOfBirth: values.dateOfBirth || undefined,
    gender: values.gender || undefined,
    personalEmail: values.personalEmail.trim() || undefined,
    officialEmail: values.officialEmail.trim(),
    contactNumber: values.contactNumber.trim() || undefined,
    dateOfJoining: values.dateOfJoining,
    departmentId: values.departmentId || undefined,
    designationId: values.designationId || undefined,
    reportingManagerId: values.reportingManagerId || undefined,
    employmentTypeId: values.employmentTypeId || undefined,
    workLocationId: values.workLocationId || undefined,
    qualification: values.qualification.trim() || undefined,
    workExperienceYears:
      values.workExperienceYears === '' ? undefined : Number(values.workExperienceYears),
    profilePhotoUrl: values.profilePhotoUrl.trim() || undefined,
  }
}

function useLookupOptions<T>(
  queryKey: string,
  path: string,
  label: (item: T) => string,
  toValue: (item: T) => string
) {
  const query = useQuery({
    queryKey: [queryKey, 'options'],
    queryFn: async () => {
      const response = await api.get<PageResponse<T>>(path, {
        params: { page: 0, size: 100 },
      })
      return response.data
    },
  })
  return (
    query.data?.content.map((item) => ({ value: toValue(item), label: label(item) })) ?? []
  )
}

export function EmployeeFormPage() {
  const { employeeId } = useParams<{ employeeId: string }>()
  const isEdit = Boolean(employeeId)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [submitError, setSubmitError] = useState<string | null>(null)

  const employeeQuery = useQuery({
    queryKey: ['employee', employeeId],
    queryFn: () => fetchEmployee(employeeId as string),
    enabled: isEdit,
  })

  const departments =
    useLookupOptions<Department>(
      'org-departments',
      '/org/departments',
      (department) => `${department.departmentCode} · ${department.departmentName}`,
      (department) => department.departmentId
    )

  const designations =
    useLookupOptions<Designation>(
      'org-designations',
      '/org/designations',
      (designation) => designation.designationName,
      (designation) => designation.designationId
    )

  const employmentTypes =
    useLookupOptions<EmploymentType>(
      'org-employment-types',
      '/org/employment-types',
      (employmentType) => employmentType.employmentTypeName,
      (employmentType) => employmentType.employmentTypeId
    )

  const workLocations =
    useLookupOptions<WorkLocation>(
      'org-work-locations',
      '/org/work-locations',
      (location) => `${location.workLocationName}${location.branchName ? ` · ${location.branchName}` : ''}`,
      (location) => location.workLocationId
    )

  const managers =
    useLookupOptions<EmployeeSummary>(
      'employees',
      '/employees',
      (employee) => `${employee.firstName} ${employee.lastName} (${employee.employeeCode})`,
      (employee) => employee.employeeId
    ).filter((option) => option.value !== employeeId)

  const {
    register,
    handleSubmit,
    reset,
    control,
    setValue,
    formState: { errors },
  } = useForm<EmployeeFormValues>({
    resolver: zodResolver(employeeSchema),
    defaultValues: emptyEmployee,
  })

  const departmentId = useWatch({ control, name: 'departmentId' })
  const designationId = useWatch({ control, name: 'designationId' })
  const reportingManagerId = useWatch({ control, name: 'reportingManagerId' })
  const employmentTypeId = useWatch({ control, name: 'employmentTypeId' })
  const workLocationId = useWatch({ control, name: 'workLocationId' })

  useEffect(() => {
    if (employeeQuery.data) {
      reset(toFormValues(employeeQuery.data))
    }
  }, [employeeQuery.data, reset])

  const saveMutation = useMutation({
    mutationFn: async (values: EmployeeFormValues) => {
      if (isEdit && employeeId) {
        return updateEmployee(employeeId, employeePayload(values))
      }
      return createEmployee(employeePayload(values))
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['employees'] })
      await queryClient.invalidateQueries({ queryKey: ['employee', saved.employeeId] })
      navigate(`/dashboard/employees/${saved.employeeId}`)
    },
    onError: (error) => {
      setSubmitError(apiErrorMessage(error, 'Unable to save the employee.'))
    },
  })

  const onSubmit = handleSubmit((values) => {
    setSubmitError(null)
    saveMutation.mutate(values)
  })

  if (isEdit && employeeQuery.isLoading) {
    return (
      <div className="max-w-4xl mx-auto bg-white rounded-xl border border-border-default shadow-sm p-6 text-text-secondary">
        Loading employee...
      </div>
    )
  }

  if (isEdit && employeeQuery.isError) {
    return (
      <div className="max-w-4xl mx-auto bg-white rounded-xl border border-border-default shadow-sm p-6">
        <p className="text-red-700 text-sm">Unable to load this employee.</p>
        <Link
          to="/dashboard/employees"
          className="mt-3 inline-block px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
        >
          Back to employees
        </Link>
      </div>
    )
  }

  return (
    <RequirePermission permission="EMPLOYEE_WRITE">
      <div className="max-w-4xl mx-auto space-y-4">
        <div>
          <Link to="/dashboard/employees" className="text-sm text-brand-blue hover:underline">
            ← Back to employees
          </Link>
          <h1 className="text-2xl font-semibold text-text-primary mt-2">
            {isEdit ? 'Edit employee' : 'New employee'}
          </h1>
          <p className="text-text-secondary mt-1">
            Personal details are restricted to authorized employee readers.
          </p>
        </div>

        {submitError && (
          <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-red-800 text-sm">{submitError}</p>
          </div>
        )}

        <form
          onSubmit={onSubmit}
          aria-label={isEdit ? 'Edit employee' : 'New employee'}
          className="bg-white rounded-xl border border-border-default shadow-sm p-6 space-y-6"
        >
          <section className="space-y-4">
            <h2 className="text-lg font-semibold text-text-primary">Personal</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <TextField
                label="First name *"
                maxLength={100}
                error={errors.firstName?.message}
                {...register('firstName')}
              />
              <TextField
                label="Middle name"
                maxLength={100}
                error={errors.middleName?.message}
                {...register('middleName')}
              />
              <TextField
                label="Last name *"
                maxLength={100}
                error={errors.lastName?.message}
                {...register('lastName')}
              />
              <TextField
                label="Date of birth"
                type="date"
                error={errors.dateOfBirth?.message}
                {...register('dateOfBirth')}
              />
              <label className="block text-sm font-medium text-text-secondary">
                Gender
                <select
                  className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary shadow-sm"
                  {...register('gender')}
                >
                  <option value="">Not specified</option>
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                  <option value="OTHER">Other</option>
                </select>
              </label>
              <TextField
                label="Personal email"
                type="email"
                maxLength={255}
                error={errors.personalEmail?.message}
                {...register('personalEmail')}
              />
              <TextField
                label="Official email *"
                type="email"
                maxLength={255}
                error={errors.officialEmail?.message}
                {...register('officialEmail')}
              />
              <TextField
                label="Contact number"
                maxLength={30}
                error={errors.contactNumber?.message}
                {...register('contactNumber')}
              />
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-lg font-semibold text-text-primary">Employment</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <TextField
                label="Employee code"
                maxLength={40}
                hint={
                  isEdit
                    ? 'Leave blank to keep the current code.'
                    : 'Leave blank to auto-generate using the organization prefix.'
                }
                error={errors.employeeCode?.message}
                {...register('employeeCode')}
              />
              <TextField
                label="Date of joining *"
                type="date"
                error={errors.dateOfJoining?.message}
                {...register('dateOfJoining')}
              />
              <SelectField
                label="Department"
                name="departmentId"
                value={departmentId}
                options={departments}
                placeholder="No department"
                onChange={(value) => setValue('departmentId', value)}
              />
              <SelectField
                label="Designation"
                name="designationId"
                value={designationId}
                options={designations}
                placeholder="No designation"
                onChange={(value) => setValue('designationId', value)}
              />
              <SelectField
                label="Reporting manager"
                name="reportingManagerId"
                value={reportingManagerId}
                options={managers}
                placeholder="No manager"
                onChange={(value) => setValue('reportingManagerId', value)}
              />
              <SelectField
                label="Employment type"
                name="employmentTypeId"
                value={employmentTypeId}
                options={employmentTypes}
                placeholder="No employment type"
                onChange={(value) => setValue('employmentTypeId', value)}
              />
              <SelectField
                label="Work location"
                name="workLocationId"
                value={workLocationId}
                options={workLocations}
                placeholder="No work location"
                onChange={(value) => setValue('workLocationId', value)}
              />
              <TextField
                label="Qualification"
                maxLength={200}
                error={errors.qualification?.message}
                {...register('qualification')}
              />
              <TextField
                label="Work experience (years)"
                maxLength={5}
                error={errors.workExperienceYears?.message}
                {...register('workExperienceYears')}
              />
              <TextField
                label="Profile photo URL"
                maxLength={500}
                error={errors.profilePhotoUrl?.message}
                {...register('profilePhotoUrl')}
              />
            </div>
          </section>

          <div className="flex justify-end gap-2 border-t border-border-default pt-4">
            <Link
              to={isEdit && employeeId ? `/dashboard/employees/${employeeId}` : '/dashboard/employees'}
              className="px-4 py-2 text-sm font-medium text-text-secondary bg-white border border-border-default rounded-lg hover:bg-surface-hover"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="px-4 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90 disabled:opacity-50"
            >
              {saveMutation.isPending ? 'Saving...' : isEdit ? 'Save employee' : 'Create employee'}
            </button>
          </div>
        </form>
      </div>
    </RequirePermission>
  )
}
