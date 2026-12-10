import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import { RequireAnyPermission } from '../../components/RequirePermission'
import { useConfirm } from '../../components/ui/useConfirm'
import { Tabs } from '../../components/ui/Tabs'
import { PageHeader } from '../../components/ui/PageHeader'
import { Button } from '../../components/ui/Button'
import { useToast } from '../../components/ui/toastContext'
import type { EmploymentStatus } from '../../types/employee'
import { deleteEmployee, fetchEmployee, updateEmployeeStatus } from './api'
import { EmployeeHistoryTimeline } from './EmployeeHistoryTimeline'
import { EmployeeProfileCard } from './EmployeeProfileCard'
import { EmployeeSubresources } from './EmployeeSubresources'
import { EmployeeShiftPanel } from '../shifts/EmployeeShiftPanel'
import { EmployeeUserAccountPanel } from './EmployeeUserAccountPanel'
import {
  EmployeeBankSection,
  EmployeeEducationSection,
  EmployeeFamilySection,
  EmployeeStatutorySection,
} from './EmployeeRecordPanels'
import {
  EmployeeExitSection,
  EmployeeLifecycleSection,
} from './EmployeeLifecyclePanel'
import { Card } from '../../components/ui/Card'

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
  const { push } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuth()
  const canWrite = user?.permissions.includes('EMPLOYEE_WRITE') ?? false
  const canChangeStatus = user?.permissions.includes('EMPLOYEE_STATUS_WRITE') ?? false
  const canReadShift =
    (user?.permissions.includes('SHIFT_ASSIGNMENT_READ') ?? false) ||
    (user?.permissions.includes('SHIFT_SELF_READ') ?? false)
  const hasAny = (permissions: string[]) =>
    permissions.some((permission) => user?.permissions.includes(permission) ?? false)
  const canReadRecords = hasAny([
    'EMPLOYEE_READ',
    'EMPLOYEE_READ_SELF',
    'EMPLOYEE_READ_TEAM',
    'EMPLOYEE_WRITE',
  ])

  const recordTabs = [
    'education',
    'family',
    'bank',
    'statutory',
    'lifecycle',
    'exit',
  ] as const
  type RecordTab = (typeof recordTabs)[number]
  const isRecordTab = (value: string | null): value is RecordTab =>
    recordTabs.includes(value as RecordTab)

  const { confirm, dialog } = useConfirm()
  const requestedTab = searchParams.get('tab')
  const activeTab: 'overview' | 'history' | 'shift' | RecordTab =
    requestedTab === 'history' ||
    (requestedTab === 'shift' && canReadShift) ||
    (isRecordTab(requestedTab) && canReadRecords && (requestedTab !== 'exit' || canWrite))
      ? requestedTab
      : 'overview'
  const setActiveTab = (tab: string) => {
    setSearchParams(tab === 'overview' ? {} : { tab }, { replace: true })
  }
  const [nextStatus, setNextStatus] = useState('')

  const employeeQuery = useQuery({
    queryKey: ['employee', employeeId],
    queryFn: () => fetchEmployee(employeeId),
    enabled: Boolean(employeeId),
  })

  const statusMutation = useMutation({
    mutationFn: (status: EmploymentStatus) => updateEmployeeStatus(employeeId, status),
    onSuccess: (updated) => {
      queryClient.setQueryData(['employee', employeeId], updated)
      push({
        tone: 'success',
        title: `Employment status updated to ${updated.employmentStatus}.`,
      })
      setNextStatus('')
    },
    onError: (error) => {
      push({
        tone: 'error',
        title: 'Unable to update status',
        description: apiErrorMessage(error, 'Unable to update the employment status.'),
      })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => deleteEmployee(employeeId),
    onSuccess: async () => {
      push({ tone: 'success', title: 'Employee deleted.' })
      await queryClient.invalidateQueries({ queryKey: ['employees'] })
      navigate('/dashboard/employees')
    },
    onError: (error) => {
      push({
        tone: 'error',
        title: 'Unable to delete employee',
        description: apiErrorMessage(error, 'Unable to delete the employee.'),
      })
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
          <Card className="p-6 text-text-secondary" padded={false}>
            Loading employee...
          </Card>
        )}

        {employeeQuery.isError && (
          <Card className="p-6" padded={false}>
            <p className="text-red-700 text-sm">Unable to load this employee.</p>
            <button
              type="button"
              onClick={() => employeeQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              Retry
            </button>
          </Card>
        )}

        {employeeQuery.data && (
          <>
            <PageHeader
              title={`${employeeQuery.data.firstName} ${employeeQuery.data.lastName}`}
              description={[
                employeeQuery.data.employeeCode,
                employeeQuery.data.designationName,
                employeeQuery.data.departmentName,
              ]
                .filter(Boolean)
                .join(' · ')}
              meta={
                employeeQuery.data.dateOfJoining
                  ? `Joined ${employeeQuery.data.dateOfJoining}`
                  : undefined
              }
              actions={
                canWrite ? (
                  <>
                    <Button
                      onClick={() =>
                        navigate(
                          `/dashboard/employees/${employeeQuery.data.employeeId}/edit`,
                        )
                      }
                    >
                      Edit employee
                    </Button>
                    <Button
                      variant="destructive"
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
                      loading={deleteMutation.isPending}
                    >
                      Delete employee
                    </Button>
                    {dialog}
                  </>
                ) : undefined
              }
            />

            {canChangeStatus && allowedTransitions(employeeQuery.data.employmentStatus).length > 0 && (
              <Card className="p-4 flex flex-col gap-2 sm:flex-row sm:items-end" padded={false}>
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
              </Card>
            )}

            <Tabs
              ariaLabel="Employee sections"
              value={activeTab}
              onChange={setActiveTab}
              tabs={[
                { id: 'overview', label: 'Overview' },
                { id: 'history', label: 'History' },
                ...(canReadShift ? [{ id: 'shift', label: 'Shift' }] : []),
                ...(canReadRecords
                  ? [
                      { id: 'education', label: 'Education' },
                      { id: 'family', label: 'Family' },
                      { id: 'bank', label: 'Bank' },
                      { id: 'statutory', label: 'Statutory' },
                      { id: 'lifecycle', label: 'Lifecycle' },
                    ]
                  : []),
                ...(canReadRecords && canWrite ? [{ id: 'exit', label: 'Exit' }] : []),
              ]}
            />

            {activeTab === 'overview' && (
              <div
                role="tabpanel"
                id="panel-overview"
                aria-labelledby="tab-overview"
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
                id="panel-history"
                aria-labelledby="tab-history"
              >
                <EmployeeHistoryTimeline employeeId={employeeQuery.data.employeeId} />
              </div>
            )}

            {activeTab === 'education' && canReadRecords && (
              <div role="tabpanel" id="panel-education" aria-labelledby="tab-education">
                <EmployeeEducationSection
                  employeeId={employeeQuery.data.employeeId}
                  canWrite={canWrite}
                />
              </div>
            )}

            {activeTab === 'family' && canReadRecords && (
              <div role="tabpanel" id="panel-family" aria-labelledby="tab-family">
                <EmployeeFamilySection
                  employeeId={employeeQuery.data.employeeId}
                  canWrite={canWrite}
                />
              </div>
            )}

            {activeTab === 'bank' && canReadRecords && (
              <div role="tabpanel" id="panel-bank" aria-labelledby="tab-bank">
                <EmployeeBankSection
                  employeeId={employeeQuery.data.employeeId}
                  canWrite={canWrite}
                />
              </div>
            )}

            {activeTab === 'statutory' && canReadRecords && (
              <div role="tabpanel" id="panel-statutory" aria-labelledby="tab-statutory">
                <EmployeeStatutorySection
                  employeeId={employeeQuery.data.employeeId}
                  canWrite={canWrite}
                />
              </div>
            )}

            {activeTab === 'lifecycle' && canReadRecords && (
              <div role="tabpanel" id="panel-lifecycle" aria-labelledby="tab-lifecycle">
                <EmployeeLifecycleSection
                  employeeId={employeeQuery.data.employeeId}
                  canWrite={canWrite}
                />
              </div>
            )}

            {activeTab === 'exit' && canWrite && (
              <div role="tabpanel" id="panel-exit" aria-labelledby="tab-exit">
                <EmployeeExitSection
                  employeeId={employeeQuery.data.employeeId}
                  canWrite={canWrite}
                />
              </div>
            )}

            {activeTab === 'shift' && canReadShift && (
              <div
                role="tabpanel"
                id="panel-shift"
                aria-labelledby="tab-shift"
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
