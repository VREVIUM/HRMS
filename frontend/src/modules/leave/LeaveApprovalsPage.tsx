import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { EmployeePicker } from '../../components/EmployeePicker'
import { RequirePermission } from '../../components/RequirePermission'
import { TextAreaField } from '../../components/FormFields'
import { Button } from '../../components/ui/Button'
import { DataTable, type Column, type DataTableSort } from '../../components/ui/DataTable'
import { PageHeader } from '../../components/ui/PageHeader'
import { useToast } from '../../components/ui/toastContext'
import { approveLeave, fetchLeaveRequest, fetchLeaveRequests, rejectLeave } from './api'
import { ApprovalTimeline } from './ApprovalTimeline'
import { formatDays, formatLeaveDate, formatLeaveDateTime } from './format'
import type { LeaveRequest } from './types'
import { Card } from '../../components/ui/Card'

export function LeaveApprovalsPage() {
  const queryClient = useQueryClient()
  const { push } = useToast()
  const [selected, setSelected] = useState<LeaveRequest | null>(null)
  const [employeeId, setEmployeeId] = useState('')
  const [remarks, setRemarks] = useState('')
  const [sort, setSort] = useState<{ field: string; direction: 'asc' | 'desc' }>({
    field: 'appliedAt',
    direction: 'desc',
  })

  const pendingQuery = useQuery({
    queryKey: ['leave-requests', 'approvals', 'PENDING', sort, employeeId],
    queryFn: () =>
      fetchLeaveRequests({
        page: 0,
        size: 50,
        status: 'PENDING',
        employeeId: employeeId || undefined,
        sort: sort.field,
        direction: sort.direction,
      }),
    retry: false,
  })

  const detailQuery = useQuery({
    queryKey: ['leave-request', 'detail', selected?.leaveRequestId],
    queryFn: () => fetchLeaveRequest(selected!.leaveRequestId),
    enabled: selected !== null,
    retry: false,
  })

  const onSuccess = (text: string) => {
    push({ tone: 'success', title: text })
    setSelected(null)
    setRemarks('')
    queryClient.invalidateQueries({ queryKey: ['leave-requests'] })
    // Keep the shared dashboard KPI and header notification counts fresh.
    queryClient.invalidateQueries({ queryKey: ['dashboard', 'admin'] })
  }

  const approveMutation = useMutation({
    mutationFn: ({ requestId, reviewRemarks }: { requestId: string; reviewRemarks: string }) =>
      approveLeave(requestId, {
        reviewRemarks: reviewRemarks.trim() || null,
      }),
    onSuccess: () => onSuccess('Leave request approved.'),
    onError: (error) => {
      push({
        tone: 'error',
        title: 'Unable to approve leave',
        description: apiErrorMessage(error, 'Unable to approve the leave request.'),
      })
    },
  })

  const rejectMutation = useMutation({
    mutationFn: ({ requestId, reviewRemarks }: { requestId: string; reviewRemarks: string }) =>
      rejectLeave(requestId, {
        reviewRemarks: reviewRemarks.trim() || null,
      }),
    onSuccess: () => onSuccess('Leave request rejected.'),
    onError: (error) => {
      push({
        tone: 'error',
        title: 'Unable to reject leave',
        description: apiErrorMessage(error, 'Unable to reject the leave request.'),
      })
    },
  })

  const busy = approveMutation.isPending || rejectMutation.isPending
  const sortProps: DataTableSort = {
    field: sort.field,
    direction: sort.direction,
    onChange: (field) =>
      setSort((current) =>
        current.field === field
          ? { field, direction: current.direction === 'asc' ? 'desc' : 'asc' }
          : { field, direction: 'asc' }
      ),
  }

  const columns: Column<LeaveRequest>[] = [
    {
      key: 'employee',
      header: 'Employee',
      render: (request) => (
        <span className="font-medium text-text-primary">
          {request.employeeName ?? request.employeeCode ?? 'Employee'}
        </span>
      ),
    },
    {
      key: 'leaveType',
      header: 'Leave type',
      render: (request) => request.leaveTypeName ?? request.leaveTypeCode ?? 'Leave',
    },
    {
      key: 'startDate',
      header: 'Dates',
      sortable: true,
      render: (request) =>
        `${formatLeaveDate(request.startDate)} – ${formatLeaveDate(request.endDate)}${
          request.halfDay ? ` (${request.halfDaySide?.toLowerCase()})` : ''
        }`,
    },
    {
      key: 'days',
      header: 'Days',
      sortable: true,
      render: (request) => formatDays(request.totalDays),
    },
    {
      key: 'reason',
      header: 'Reason',
      render: (request) => request.reason,
    },
    {
      key: 'stage',
      header: 'Approval stage',
      render: (request) =>
        request.currentStageName ? (
          <span className="text-sm text-text-secondary">
            Stage {request.currentStageOrder ?? 1} · {request.currentStageName}
            {request.currentApproverName ? ` (${request.currentApproverName})` : ''}
          </span>
        ) : (
          '—'
        ),
    },
    {
      key: 'appliedAt',
      header: 'Applied',
      sortable: true,
      render: (request) => formatLeaveDateTime(request.appliedAt),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (request) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setSelected(request)
            setRemarks('')
          }}
        >
          Review
        </Button>
      ),
    },
  ]

  return (
    <RequirePermission permission="LEAVE_REQUEST_APPROVE">
      <div className="space-y-4">
        <PageHeader
          title="Leave Approvals"
          description="Review pending leave requests for your team or the tenant. Approval deducts the ledger balance and marks attendance as on leave."
        />

        <Card className="p-4" padded={false}>
          <div className="max-w-sm">
            <EmployeePicker
              label="Filter by employee"
              value={employeeId}
              onChange={(next) => setEmployeeId(next)}
              placeholder="All employees"
            />
          </div>
        </Card>

        <DataTable
          data={pendingQuery.data?.content}
          columns={columns}
          rowKey={(request) => request.leaveRequestId}
          loading={pendingQuery.isLoading}
          error={pendingQuery.isError ? pendingQuery.error : undefined}
          onRetry={() => pendingQuery.refetch()}
          sort={sortProps}
          caption="Pending leave requests"
          empty={{
            title: 'No pending leave requests need review.',
            description: 'New requests will appear here when employees apply.',
          }}
        />

        {selected && (
          <Card className="p-4 space-y-4" padded={false}>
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
            {selected.currentStageName && (
              <p className="rounded-lg bg-surface-muted p-3 text-sm text-text-secondary">
                <span className="font-medium text-text-primary">
                  Stage {selected.currentStageOrder ?? 1} · {selected.currentStageName}
                </span>
                {selected.currentApproverName
                  ? ` · Awaiting ${selected.currentApproverName}`
                  : ''}
                {selected.canReview === true
                  ? '. You can act on this stage as an administrator or assigned approver.'
                  : '. You are not the assigned approver for this stage.'}
              </p>
            )}
            <div>
              <h3 className="mb-2 text-sm font-semibold text-text-primary">
                Approval history
              </h3>
              {detailQuery.isLoading ? (
                <p className="text-sm text-text-secondary">Loading history...</p>
              ) : (
                <ApprovalTimeline approvals={detailQuery.data?.approvals} />
              )}
            </div>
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
                disabled={busy || selected.canReview !== true}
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
                disabled={busy || selected.canReview !== true}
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
          </Card>
        )}
      </div>
    </RequirePermission>
  )
}
