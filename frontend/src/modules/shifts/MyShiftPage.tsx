import { useQuery } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { RequirePermission } from '../../components/RequirePermission'
import { fetchMyShift } from './api'
import { formatDate, formatShiftWindow } from './format'

export function MyShiftPage() {
  const shiftQuery = useQuery({
    queryKey: ['my-shift'],
    queryFn: fetchMyShift,
    retry: false,
  })

  const notLinked =
    shiftQuery.isError &&
    isAxiosError(shiftQuery.error) &&
    shiftQuery.error.response?.status === 404

  return (
    <RequirePermission permission="SHIFT_SELF_READ">
      <div className="max-w-4xl mx-auto space-y-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">My Shift</h1>
          <p className="text-gray-600 mt-1">
            Your current schedule and shift assignment history.
          </p>
        </div>

        {shiftQuery.isLoading && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 text-gray-600">
            Loading your shift...
          </div>
        )}

        {notLinked && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <p className="text-gray-700 text-sm">
              Your account is not linked to an employee profile yet. Contact HR to
              complete the setup.
            </p>
          </div>
        )}

        {shiftQuery.isError && !notLinked && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <p className="text-red-700 text-sm">Unable to load your shift.</p>
            <button
              type="button"
              onClick={() => shiftQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
            >
              Retry
            </button>
          </div>
        )}

        {shiftQuery.data && (
          <>
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                Employee
              </p>
              <p className="mt-1 text-sm text-gray-900">
                {shiftQuery.data.employeeName}
                <span className="ml-2 font-mono text-xs text-gray-500">
                  {shiftQuery.data.employeeCode}
                </span>
              </p>
            </div>

            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 space-y-3">
              <h2 className="text-lg font-semibold text-gray-900">Current shift</h2>
              {!shiftQuery.data.current ? (
                <div className="rounded-md border border-dashed border-gray-300 p-4">
                  <p className="text-sm text-gray-600">
                    No shift is currently effective for you.
                  </p>
                </div>
              ) : (
                <div className="rounded-md border border-primary-200 bg-primary-50 p-4 space-y-2">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-base font-semibold text-gray-900">
                      {shiftQuery.data.current.shiftName ?? 'Shift'}
                      {shiftQuery.data.current.shiftCode && (
                        <span className="ml-2 font-mono text-xs text-gray-600">
                          {shiftQuery.data.current.shiftCode}
                        </span>
                      )}
                    </p>
                    <p className="text-sm text-gray-700">
                      {formatDate(shiftQuery.data.current.effectiveFrom)} -{' '}
                      {shiftQuery.data.current.effectiveTo
                        ? formatDate(shiftQuery.data.current.effectiveTo)
                        : 'Open'}
                    </p>
                  </div>
                  <p className="text-sm text-gray-800">
                    {formatShiftWindow(shiftQuery.data.current)}
                  </p>
                  {shiftQuery.data.current.isOvernight && (
                    <p className="text-xs text-gray-700">
                      This shift ends on the next calendar day
                      {shiftQuery.data.current.endsAtLocal
                        ? ` (${shiftQuery.data.current.endsAtLocal.slice(11, 16)})`
                        : ''}
                      .
                    </p>
                  )}
                  <p className="text-xs text-gray-600">
                    As of {formatDate(shiftQuery.data.current.asOfDate)}
                  </p>
                </div>
              )}
            </div>

            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 space-y-3">
              <h2 className="text-lg font-semibold text-gray-900">Assignment history</h2>
              {shiftQuery.data.history.length === 0 ? (
                <p className="text-sm text-gray-600">No shift assignments recorded.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        {['Shift', 'From', 'To', 'Reason'].map((header) => (
                          <th
                            key={header}
                            scope="col"
                            className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-gray-500"
                          >
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {shiftQuery.data.history.map((assignment) => (
                        <tr key={assignment.shiftAssignmentId}>
                          <td className="px-3 py-2 text-sm text-gray-900">
                            {assignment.shiftName ?? '-'}
                          </td>
                          <td className="px-3 py-2 text-sm text-gray-700">
                            {formatDate(assignment.effectiveFrom)}
                          </td>
                          <td className="px-3 py-2 text-sm text-gray-700">
                            {assignment.effectiveTo
                              ? formatDate(assignment.effectiveTo)
                              : 'Open'}
                          </td>
                          <td className="px-3 py-2 text-sm text-gray-700">
                            {assignment.changeReason || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </RequirePermission>
  )
}
