import { useQuery } from '@tanstack/react-query'
import type {
  EmployeeHistoryChangeType,
  EmployeeHistoryEntry,
} from '../../types/employee'
import { fetchEmployeeHistory } from './api'

const changeLabels: Record<EmployeeHistoryChangeType, string> = {
  EMPLOYMENT_STATUS: 'Employment status',
  DEPARTMENT: 'Department',
  DESIGNATION: 'Designation',
  REPORTING_MANAGER: 'Reporting manager',
  WORK_LOCATION: 'Work location',
  EMPLOYMENT_TYPE: 'Employment type',
}

function text(value: unknown): string | null {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value
  }
  if (typeof value === 'number') {
    return String(value)
  }
  return null
}

function valueLabel(entry: EmployeeHistoryEntry, value: Record<string, unknown> | null) {
  switch (entry.changeType) {
    case 'EMPLOYMENT_STATUS': {
      const status = text(value?.employmentStatus)
      return status ? status.replaceAll('_', ' ') : null
    }
    case 'DEPARTMENT':
      return text(value?.departmentName) ?? text(value?.departmentId)
    case 'DESIGNATION':
      return text(value?.designationName) ?? text(value?.designationId)
    case 'REPORTING_MANAGER':
      return text(value?.reportingManagerName) ?? text(value?.reportingManagerId)
    case 'WORK_LOCATION':
      return text(value?.workLocationName) ?? text(value?.workLocationId)
    case 'EMPLOYMENT_TYPE':
      return text(value?.employmentTypeName) ?? text(value?.employmentTypeId)
    default:
      return null
  }
}

function formatEffectiveFrom(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function shortId(value: string) {
  return value.length > 8 ? value.slice(0, 8) : value
}

export function EmployeeHistoryTimeline({ employeeId }: { employeeId: string }) {
  const historyQuery = useQuery({
    queryKey: ['employee-history', employeeId],
    queryFn: () => fetchEmployeeHistory(employeeId),
    enabled: Boolean(employeeId),
  })

  return (
    <section
      aria-label="Employee history"
      className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 space-y-4"
    >
      <div>
        <h2 className="text-lg font-semibold text-gray-900">History</h2>
        <p className="text-sm text-gray-600">
          Read-only record of employment changes retained for this employee.
        </p>
      </div>

      {historyQuery.isLoading && (
        <p role="status" className="text-sm text-gray-600">
          Loading history...
        </p>
      )}

      {historyQuery.isError && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-md">
          <p className="text-red-800 text-sm">Unable to load the employee history.</p>
          <button
            type="button"
            onClick={() => historyQuery.refetch()}
            className="mt-3 px-3 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
          >
            Retry
          </button>
        </div>
      )}

      {historyQuery.data && historyQuery.data.length === 0 && (
        <p className="text-sm text-gray-600">No history recorded yet.</p>
      )}

      {historyQuery.data && historyQuery.data.length > 0 && (
        <ol className="relative space-y-5 border-l border-gray-200 pl-5">
          {historyQuery.data.map((entry) => {
            const oldLabel = valueLabel(entry, entry.oldValue)
            const newLabel = valueLabel(entry, entry.newValue)
            return (
              <li key={entry.employeeHistoryId} className="relative">
                <span
                  aria-hidden="true"
                  className="absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary-600"
                />
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-gray-900">
                    {changeLabels[entry.changeType]}
                  </h3>
                  <time
                    dateTime={entry.effectiveFrom}
                    className="text-xs text-gray-500"
                  >
                    {formatEffectiveFrom(entry.effectiveFrom)}
                  </time>
                </div>
                <p className="mt-1 text-sm text-gray-700">
                  <span className="text-gray-500">{oldLabel ?? 'Not set'}</span>
                  <span aria-hidden="true"> → </span>
                  <span className="font-medium text-gray-900">{newLabel ?? 'Not set'}</span>
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  Changed by <span title={entry.changedBy}>{shortId(entry.changedBy)}</span>
                </p>
                {entry.changeReason && (
                  <p className="mt-1 text-xs text-gray-600">{entry.changeReason}</p>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
