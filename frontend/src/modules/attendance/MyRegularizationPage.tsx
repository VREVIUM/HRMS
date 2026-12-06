import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { RequirePermission } from '../../components/RequirePermission'
import { TextAreaField, TextField } from '../../components/FormFields'
import {
  cancelRegularization,
  createRegularization,
  fetchMyRegularizations,
} from './api'
import {
  REGULARIZATION_STATUS_CLASSES,
  formatDate,
  formatDateTime,
  todayIsoDate,
} from './format'

const regularizationSchema = z
  .object({
    attendanceDate: z.string().min(1, 'Attendance date is required'),
    requestedCheckIn: z.string(),
    requestedCheckOut: z.string(),
    reason: z
      .string()
      .trim()
      .min(5, 'Reason must be at least 5 characters')
      .max(2000, 'Reason supports up to 2000 characters'),
  })
  .refine(
    (values) => Boolean(values.requestedCheckIn || values.requestedCheckOut),
    {
      message: 'Provide a requested check-in, check-out, or both',
      path: ['requestedCheckIn'],
    }
  )
  .refine(
    (values) =>
      !values.requestedCheckIn ||
      !values.requestedCheckOut ||
      new Date(values.requestedCheckOut) > new Date(values.requestedCheckIn),
    {
      message: 'Requested check-out must be after check-in',
      path: ['requestedCheckOut'],
    }
  )

type RegularizationFormValues = z.infer<typeof regularizationSchema>

const emptyForm: RegularizationFormValues = {
  attendanceDate: todayIsoDate(),
  requestedCheckIn: '',
  requestedCheckOut: '',
  reason: '',
}

export function MyRegularizationPage() {
  const queryClient = useQueryClient()
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [cancelError, setCancelError] = useState<string | null>(null)
  const [cancelMessage, setCancelMessage] = useState<string | null>(null)

  const requestsQuery = useQuery({
    queryKey: ['my-regularizations'],
    queryFn: fetchMyRegularizations,
    retry: false,
  })

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RegularizationFormValues>({
    resolver: zodResolver(regularizationSchema),
    defaultValues: emptyForm,
  })

  const mutation = useMutation({
    mutationFn: createRegularization,
    onSuccess: () => {
      setSubmitError(null)
      setSuccessMessage('Regularization request submitted for review.')
      reset(emptyForm)
      queryClient.invalidateQueries({ queryKey: ['my-regularizations'] })
    },
    onError: (error) => {
      setSuccessMessage(null)
      setSubmitError(apiErrorMessage(error, 'Unable to submit the request.'))
    },
  })

  const onSubmit = (values: RegularizationFormValues) => {
    setSubmitError(null)
    setSuccessMessage(null)
    mutation.mutate({
      attendanceDate: values.attendanceDate,
      requestedCheckIn: values.requestedCheckIn || null,
      requestedCheckOut: values.requestedCheckOut || null,
      reason: values.reason.trim(),
    })
  }

  const cancelMutation = useMutation({
    mutationFn: cancelRegularization,
    onSuccess: () => {
      setCancelError(null)
      setCancelMessage('Regularization request cancelled.')
      queryClient.invalidateQueries({ queryKey: ['my-regularizations'] })
    },
    onError: (error) => {
      setCancelMessage(null)
      setCancelError(apiErrorMessage(error, 'Unable to cancel the request.'))
    },
  })

  const onCancel = (requestId: string, attendanceDate: string) => {
    const confirmed = window.confirm(
      `Cancel the regularization request for ${formatDate(attendanceDate)}?`
    )
    if (!confirmed) {
      return
    }
    setCancelError(null)
    setCancelMessage(null)
    cancelMutation.mutate(requestId)
  }

  const requests = requestsQuery.data ?? []

  return (
    <RequirePermission permission="ATTENDANCE_REGULARIZATION_SELF_CREATE">
      <div className="max-w-5xl mx-auto space-y-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">My Regularizations</h1>
          <p className="text-gray-600 mt-1">
            Ask HR to correct a missed or wrong attendance punch.
          </p>
        </div>

        <form
          onSubmit={handleSubmit(onSubmit)}
          className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField
              label="Attendance date"
              type="date"
              max={todayIsoDate()}
              error={errors.attendanceDate?.message}
              {...register('attendanceDate')}
            />
            <TextField
              label="Requested check-in"
              type="datetime-local"
              error={errors.requestedCheckIn?.message}
              {...register('requestedCheckIn')}
            />
            <TextField
              label="Requested check-out"
              type="datetime-local"
              error={errors.requestedCheckOut?.message}
              {...register('requestedCheckOut')}
            />
          </div>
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
                placeholder="Explain what happened and what times should be recorded"
              />
            )}
          />
          {submitError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {submitError}
            </div>
          )}
          {successMessage && (
            <div className="rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
              {successMessage}
            </div>
          )}
          <div>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700 disabled:opacity-60"
            >
              Submit request
            </button>
          </div>
        </form>

        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-200">
            <h2 className="text-lg font-semibold text-gray-900">My requests</h2>
          </div>

          {cancelError && (
            <div className="m-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {cancelError}
            </div>
          )}
          {cancelMessage && (
            <div className="m-4 rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
              {cancelMessage}
            </div>
          )}

          {requestsQuery.isLoading && (
            <div className="p-6 text-sm text-gray-600">Loading your requests...</div>
          )}

          {requestsQuery.isError && (
            <div className="p-6">
              <p className="text-sm text-red-700">Unable to load your requests.</p>
              <button
                type="button"
                onClick={() => requestsQuery.refetch()}
                className="mt-3 px-3 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
              >
                Retry
              </button>
            </div>
          )}

          {requestsQuery.isSuccess &&
            (requests.length === 0 ? (
              <div className="p-6 text-center text-sm text-gray-600">
                You have not submitted any regularization requests.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      {[
                        'Date',
                        'Requested in',
                        'Requested out',
                        'Reason',
                        'Status',
                        'Review remarks',
                        'Actions',
                      ].map((header) => (
                        <th
                          key={header}
                          scope="col"
                          className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500"
                        >
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {requests.map((request) => (
                      <tr key={request.regularizationRequestId}>
                        <td className="px-4 py-3 text-sm text-gray-900">
                          {formatDate(request.attendanceDate)}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-700">
                          {formatDateTime(request.requestedCheckInAt)}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-700">
                          {formatDateTime(request.requestedCheckOutAt)}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-700">
                          {request.reason}
                        </td>
                        <td className="px-4 py-3 text-sm">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${
                              REGULARIZATION_STATUS_CLASSES[request.status]
                            }`}
                          >
                            {request.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {request.reviewRemarks || '-'}
                        </td>
                        <td className="px-4 py-3 text-sm">
                          {request.status === 'PENDING' ? (
                            <button
                              type="button"
                              onClick={() =>
                                onCancel(
                                  request.regularizationRequestId,
                                  request.attendanceDate
                                )
                              }
                              disabled={
                                cancelMutation.isPending &&
                                cancelMutation.variables ===
                                  request.regularizationRequestId
                              }
                              className="font-medium text-red-600 hover:text-red-700 disabled:opacity-60"
                            >
                              {cancelMutation.isPending &&
                              cancelMutation.variables ===
                                request.regularizationRequestId
                                ? 'Cancelling...'
                                : 'Cancel'}
                            </button>
                          ) : (
                            <span className="text-gray-400">-</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
        </div>
      </div>
    </RequirePermission>
  )
}
