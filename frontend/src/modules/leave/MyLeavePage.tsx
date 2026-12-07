import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import { RequireAnyPermission } from '../../components/RequirePermission'
import { useConfirm } from '../../components/ui/useConfirm'
import { SelectField, TextAreaField, TextField } from '../../components/FormFields'
import {
  applyLeave,
  cancelLeave,
  fetchLeaveRequests,
  fetchLeaveTypes,
  fetchMyLeaveBalances,
  previewLeave,
} from './api'
import {
  currentYear,
  formatDays,
  formatLeaveDate,
  LEAVE_STATUS_CLASSES,
  LEAVE_STATUS_LABELS,
} from './format'
import { HALF_DAY_SIDES, LEAVE_STATUSES, type LeaveRequestStatus } from './types'

const applySchema = z
  .object({
    leaveTypeId: z.string().min(1, 'Leave type is required'),
    startDate: z.string().min(1, 'Start date is required'),
    endDate: z.string().min(1, 'End date is required'),
    halfDay: z.boolean(),
    halfDaySide: z.string(),
    reason: z
      .string()
      .trim()
      .min(5, 'Reason must be at least 5 characters')
      .max(2000, 'Reason supports up to 2000 characters'),
  })
  .refine(
    (values) => !values.startDate || !values.endDate || values.startDate <= values.endDate,
    {
      message: 'End date must be on or after the start date',
      path: ['endDate'],
    }
  )

type ApplyFormValues = z.infer<typeof applySchema>

const emptyForm: ApplyFormValues = {
  leaveTypeId: '',
  startDate: '',
  endDate: '',
  halfDay: false,
  halfDaySide: 'MORNING',
  reason: '',
}

export function MyLeavePage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const { confirm, dialog } = useConfirm()
  const [year, setYear] = useState(currentYear)
  const [status, setStatus] = useState('')
  const [previewEnabled, setPreviewEnabled] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const canCreate = user?.permissions.includes('LEAVE_REQUEST_SELF_CREATE') ?? false

  const typesQuery = useQuery({
    queryKey: ['leave-types', 'active'],
    queryFn: () => fetchLeaveTypes(true),
    retry: false,
  })

  const balancesQuery = useQuery({
    queryKey: ['leave-balances', 'me', year],
    queryFn: () => fetchMyLeaveBalances(year),
    retry: false,
  })

  const requestsQuery = useQuery({
    queryKey: ['leave-requests', 'me', status],
    queryFn: () =>
      fetchLeaveRequests({
        page: 0,
        size: 20,
        status: status || undefined,
      }),
    retry: false,
  })

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ApplyFormValues>({
    resolver: zodResolver(applySchema),
    defaultValues: emptyForm,
  })

  const watched = useWatch({ control })
  const previewReady =
    previewEnabled &&
    Boolean(watched.leaveTypeId) &&
    Boolean(watched.startDate) &&
    Boolean(watched.endDate) &&
    Boolean(watched.startDate && watched.endDate && watched.startDate <= watched.endDate)

  const previewQuery = useQuery({
    queryKey: [
      'leave-preview',
      watched.leaveTypeId,
      watched.startDate,
      watched.endDate,
      watched.halfDay,
      watched.halfDaySide,
    ],
    queryFn: () =>
      previewLeave({
        leaveTypeId: watched.leaveTypeId ?? '',
        startDate: watched.startDate ?? '',
        endDate: watched.endDate ?? '',
        halfDay: Boolean(watched.halfDay),
        halfDaySide: watched.halfDay ? watched.halfDaySide : undefined,
      }),
    enabled: previewReady,
    retry: false,
  })

  const applyMutation = useMutation({
    mutationFn: (values: ApplyFormValues) =>
      applyLeave({
        leaveTypeId: values.leaveTypeId,
        startDate: values.startDate,
        endDate: values.endDate,
        halfDay: values.halfDay,
        halfDaySide: values.halfDay ? (values.halfDaySide as 'MORNING' | 'AFTERNOON') : null,
        reason: values.reason.trim(),
      }),
    onSuccess: () => {
      setFormError(null)
      setSuccessMessage('Leave request submitted for approval.')
      setPreviewEnabled(false)
      reset(emptyForm)
      queryClient.invalidateQueries({ queryKey: ['leave-requests'] })
      queryClient.invalidateQueries({ queryKey: ['leave-balances'] })
    },
    onError: (error) => {
      setSuccessMessage(null)
      setFormError(apiErrorMessage(error, 'Unable to submit the leave request.'))
    },
  })

  const cancelMutation = useMutation({
    mutationFn: (requestId: string) =>
      cancelLeave(requestId, { cancellationReason: 'Cancelled from self-service' }),
    onSuccess: () => {
      setFormError(null)
      setSuccessMessage('Leave request cancelled.')
      queryClient.invalidateQueries({ queryKey: ['leave-requests'] })
    },
    onError: (error) => {
      setSuccessMessage(null)
      setFormError(apiErrorMessage(error, 'Unable to cancel the leave request.'))
    },
  })

  const typeOptions =
    typesQuery.data?.map((type) => ({
      value: type.leaveTypeId,
      label: `${type.leaveTypeCode} · ${type.leaveTypeName}${type.paid ? '' : ' (unpaid)'}`,
    })) ?? []

  const balances = balancesQuery.data ?? []
  const requests = requestsQuery.data?.content ?? []

  return (
    <RequireAnyPermission
      permissions={['LEAVE_REQUEST_SELF_READ', 'LEAVE_REQUEST_SELF_CREATE']}
    >
      <div className="max-w-6xl mx-auto space-y-4">
        {dialog}
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">My Leave</h1>
          <p className="text-text-secondary mt-1">
            Apply for leave, track approvals, and review your balances and ledger-backed
            entitlement.
          </p>
        </div>

        <div className="bg-white rounded-xl border border-border-default shadow-sm p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-text-primary">Balances</h2>
              <p className="text-sm text-text-secondary">
                Available days are derived from transactional ledger entries.
              </p>
            </div>
            <label className="block text-sm font-medium text-text-secondary">
              Balance year
              <input
                type="number"
                value={year}
                min={2000}
                max={2100}
                onChange={(event) => setYear(Number(event.target.value))}
                className="mt-1 block w-32 rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary shadow-sm"
              />
            </label>
          </div>

          {balancesQuery.isLoading && (
            <p className="mt-4 text-sm text-text-secondary">Loading leave balances...</p>
          )}
          {balancesQuery.isError && (
            <div className="mt-4">
              <p className="text-sm text-red-700">Unable to load leave balances.</p>
              <button
                type="button"
                onClick={() => balancesQuery.refetch()}
                className="mt-2 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
              >
                Retry
              </button>
            </div>
          )}
          {balancesQuery.isSuccess && balances.length === 0 && (
            <p className="mt-4 text-sm text-text-secondary">
              No leave balances are configured for {year}.
            </p>
          )}
          {balancesQuery.isSuccess && balances.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full divide-y divide-border-default">
                <thead className="bg-surface-bg">
                  <tr>
                    {['Leave type', 'Opening', 'Used', 'Adjusted', 'Available'].map(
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
                  {balances.map((balance) => (
                    <tr key={balance.leaveBalanceId}>
                      <td className="px-4 py-3 text-sm font-medium text-text-primary">
                        {balance.leaveTypeName ?? balance.leaveTypeCode ?? 'Leave'}
                      </td>
                      <td className="px-4 py-3 text-sm text-text-secondary">
                        {formatDays(balance.openingDays)}
                      </td>
                      <td className="px-4 py-3 text-sm text-text-secondary">
                        {formatDays(balance.usedDays)}
                      </td>
                      <td className="px-4 py-3 text-sm text-text-secondary">
                        {formatDays(balance.adjustedDays)}
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-text-primary">
                        {formatDays(balance.balanceDays)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {canCreate && (
          <form
            onSubmit={handleSubmit((values) => {
              setFormError(null)
              setSuccessMessage(null)
              applyMutation.mutate(values)
            })}
            className="bg-white rounded-xl border border-border-default shadow-sm p-4 space-y-4"
            noValidate
          >
            <h2 className="text-lg font-semibold text-text-primary">Apply for leave</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                control={control}
                name="leaveTypeId"
                render={({ field }) => (
                  <SelectField
                    label="Leave type"
                    name="leaveTypeId"
                    value={field.value}
                    onChange={(value) => {
                      setPreviewEnabled(false)
                      field.onChange(value)
                    }}
                    options={typeOptions}
                    placeholder="Select a leave type"
                    error={errors.leaveTypeId?.message}
                    disabled={typesQuery.isLoading}
                  />
                )}
              />
              <TextField
                label="Start date"
                type="date"
                error={errors.startDate?.message}
                {...register('startDate', {
                  onChange: () => setPreviewEnabled(false),
                })}
              />
              <TextField
                label="End date"
                type="date"
                error={errors.endDate?.message}
                {...register('endDate', {
                  onChange: () => setPreviewEnabled(false),
                })}
              />
              <label className="flex items-center gap-2 text-sm font-medium text-text-secondary">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-border-default text-brand-blue"
                  {...register('halfDay', {
                    onChange: () => setPreviewEnabled(false),
                  })}
                />
                Half day
              </label>
              {watched.halfDay && (
                <Controller
                  control={control}
                  name="halfDaySide"
                  render={({ field }) => (
                    <SelectField
                      label="Half-day side"
                      name="halfDaySide"
                      value={field.value}
                      onChange={(value) => {
                        setPreviewEnabled(false)
                        field.onChange(value)
                      }}
                      options={HALF_DAY_SIDES}
                      error={errors.halfDaySide?.message}
                    />
                  )}
                />
              )}
              <div className="sm:col-span-2">
                <Controller
                  control={control}
                  name="reason"
                  render={({ field }) => (
                    <TextAreaField
                      label="Reason"
                      name="reason"
                      rows={3}
                      maxLength={2000}
                      value={field.value}
                      onChange={field.onChange}
                      error={errors.reason?.message}
                    />
                  )}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setPreviewEnabled(true)}
                className="px-4 py-2 text-sm font-medium text-brand-blue bg-brand-blue/5 rounded-lg hover:bg-brand-blue/10"
              >
                Calculate working days
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90 disabled:opacity-60"
              >
                Submit leave request
              </button>
              {previewQuery.isFetching && (
                <span className="text-sm text-text-secondary">Calculating...</span>
              )}
              {previewQuery.isSuccess && (
                <span className="text-sm text-text-secondary">
                  {formatDays(previewQuery.data.totalDays)} working day(s):{' '}
                  {previewQuery.data.workingDates.map(formatLeaveDate).join(', ')}
                </span>
              )}
              {previewQuery.isError && (
                <span className="text-sm text-red-700">
                  Unable to calculate working days for the selected dates.
                </span>
              )}
            </div>

            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                {formError}
              </div>
            )}
            {successMessage && (
              <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
                {successMessage}
              </div>
            )}
          </form>
        )}

        <div className="bg-white rounded-xl border border-border-default shadow-sm p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-text-primary">My requests</h2>
              <p className="text-sm text-text-secondary">
                Pending requests can be cancelled before approval.
              </p>
            </div>
            <label className="block text-sm font-medium text-text-secondary">
              Status
              <select
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                className="mt-1 block w-40 rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary shadow-sm"
              >
                <option value="">All statuses</option>
                {LEAVE_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {LEAVE_STATUS_LABELS[value]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {requestsQuery.isLoading && (
            <p className="mt-4 text-sm text-text-secondary">Loading leave requests...</p>
          )}
          {requestsQuery.isError && (
            <div className="mt-4">
              <p className="text-sm text-red-700">Unable to load leave requests.</p>
              <button
                type="button"
                onClick={() => requestsQuery.refetch()}
                className="mt-2 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
              >
                Retry
              </button>
            </div>
          )}
          {requestsQuery.isSuccess && requests.length === 0 && (
            <p className="mt-4 text-sm text-text-secondary">You have no leave requests yet.</p>
          )}
          {requestsQuery.isSuccess && requests.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full divide-y divide-border-default">
                <thead className="bg-surface-bg">
                  <tr>
                    {[
                      'Type',
                      'Dates',
                      'Days',
                      'Status',
                      'Reason',
                      'Applied',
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
                  {requests.map((request) => (
                    <tr key={request.leaveRequestId}>
                      <td className="px-4 py-3 text-sm font-medium text-text-primary">
                        {request.leaveTypeName ?? request.leaveTypeCode ?? 'Leave'}
                      </td>
                      <td className="px-4 py-3 text-sm text-text-secondary">
                        {formatLeaveDate(request.startDate)} –{' '}
                        {formatLeaveDate(request.endDate)}
                        {request.halfDay ? ` (${request.halfDaySide?.toLowerCase()})` : ''}
                      </td>
                      <td className="px-4 py-3 text-sm text-text-secondary">
                        {formatDays(request.totalDays)}
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <span
                          className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${
                            LEAVE_STATUS_CLASSES[request.status as LeaveRequestStatus] ??
                            'bg-surface-muted text-text-secondary'
                          }`}
                        >
                          {LEAVE_STATUS_LABELS[request.status as LeaveRequestStatus] ??
                            request.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm text-text-secondary">{request.reason}</td>
                      <td className="px-4 py-3 text-sm text-text-secondary">
                        {formatLeaveDate(request.appliedAt)}
                      </td>
                      <td className="px-4 py-3 text-right text-sm">
                        {request.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const confirmed = await confirm({
                                title: 'Cancel leave request?',
                                description: 'The request is withdrawn and the reserved days are released.',
                                confirmLabel: 'Cancel request',
                                tone: 'destructive',
                              })
                              if (confirmed) {
                                cancelMutation.mutate(request.leaveRequestId)
                              }
                            }}
                            className="text-red-700 hover:underline"
                          >
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </RequireAnyPermission>
  )
}
