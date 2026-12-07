import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import { RequireAnyPermission } from '../../components/RequirePermission'
import { useConfirm } from '../../components/ui/useConfirm'
import type { EmploymentStatus } from '../../types/employee'
import { deleteEmployee, fetchEmployee, updateEmployeeStatus } from './api'
import { EmployeeHistoryTimeline } from './EmployeeHistoryTimeline'
import { EmployeeProfileCard } from './EmployeeProfileCard'
import { EmployeeSubresources } from './EmployeeSubresources'
import { EmployeeShiftPanel } from '../shifts/EmployeeShiftPanel'
import { EmployeeUserAccountPanel } from './EmployeeUserAccountPanel'

function allowedTransitions(current: EmploymentStatus): EmploymentStatus[] {
  switch (current) {
    case 'ACTIVE':
      return ['INACTIVE', 'ON_NOTICE']
    case 'INACTIVE':
      return ['ACTIVE']
    case 'ON_NOTICE':
      return ['ACTIVE', 'TERMINATED']
    default:
      return []
  }
}

export function EmployeeDetailPage() {
  const { employeeId = '' } = useParams<{ employeeId: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const canWrite = user?.permissions.includes('EMPLOYEE_WRITE') ?? false
  const canChangeStatus = user?.permissions.includes('EMPLOYEE_STATUS_WRITE') ?? false
  const canReadShift =
    (user?.permissions.includes('SHIFT_ASSIGNMENT_READ') ?? false) ||
    (user?.permissions.includes('SHIFT_SELF_READ') ?? false)

  const { confirm, dialog } = useConfirm()
  const [activeTab, setActiveTab] = useState<'overview' | 'history' | 'shift'>('overview')
  const [nextStatus, setNextStatus] = useState('')
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const employeeQuery = useQuery({
    queryKey: ['employee', employeeId],
    queryFn: () => fetchEmployee(employeeId),
    enabled: Boolean(employeeId),
  })

  const statusMutation = useMutation({
    mutationFn: (status: EmploymentStatus) => updateEmployeeStatus(employeeId, status),
    onSuccess: (updated) => {
      queryClient.setQueryData(['employee', employeeId], updated)
      setStatusMessage(`Employment status updated to ${updated.employmentStatus}.`)
      setNextStatus('')
      setActionError(null)
    },
    onError: (error) => {
      setStatusMessage(null)
      setActionError(apiErrorMessage(error, 'Unable to update the employment status.'))
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => deleteEmployee(employeeId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['employees'] })
      navigate('/dashboard/employees')
    },
    onError: (error) => {
      setActionError(apiErrorMessage(error, 'Unable to delete the employee.'))
    },
  })

  return (
    <RequireAnyPermission
      permissions={['EMPLOYEE_READ', 'EMPLOYEE_READ_SELF', 'EMPLOYEE_READ_TEAM']}
    >
      <div className="max-w-5xl mx-auto space-y-4">
        <div>
          <Link to="/dashboard/employees" className="text-sm text-brand-blue hover:underline">
            ← Back to employees
          </Link>
        </div>

        {employeeQuery.isLoading && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 text-text-secondary">
            Loading employee...
          </div>
        )}

        {employeeQuery.isError && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
            <p className="text-red-700 text-sm">Unable to load this employee.</p>
            <button
              type="button"
              onClick={() => employeeQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              Retry
            </button>
          </div>
        )}

        {employeeQuery.data && (
          <>
            {actionError && (
              <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg">
                <p className="text-red-800 text-sm">{actionError}</p>
              </div>
            )}
            {statusMessage && (
              <div role="status" className="p-3 bg-green-50 border border-green-200 rounded-lg">
                <p className="text-green-800 text-sm">{statusMessage}</p>
              </div>
            )}

            {canWrite && (
              <div className="flex flex-wrap justify-end gap-2">
                <Link
                  to={`/dashboard/employees/${employeeQuery.data.employeeId}/edit`}
                  className="px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
                >
                  Edit employee
                </Link>
                <button
                  type="button"
                  onClick={async () => {
                    const confirmed = await confirm({
                      title: 'Delete employee?',
                      description:
                        'The record will be soft-deleted and hidden from the directory. Historical data is retained.',
                      confirmLabel: 'Delete employee',
                      tone: 'destructive',
                    })
                    if (confirmed) {
                      deleteMutation.mutate()
                    }
                  }}
                  disabled={deleteMutation.isPending}
                  className="px-3 py-2 text-sm font-medium text-red-700 bg-red-50 rounded-lg hover:bg-red-100 disabled:opacity-50"
                >
                  Delete employee
                </button>
                {dialog}
              </div>
            )}

            {canChangeStatus && allowedTransitions(employeeQuery.data.employmentStatus).length > 0 && (
              <div className="bg-white rounded-xl border border-border-default shadow-sm p-4 flex flex-col gap-2 sm:flex-row sm:items-end">
                <label className="block text-sm font-medium text-text-secondary sm:w-64">
                  Change employment status
                  <select
                    value={nextStatus}
                    onChange={(event) => setNextStatus(event.target.value)}
                    className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary shadow-sm"
                  >
                    <option value="">Select a status</option>
                    {allowedTransitions(employeeQuery.data.employmentStatus).map((status) => (
                      <option key={status} value={status}>
                        {status.replaceAll('_', ' ')}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={!nextStatus || statusMutation.isPending}
                  onClick={() =>
                    statusMutation.mutate(nextStatus as EmploymentStatus)
                  }
                  className="px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90 disabled:opacity-50"
                >
                  Update status
                </button>
              </div>
            )}

            <div
              role="tablist"
              aria-label="Employee sections"
              className="flex gap-1 border-b border-border-default"
            >
              <button
                type="button"
                role="tab"
                id="employee-overview-tab"
                aria-selected={activeTab === 'overview'}
                aria-controls="employee-overview-panel"
                onClick={() => setActiveTab('overview')}
                className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${
                  activeTab === 'overview'
                    ? 'border-brand-blue text-brand-blue'
                    : 'border-transparent text-text-secondary hover:text-text-primary'
                }`}
              >
                Overview
              </button>
              <button
                type="button"
                role="tab"
                id="employee-history-tab"
                aria-selected={activeTab === 'history'}
                aria-controls="employee-history-panel"
                onClick={() => setActiveTab('history')}
                className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${
                  activeTab === 'history'
                    ? 'border-brand-blue text-brand-blue'
                    : 'border-transparent text-text-secondary hover:text-text-primary'
                }`}
              >
                History
              </button>
              {canReadShift && (
                <button
                  type="button"
                  role="tab"
                  id="employee-shift-tab"
                  aria-selected={activeTab === 'shift'}
                  aria-controls="employee-shift-panel"
                  onClick={() => setActiveTab('shift')}
                  className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${
                    activeTab === 'shift'
                      ? 'border-brand-blue text-brand-blue'
                      : 'border-transparent text-text-secondary hover:text-text-primary'
                  }`}
                >
                  Shift
                </button>
              )}
            </div>

            {activeTab === 'overview' && (
              <div
                role="tabpanel"
                id="employee-overview-panel"
                aria-labelledby="employee-overview-tab"
                className="space-y-4"
              >
                <EmployeeProfileCard employee={employeeQuery.data} />
                <EmployeeUserAccountPanel employee={employeeQuery.data} />
                <EmployeeSubresources
                  employeeId={employeeQuery.data.employeeId}
                  canWrite={canWrite}
                />
              </div>
            )}

            {activeTab === 'history' && (
              <div
                role="tabpanel"
                id="employee-history-panel"
                aria-labelledby="employee-history-tab"
              >
                <EmployeeHistoryTimeline employeeId={employeeQuery.data.employeeId} />
              </div>
            )}

            {activeTab === 'shift' && canReadShift && (
              <div
                role="tabpanel"
                id="employee-shift-panel"
                aria-labelledby="employee-shift-tab"
              >
                <EmployeeShiftPanel
                  employeeId={employeeQuery.data.employeeId}
                  employeeWorkLocationId={employeeQuery.data.workLocationId}
                  employeeWorkLocationName={employeeQuery.data.workLocationName}
                />
              </div>
            )}
          </>
        )}
      </div>
    </RequireAnyPermission>
  )
}
