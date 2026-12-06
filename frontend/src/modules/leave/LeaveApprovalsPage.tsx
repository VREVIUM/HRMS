import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { RequirePermission } from '../../components/RequirePermission'
import { TextAreaField } from '../../components/FormFields'
import { approveLeave, fetchLeaveRequests, rejectLeave } from './api'
import { formatDays, formatLeaveDate, formatLeaveDateTime } from './format'
import type { LeaveRequest } from './types'

export function LeaveApprovalsPage() {
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<LeaveRequest | null>(null)
  const [remarks, setRemarks] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const pendingQuery = useQuery({
    queryKey: ['leave-requests', 'approvals', 'PENDING'],
    queryFn: () =>
      fetchLeaveRequests({
        page: 0,
        size: 50,
        status: 'PENDING',
      }),
    retry: false,
  })

  const onSuccess = (text: string) => {
    setMessage(text)
    setActionError(null)
    setSelected(null)
    setRemarks('')
    queryClient.invalidateQueries({ queryKey: ['leave-requests'] })
  }

  const approveMutation = useMutation({
    mutationFn: ({ requestId, reviewRemarks }: { requestId: string; reviewRemarks: string }) =>
      approveLeave(requestId, {
        reviewRemarks: reviewRemarks.trim() || null,
      }),
    onSuccess: () => onSuccess('Leave request approved.'),
    onError: (error) => {
      setMessage(null)
      setActionError(apiErrorMessage(error, 'Unable to approve the leave request.'))
    },
  })

  const rejectMutation = useMutation({
    mutationFn: ({ requestId, reviewRemarks }: { requestId: string; reviewRemarks: string }) =>
      rejectLeave(requestId, {
        reviewRemarks: reviewRemarks.trim() || null,
      }),
    onSuccess: () => onSuccess('Leave request rejected.'),
    onError: (error) => {
      setMessage(null)
      setActionError(apiErrorMessage(error, 'Unable to reject the leave request.'))
    },
  })

  const requests = pendingQuery.data?.content ?? []
  const busy = approveMutation.isPending || rejectMutation.isPending

  return (
    <RequirePermission permission="LEAVE_REQUEST_APPROVE">
      <div className="max-w-6xl mx-auto space-y-4">
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">Leave Approvals</h1>
          <p className="text-text-secondary mt-1">
            Review pending leave requests for your team or the tenant. Approval deducts the
            ledger balance and marks attendance as on leave.
          </p>
        </div>

        {message && (
          <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
            {message}
          </div>
        )}
        {actionError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {actionError}
          </div>
        )}

        {pendingQuery.isLoading && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 text-sm text-text-secondary">
            Loading pending leave requests...
          </div>
        )}

        {pendingQuery.isError && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
            <p className="text-sm text-red-700">Unable to load pending leave requests.</p>
            <button
              type="button"
              onClick={() => pendingQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              Retry
            </button>
          </div>
        )}

        {pendingQuery.isSuccess && requests.length === 0 && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 text-sm text-text-secondary">
            No pending leave requests need review.
          </div>
        )}

        {pendingQuery.isSuccess && requests.length > 0 && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-border-default">
                <thead className="bg-surface-bg">
                  <tr>
                    {[
                      'Employee',
                      'Leave type',
                      'Dates',
                      'Days',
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
                        {request.employeeName ?? request.employeeCode ?? 'Employee'}
                      </td>
                      <td className="px-4 py-3 text-sm text-text-secondary">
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
                      <td className="px-4 py-3 text-sm text-text-secondary">{request.reason}</td>
                      <td className="px-4 py-3 text-sm text-text-secondary">
                        {formatLeaveDateTime(request.appliedAt)}
                      </td>
                      <td className="px-4 py-3 text-right text-sm">
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(request)
                            setRemarks('')
                            setMessage(null)
                            setActionError(null)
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
          </div>
        )}

        {selected && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-4 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-text-primary">
                  Review · {selected.employeeName ?? selected.employeeCode ?? 'Employee'}
                </h2>
                <p className="text-sm text-text-secondary">
                  {selected.leaveTypeName ?? selected.leaveTypeCode} ·{' '}
                  {formatLeaveDate(selected.startDate)} –{' '}
                  {formatLeaveDate(selected.endDate)} · {formatDays(selected.totalDays)}{' '}
                  day(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="text-sm text-text-secondary hover:underline"
              >
                Close
              </button>
            </div>
            <p className="text-sm text-text-secondary">
              <span className="font-medium">Reason:</span> {selected.reason}
            </p>
            <TextAreaField
              label="Review remarks"
              name="reviewRemarks"
              rows={3}
              value={remarks}
              onChange={setRemarks}
            />
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  approveMutation.mutate({
                    requestId: selected.leaveRequestId,
                    reviewRemarks: remarks,
                  })
                }}
                className="px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-60"
              >
                Approve
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  rejectMutation.mutate({
                    requestId: selected.leaveRequestId,
                    reviewRemarks: remarks,
                  })
                }}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60"
              >
                Reject
              </button>
            </div>
          </div>
        )}
      </div>
    </RequirePermission>
  )
}
