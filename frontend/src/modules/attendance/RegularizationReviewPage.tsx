import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import { RequirePermission } from '../../components/RequirePermission'
import { SelectField, TextAreaField } from '../../components/FormFields'
import { api } from '../../services/api'
import type { PageResponse } from '../../types/auth'
import type { EmployeeSummary } from '../../types/employee'
import {
  approveRegularization,
  fetchRegularizations,
  rejectRegularization,
} from './api'
import { REGULARIZATION_STATUS_CLASSES, formatDate, formatDateTime } from './format'
import type { RegularizationRequest, RegularizationStatus } from './types'

const reviewSchema = z.object({
  reviewRemarks: z.string().max(1000, 'Remarks support up to 1000 characters'),
})

type ReviewFormValues = z.infer<typeof reviewSchema>

export function RegularizationReviewPage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const canReadEmployees = user?.permissions.includes('EMPLOYEE_READ') ?? false

  const [status, setStatus] = useState<RegularizationStatus | ''>('PENDING')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [employeeId, setEmployeeId] = useState('')
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<RegularizationRequest | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const employeesQuery = useQuery({
    queryKey: ['employees', 'regularization-options'],
    queryFn: async () => {
      const response = await api.get<PageResponse<EmployeeSummary>>('/employees', {
        params: { page: 0, size: 100, employmentStatus: 'ACTIVE' },
      })
      return response.data
    },
    enabled: canReadEmployees,
  })

  const requestsQuery = useQuery({
    queryKey: ['regularizations', { status, from, to, employeeId, page }],
    queryFn: () =>
      fetchRegularizations({
        page,
        size: 20,
        status: status || undefined,
        from: from || undefined,
        to: to || undefined,
        employeeId: employeeId || undefined,
      }),
    retry: false,
  })

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ReviewFormValues>({
    resolver: zodResolver(reviewSchema),
    defaultValues: { reviewRemarks: '' },
  })

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['regularizations'] })
    setSelected(null)
    reset({ reviewRemarks: '' })
  }

  const approveMutation = useMutation({
    mutationFn: (values: ReviewFormValues) =>
      approveRegularization(selected?.regularizationRequestId as string, {
        reviewRemarks: values.reviewRemarks.trim() || null,
      }),
    onSuccess: () => {
      setActionError(null)
      setSuccessMessage('Regularization request approved.')
      refresh()
    },
    onError: (error) => {
      setSuccessMessage(null)
      setActionError(apiErrorMessage(error, 'Unable to approve the request.'))
    },
  })

  const rejectMutation = useMutation({
    mutationFn: (values: ReviewFormValues) =>
      rejectRegularization(selected?.regularizationRequestId as string, {
        reviewRemarks: values.reviewRemarks.trim() || null,
      }),
    onSuccess: () => {
      setActionError(null)
      setSuccessMessage('Regularization request rejected.')
      refresh()
    },
    onError: (error) => {
      setSuccessMessage(null)
      setActionError(apiErrorMessage(error, 'Unable to reject the request.'))
    },
  })

  const employeeOptions =
    employeesQuery.data?.content.map((employee) => ({
      value: employee.employeeId,
      label: `${employee.firstName} ${employee.lastName} · ${employee.employeeCode}`,
    })) ?? []

  const requests = requestsQuery.data?.content ?? []
  const totalPages = requestsQuery.data?.totalPages ?? 0
  const pending = approveMutation.isPending || rejectMutation.isPending

  return (
    <RequirePermission permission="ATTENDANCE_REGULARIZATION_REVIEW">
      <div className="max-w-6xl mx-auto space-y-4">
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">Regularization Requests</h1>
          <p className="text-text-secondary mt-1">
            Review missed or incorrect punches submitted by employees.
          </p>
        </div>

        {successMessage && (
          <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
            {successMessage}
          </div>
        )}

        <form
          className="bg-white rounded-xl border border-border-default shadow-sm p-4"
          onSubmit={(event) => {
            event.preventDefault()
            setPage(0)
            requestsQuery.refetch()
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <SelectField
              label="Status"
              name="statusFilter"
              value={status}
              onChange={(value) => {
                setStatus(value as RegularizationStatus | '')
                setPage(0)
              }}
              options={[
                { value: 'PENDING', label: 'Pending' },
                { value: 'APPROVED', label: 'Approved' },
                { value: 'REJECTED', label: 'Rejected' },
                { value: 'CANCELLED', label: 'Cancelled' },
              ]}
              placeholder="All statuses"
            />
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
                value={employeeId}
                onChange={(event) => {
                  setEmployeeId(event.target.value)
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

        {requestsQuery.isLoading && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 text-text-secondary">
            Loading regularization requests...
          </div>
        )}

        {requestsQuery.isError && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
            <p className="text-sm text-red-700">Unable to load regularization requests.</p>
            <button
              type="button"
              onClick={() => requestsQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              Retry
            </button>
          </div>
        )}

        {requestsQuery.isSuccess && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm overflow-hidden">
            {requests.length === 0 ? (
              <div className="p-6 text-center text-sm text-text-secondary">
                No regularization requests match these filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-border-default">
                  <thead className="bg-surface-bg">
                    <tr>
                      {[
                        'Date',
                        'Employee',
                        'Requested in',
                        'Requested out',
                        'Reason',
                        'Status',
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
                      <tr key={request.regularizationRequestId}>
                        <td className="px-4 py-3 text-sm text-text-primary">
                          {formatDate(request.attendanceDate)}
                        </td>
                        <td className="px-4 py-3 text-sm text-text-primary">
                          {request.employeeName ?? '-'}
                          <span className="ml-2 font-mono text-xs text-text-muted">
                            {request.employeeCode}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-text-secondary">
                          {formatDateTime(request.requestedCheckInAt)}
                        </td>
                        <td className="px-4 py-3 text-sm text-text-secondary">
                          {formatDateTime(request.requestedCheckOutAt)}
                        </td>
                        <td className="px-4 py-3 text-sm text-text-secondary">{request.reason}</td>
                        <td className="px-4 py-3 text-sm">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${
                              REGULARIZATION_STATUS_CLASSES[request.status]
                            }`}
                          >
                            {request.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right text-sm">
                          <button
                            type="button"
                            onClick={() => {
                              setSelected(request)
                              setActionError(null)
                              setSuccessMessage(null)
                              reset({ reviewRemarks: request.reviewRemarks ?? '' })
                            }}
                            className="text-brand-blue hover:underline"
                          >
                            Review
                          </button>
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

        {selected && (
          <form
            onSubmit={handleSubmit((values) =>
              selected.status === 'PENDING'
                ? approveMutation.mutate(values)
                : rejectMutation.mutate(values)
            )}
            className="bg-white rounded-xl border border-border-default shadow-sm p-4 space-y-4"
          >
            <div>
              <h2 className="text-lg font-semibold text-text-primary">
                Review request · {formatDate(selected.attendanceDate)}
              </h2>
              <p className="text-sm text-text-secondary mt-1">
                {selected.employeeName} ({selected.employeeCode}) requested{' '}
                {formatDateTime(selected.requestedCheckInAt)} to{' '}
                {formatDateTime(selected.requestedCheckOutAt)}.
              </p>
              <p className="text-sm text-text-secondary mt-2">{selected.reason}</p>
            </div>

            {selected.status !== 'PENDING' ? (
              <div className="rounded-lg border border-border-default bg-surface-bg px-4 py-3 text-sm text-text-secondary">
                This request is already {selected.status.toLowerCase()}.
                {selected.reviewRemarks ? ` Remarks: ${selected.reviewRemarks}` : ''}
              </div>
            ) : (
              <>
                <Controller
                  control={control}
                  name="reviewRemarks"
                  render={({ field }) => (
                    <TextAreaField
                      label="Review remarks"
                      name="reviewRemarks"
                      rows={3}
                      maxLength={1000}
                      value={field.value}
                      onChange={field.onChange}
                      error={errors.reviewRemarks?.message}
                    />
                  )}
                />
                {actionError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                    {actionError}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={pending}
                    className="px-4 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90 disabled:opacity-60"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={handleSubmit((values) => rejectMutation.mutate(values))}
                    className="px-4 py-2 text-sm font-medium text-red-700 bg-white border border-red-300 rounded-lg hover:bg-red-50 disabled:opacity-60"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(null)
                      setActionError(null)
                    }}
                    className="px-4 py-2 text-sm font-medium text-text-secondary bg-white border border-border-default rounded-lg hover:bg-surface-hover"
                  >
                    Close
                  </button>
                </div>
              </>
            )}
          </form>
        )}
      </div>
    </RequirePermission>
  )
}
