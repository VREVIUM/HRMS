import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import { RequireAnyPermission } from '../../components/RequirePermission'
import { SelectField, TextAreaField, TextField } from '../../components/FormFields'
import { api } from '../../services/api'
import type { PageResponse } from '../../types/auth'
import type { EmployeeSummary } from '../../types/employee'
import { createAttendanceRecord, fetchAttendanceRecords } from './api'
import {
  ATTENDANCE_STATUSES,
  PRESENCE_STATUSES,
} from './types'
import {
  currentMonthValue,
  formatDate,
  formatMinutes,
  formatTime,
  monthRange,
  statusClass,
  statusLabel,
  todayIsoDate,
} from './format'

const entrySchema = z
  .object({
    employeeId: z.string().min(1, 'Employee is required'),
    attendanceDate: z.string().min(1, 'Attendance date is required'),
    status: z.enum([
      'PRESENT',
      'ABSENT',
      'HALF_DAY',
      'WEEKLY_OFF',
      'HOLIDAY',
      'ON_LEAVE',
      'WORK_FROM_HOME',
    ]),
    checkInAt: z.string(),
    checkOutAt: z.string(),
    remarks: z.string().max(2000, 'Remarks support up to 2000 characters'),
  })
  .superRefine((values, context) => {
    const presence = PRESENCE_STATUSES.includes(values.status)
    if (presence && !values.checkInAt) {
      context.addIssue({
        code: 'custom',
        message: 'A check-in time is required for this status',
        path: ['checkInAt'],
      })
    }
    if (!presence && (values.checkInAt || values.checkOutAt)) {
      context.addIssue({
        code: 'custom',
        message: 'This status cannot carry check-in or check-out times',
        path: ['checkInAt'],
      })
    }
    if (values.checkInAt && values.checkOutAt && values.checkOutAt <= values.checkInAt) {
      context.addIssue({
        code: 'custom',
        message: 'Check-out must be after check-in',
        path: ['checkOutAt'],
      })
    }
  })

type EntryFormValues = z.infer<typeof entrySchema>

const emptyEntry: EntryFormValues = {
  employeeId: '',
  attendanceDate: todayIsoDate(),
  status: 'PRESENT',
  checkInAt: '',
  checkOutAt: '',
  remarks: '',
}

export function AttendanceListPage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const canWrite = user?.permissions.includes('ATTENDANCE_WRITE') ?? false
  const canReadEmployees = user?.permissions.includes('EMPLOYEE_READ') ?? false

  const initialRange = monthRange(currentMonthValue())
  const [from, setFrom] = useState(initialRange.from)
  const [to, setTo] = useState(initialRange.to)
  const [employeeFilter, setEmployeeFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [page, setPage] = useState(0)
  const [showEntry, setShowEntry] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const employeesQuery = useQuery({
    queryKey: ['employees', 'attendance-options'],
    queryFn: async () => {
      const response = await api.get<PageResponse<EmployeeSummary>>('/employees', {
        params: { page: 0, size: 100, employmentStatus: 'ACTIVE' },
      })
      return response.data
    },
    enabled: canReadEmployees,
  })

  const recordsQuery = useQuery({
    queryKey: ['attendance-records', { from, to, employeeFilter, statusFilter, page }],
    queryFn: () =>
      fetchAttendanceRecords({
        page,
        size: 20,
        from: from || undefined,
        to: to || undefined,
        employeeId: employeeFilter || undefined,
        status: statusFilter || undefined,
      }),
    retry: false,
  })

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<EntryFormValues>({
    resolver: zodResolver(entrySchema),
    defaultValues: emptyEntry,
  })
  const selectedStatus = useWatch({ control, name: 'status' })
  const selectedEmployee = useWatch({ control, name: 'employeeId' })

  const mutation = useMutation({
    mutationFn: createAttendanceRecord,
    onSuccess: () => {
      setSubmitError(null)
      setSuccessMessage('Attendance record saved.')
      reset({ ...emptyEntry, attendanceDate: todayIsoDate() })
      queryClient.invalidateQueries({ queryKey: ['attendance-records'] })
    },
    onError: (error) => {
      setSuccessMessage(null)
      setSubmitError(apiErrorMessage(error, 'Unable to save the attendance record.'))
    },
  })

  const onSubmit = (values: EntryFormValues) => {
    setSubmitError(null)
    setSuccessMessage(null)
    mutation.mutate({
      employeeId: values.employeeId,
      attendanceDate: values.attendanceDate,
      status: values.status,
      checkInAt: values.checkInAt || null,
      checkOutAt: values.checkOutAt || null,
      remarks: values.remarks.trim() || null,
    })
  }

  const employeeOptions =
    employeesQuery.data?.content.map((employee) => ({
      value: employee.employeeId,
      label: `${employee.firstName} ${employee.lastName} · ${employee.employeeCode}`,
    })) ?? []

  const records = recordsQuery.data?.content ?? []
  const totalPages = recordsQuery.data?.totalPages ?? 0

  return (
    <RequireAnyPermission permissions={['ATTENDANCE_READ', 'ATTENDANCE_TEAM_READ']}>
      <div className="max-w-6xl mx-auto space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-text-primary">Attendance Records</h1>
            <p className="text-text-secondary mt-1">
              Review attendance and record manual entries or corrections.
            </p>
          </div>
          {canWrite && (
            <button
              type="button"
              onClick={() => setShowEntry((current) => !current)}
              className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              {showEntry ? 'Hide manual entry' : 'Manual entry'}
            </button>
          )}
        </div>

        {showEntry && canWrite && (
          <form
            onSubmit={handleSubmit(onSubmit)}
            className="bg-white rounded-xl border border-border-default shadow-sm p-4 space-y-4"
          >
            <h2 className="text-lg font-semibold text-text-primary">Manual attendance entry</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <SelectField
                label="Employee"
                name="employeeId"
                value={selectedEmployee}
                onChange={(value) => setValue('employeeId', value)}
                options={employeeOptions}
                placeholder="Select an employee"
                error={errors.employeeId?.message}
                disabled={!canReadEmployees}
              />
              <TextField
                label="Attendance date"
                type="date"
                max={todayIsoDate()}
                error={errors.attendanceDate?.message}
                {...register('attendanceDate')}
              />
              <SelectField
                label="Status"
                name="status"
                value={selectedStatus}
                onChange={(value) => setValue('status', value as EntryFormValues['status'])}
                options={ATTENDANCE_STATUSES.filter((status) => status !== 'NOT_MARKED').map(
                  (status) => ({ value: status, label: statusLabel(status) })
                )}
                error={errors.status?.message}
              />
              <TextField
                label="Check in"
                type="datetime-local"
                error={errors.checkInAt?.message}
                {...register('checkInAt')}
              />
              <TextField
                label="Check out"
                type="datetime-local"
                error={errors.checkOutAt?.message}
                {...register('checkOutAt')}
              />
              <div className="sm:col-span-2 lg:col-span-3">
                <Controller
                  control={control}
                  name="remarks"
                  render={({ field }) => (
                    <TextAreaField
                      label="Remarks"
                      name="remarks"
                      rows={2}
                      maxLength={2000}
                      value={field.value}
                      onChange={field.onChange}
                      error={errors.remarks?.message}
                    />
                  )}
                />
              </div>
            </div>
            {submitError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                {submitError}
              </div>
            )}
            {successMessage && (
              <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
                {successMessage}
              </div>
            )}
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90 disabled:opacity-60"
            >
              Save record
            </button>
          </form>
        )}

        <form
          className="bg-white rounded-xl border border-border-default shadow-sm p-4"
          onSubmit={(event) => {
            event.preventDefault()
            setPage(0)
            recordsQuery.refetch()
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="block text-sm font-medium text-text-secondary">
              From
              <input
                type="date"
                value={from}
                onChange={(event) => {
                  setFrom(event.target.value)
                  setPage(0)
                }}
                className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary shadow-sm"
              />
            </label>
            <label className="block text-sm font-medium text-text-secondary">
              To
              <input
                type="date"
                value={to}
                onChange={(event) => {
                  setTo(event.target.value)
                  setPage(0)
                }}
                className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary shadow-sm"
              />
            </label>
            <label className="block text-sm font-medium text-text-secondary">
              Employee
              <select
                value={employeeFilter}
                onChange={(event) => {
                  setEmployeeFilter(event.target.value)
                  setPage(0)
                }}
                disabled={!canReadEmployees}
                className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary shadow-sm"
              >
                <option value="">All employees</option>
                {employeeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium text-text-secondary">
              Status
              <select
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value)
                  setPage(0)
                }}
                className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary shadow-sm"
              >
                <option value="">All statuses</option>
                {ATTENDANCE_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {statusLabel(status)}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end">
              <button
                type="submit"
                className="w-full px-4 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
              >
                Apply filters
              </button>
            </div>
          </div>
        </form>

        {recordsQuery.isLoading && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 text-text-secondary">
            Loading attendance records...
          </div>
        )}

        {recordsQuery.isError && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
            <p className="text-red-700 text-sm">Unable to load attendance records.</p>
            <button
              type="button"
              onClick={() => recordsQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              Retry
            </button>
          </div>
        )}

        {recordsQuery.isSuccess && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm overflow-hidden">
            {records.length === 0 ? (
              <div className="p-6 text-center text-sm text-text-secondary">
                No attendance records match these filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-border-default">
                  <thead className="bg-surface-bg">
                    <tr>
                      {[
                        'Date',
                        'Employee',
                        'Status',
                        'Check in',
                        'Check out',
                        'Worked',
                        'Source',
                        '',
                      ].map((header) => (
                        <th
                          key={header || 'actions'}
                          scope="col"
                          className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-muted"
                        >
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {records.map((record) => (
                      <tr key={record.attendanceId}>
                        <td className="px-4 py-3 text-sm text-text-primary">
                          {formatDate(record.attendanceDate)}
                        </td>
                        <td className="px-4 py-3 text-sm text-text-primary">
                          {record.employeeName ?? '-'}
                          <span className="ml-2 font-mono text-xs text-text-muted">
                            {record.employeeCode}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${statusClass(
                              record.status
                            )}`}
                          >
                            {statusLabel(record.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-text-secondary">
                          {formatTime(record.checkInAt)}
                        </td>
                        <td className="px-4 py-3 text-sm text-text-secondary">
                          {formatTime(record.checkOutAt)}
                        </td>
                        <td className="px-4 py-3 text-sm text-text-secondary">
                          {formatMinutes(record.workedMinutes)}
                        </td>
                        <td className="px-4 py-3 text-xs text-text-secondary">
                          {record.checkInSource ?? '-'}
                        </td>
                        <td className="px-4 py-3 text-right text-sm">
                          <Link
                            to={`/dashboard/attendance/records/${record.attendanceId}`}
                            className="text-brand-blue hover:underline"
                          >
                            View
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-border-default">
                <p className="text-sm text-text-secondary">
                  Page {page + 1} of {totalPages}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page === 0}
                    onClick={() => setPage((current) => Math.max(current - 1, 0))}
                    className="px-3 py-1.5 text-sm font-medium text-text-secondary bg-white border border-border-default rounded-lg hover:bg-surface-hover disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page + 1 >= totalPages}
                    onClick={() => setPage((current) => current + 1)}
                    className="px-3 py-1.5 text-sm font-medium text-text-secondary bg-white border border-border-default rounded-lg hover:bg-surface-hover disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </RequireAnyPermission>
  )
}
