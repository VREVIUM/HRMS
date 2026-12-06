import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import { RequireAnyPermission } from '../../components/RequirePermission'
import { SelectField, TextAreaField, TextField } from '../../components/FormFields'
import { correctAttendanceRecord, fetchAttendanceHistory, fetchAttendanceRecord } from './api'
import { ATTENDANCE_STATUSES, PRESENCE_STATUSES } from './types'
import {
  formatDate,
  formatDateTime,
  formatMinutes,
  formatTime,
  statusClass,
  statusLabel,
  toDateTimeInput,
} from './format'

const correctionSchema = z
  .object({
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
    changeReason: z
      .string()
      .trim()
      .min(5, 'Change reason must be at least 5 characters')
      .max(1000, 'Change reason supports up to 1000 characters'),
    remarks: z.string().max(1000, 'Remarks support up to 1000 characters'),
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

type CorrectionFormValues = z.infer<typeof correctionSchema>

const emptyCorrection: CorrectionFormValues = {
  status: 'PRESENT',
  checkInAt: '',
  checkOutAt: '',
  changeReason: '',
  remarks: '',
}

export function AttendanceDetailPage() {
  const { attendanceId } = useParams<{ attendanceId: string }>()
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const canWrite = user?.permissions.includes('ATTENDANCE_WRITE') ?? false

  const recordQuery = useQuery({
    queryKey: ['attendance-record', attendanceId],
    queryFn: () => fetchAttendanceRecord(attendanceId as string),
    enabled: Boolean(attendanceId),
    retry: false,
  })

  const historyQuery = useQuery({
    queryKey: ['attendance-history', attendanceId],
    queryFn: () => fetchAttendanceHistory(attendanceId as string),
    enabled: Boolean(attendanceId),
    retry: false,
  })

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CorrectionFormValues>({
    resolver: zodResolver(correctionSchema),
    defaultValues: emptyCorrection,
  })

  const selectedStatus = useWatch({ control, name: 'status' })

  const record = recordQuery.data

  useEffect(() => {
    if (record) {
      reset({
        status: record.status === 'NOT_MARKED' ? 'PRESENT' : record.status,
        checkInAt: toDateTimeInput(record.checkInAt),
        checkOutAt: toDateTimeInput(record.checkOutAt),
        changeReason: '',
        remarks: record.remarks ?? '',
      })
    }
  }, [record, reset])

  const mutation = useMutation({
    mutationFn: (values: CorrectionFormValues) =>
      correctAttendanceRecord(attendanceId as string, {
        status: values.status,
        checkInAt: values.checkInAt || null,
        checkOutAt: values.checkOutAt || null,
        changeReason: values.changeReason.trim(),
        remarks: values.remarks.trim() || null,
      }),
    onSuccess: () => {
      setSubmitError(null)
      setSuccessMessage('Attendance corrected and history recorded.')
      queryClient.invalidateQueries({ queryKey: ['attendance-record', attendanceId] })
      queryClient.invalidateQueries({ queryKey: ['attendance-history', attendanceId] })
      queryClient.invalidateQueries({ queryKey: ['attendance-records'] })
    },
    onError: (error) => {
      setSuccessMessage(null)
      setSubmitError(apiErrorMessage(error, 'Unable to correct this attendance record.'))
    },
  })

  const onSubmit = (values: CorrectionFormValues) => {
    setSubmitError(null)
    setSuccessMessage(null)
    mutation.mutate(values)
  }

  return (
    <RequireAnyPermission
      permissions={['ATTENDANCE_SELF_READ', 'ATTENDANCE_READ', 'ATTENDANCE_TEAM_READ']}
    >
      <div className="max-w-5xl mx-auto space-y-4">
        <div>
          <Link
            to="/dashboard/attendance/records"
            className="text-sm text-brand-blue hover:underline"
          >
            Back to attendance records
          </Link>
        </div>

        {recordQuery.isLoading && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 text-text-secondary">
            Loading attendance record...
          </div>
        )}

        {recordQuery.isError && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
            <p className="text-sm text-red-700">Unable to load this attendance record.</p>
            <button
              type="button"
              onClick={() => recordQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              Retry
            </button>
          </div>
        )}

        {record && (
          <>
            <div className="bg-white rounded-xl border border-border-default shadow-sm p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h1 className="text-2xl font-semibold text-text-primary">
                    {record.employeeName ?? 'Attendance record'}
                  </h1>
                  <p className="text-sm text-text-muted">
                    <span className="font-mono text-xs">{record.employeeCode}</span> ·{' '}
                    {formatDate(record.attendanceDate)}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center px-3 py-1 text-sm font-medium rounded-full ${statusClass(
                    record.status
                  )}`}
                >
                  {statusLabel(record.status)}
                </span>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  label: 'Shift',
                  value: record.shiftName
                    ? `${record.shiftName} (${formatTime(record.shiftStartTime)} - ${formatTime(
                        record.shiftEndTime
                      )})`
                    : 'Not assigned',
                },
                {
                  label: 'Expected window',
                  value: `${formatDateTime(record.expectedStartAt)} - ${formatDateTime(
                    record.expectedEndAt
                  )}`,
                },
                { label: 'Check in', value: formatDateTime(record.checkInAt) },
                { label: 'Check out', value: formatDateTime(record.checkOutAt) },
                { label: 'Worked', value: formatMinutes(record.workedMinutes) },
                { label: 'Break', value: `${record.breakMinutes} minutes` },
                { label: 'Late', value: `${record.lateMinutes} minutes` },
                {
                  label: 'Early departure',
                  value: `${record.earlyDepartureMinutes} minutes`,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="bg-white rounded-xl border border-border-default shadow-sm p-4"
                >
                  <p className="text-xs uppercase tracking-wider text-text-muted">
                    {item.label}
                  </p>
                  <p className="mt-1 text-sm font-medium text-text-primary break-words">
                    {item.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-xl border border-border-default shadow-sm p-4">
              <h2 className="text-sm font-semibold text-text-primary">Remarks</h2>
              <p className="mt-1 text-sm text-text-secondary">{record.remarks || 'No remarks.'}</p>
            </div>

            {canWrite && (
              <form
                onSubmit={handleSubmit(onSubmit)}
                className="bg-white rounded-xl border border-border-default shadow-sm p-4 space-y-4"
              >
                <div>
                  <h2 className="text-lg font-semibold text-text-primary">HR correction</h2>
                  <p className="text-sm text-text-secondary mt-1">
                    Changes are appended to the attendance history with the reason below.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <SelectField
                    label="Status"
                    name="status"
                    value={selectedStatus}
                    onChange={(value) => {
                      const next = value as CorrectionFormValues['status']
                      setValue('status', next)
                      if (!PRESENCE_STATUSES.includes(next)) {
                        setValue('checkInAt', '')
                        setValue('checkOutAt', '')
                      }
                    }}
                    options={ATTENDANCE_STATUSES.filter(
                      (status) => status !== 'NOT_MARKED'
                    ).map((status) => ({ value: status, label: statusLabel(status) }))}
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
                    <TextField
                      label="Change reason"
                      error={errors.changeReason?.message}
                      maxLength={1000}
                      {...register('changeReason')}
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <Controller
                      control={control}
                      name="remarks"
                      render={({ field }) => (
                        <TextAreaField
                          label="Remarks"
                          name="remarks"
                          rows={2}
                          maxLength={1000}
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
                  Save correction
                </button>
              </form>
            )}

            <div className="bg-white rounded-xl border border-border-default shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-border-default">
                <h2 className="text-lg font-semibold text-text-primary">History</h2>
              </div>
              {historyQuery.isLoading && (
                <div className="p-6 text-sm text-text-secondary">Loading history...</div>
              )}
              {historyQuery.isError && (
                <div className="p-6">
                  <p className="text-sm text-red-700">Unable to load history.</p>
                  <button
                    type="button"
                    onClick={() => historyQuery.refetch()}
                    className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
                  >
                    Retry
                  </button>
                </div>
              )}
              {historyQuery.isSuccess &&
                (historyQuery.data.length === 0 ? (
                  <div className="p-6 text-center text-sm text-text-secondary">
                    No corrections recorded yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-border-default">
                      <thead className="bg-surface-bg">
                        <tr>
                          {['Changed at', 'Type', 'Old status', 'New status', 'Reason'].map(
                            (header) => (
                              <th
                                key={header}
                                scope="col"
                                className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-muted"
                              >
                                {header}
                              </th>
                            )
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {historyQuery.data.map((entry) => (
                          <tr key={entry.attendanceHistoryId}>
                            <td className="px-4 py-3 text-sm text-text-secondary">
                              {formatDateTime(entry.effectiveFrom)}
                            </td>
                            <td className="px-4 py-3 text-xs font-mono text-text-secondary">
                              {entry.changeType}
                            </td>
                            <td className="px-4 py-3 text-sm text-text-secondary">
                              {String(entry.oldValue?.attendanceStatus ?? '-')}
                            </td>
                            <td className="px-4 py-3 text-sm text-text-secondary">
                              {String(entry.newValue?.attendanceStatus ?? '-')}
                            </td>
                            <td className="px-4 py-3 text-sm text-text-secondary">
                              {entry.changeReason || '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
            </div>
          </>
        )}
      </div>
    </RequireAnyPermission>
  )
}
