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
          <h1 className="text-2xl font-semibold text-text-primary">My Shift</h1>
          <p className="text-text-secondary mt-1">
            Your current schedule and shift assignment history.
          </p>
        </div>

        {shiftQuery.isLoading && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 text-text-secondary">
            Loading your shift...
          </div>
        )}

        {notLinked && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
            <p className="text-text-secondary text-sm">
              Your account is not linked to an employee profile yet. Contact HR to
              complete the setup.
            </p>
          </div>
        )}

        {shiftQuery.isError && !notLinked && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
            <p className="text-red-700 text-sm">Unable to load your shift.</p>
            <button
              type="button"
              onClick={() => shiftQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              Retry
            </button>
          </div>
        )}

        {shiftQuery.data && (
          <>
            <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                Employee
              </p>
              <p className="mt-1 text-sm text-text-primary">
                {shiftQuery.data.employeeName}
                <span className="ml-2 font-mono text-xs text-text-muted">
                  {shiftQuery.data.employeeCode}
                </span>
              </p>
            </div>

            <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 space-y-3">
              <h2 className="text-lg font-semibold text-text-primary">Current shift</h2>
              {!shiftQuery.data.current ? (
                <div className="rounded-lg border border-dashed border-border-default p-4">
                  <p className="text-sm text-text-secondary">
                    No shift is currently effective for you.
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border border-brand-blue/30 bg-brand-blue/5 p-4 space-y-2">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-base font-semibold text-text-primary">
                      {shiftQuery.data.current.shiftName ?? 'Shift'}
                      {shiftQuery.data.current.shiftCode && (
                        <span className="ml-2 font-mono text-xs text-text-secondary">
                          {shiftQuery.data.current.shiftCode}
                        </span>
                      )}
                    </p>
                    <p className="text-sm text-text-secondary">
                      {formatDate(shiftQuery.data.current.effectiveFrom)} -{' '}
                      {shiftQuery.data.current.effectiveTo
                        ? formatDate(shiftQuery.data.current.effectiveTo)
                        : 'Open'}
                    </p>
                  </div>
                  <p className="text-sm text-text-primary">
                    {formatShiftWindow(shiftQuery.data.current)}
                  </p>
                  {shiftQuery.data.current.isOvernight && (
                    <p className="text-xs text-text-secondary">
                      This shift ends on the next calendar day
                      {shiftQuery.data.current.endsAtLocal
                        ? ` (${shiftQuery.data.current.endsAtLocal.slice(11, 16)})`
                        : ''}
                      .
                    </p>
                  )}
                  <p className="text-xs text-text-secondary">
                    As of {formatDate(shiftQuery.data.current.asOfDate)}
                  </p>
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 space-y-3">
              <h2 className="text-lg font-semibold text-text-primary">Assignment history</h2>
              {shiftQuery.data.history.length === 0 ? (
                <p className="text-sm text-text-secondary">No shift assignments recorded.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-border-default">
                    <thead className="bg-surface-bg">
                      <tr>
                        {['Shift', 'From', 'To', 'Reason'].map((header) => (
                          <th
                            key={header}
                            scope="col"
                            className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-text-muted"
                          >
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {shiftQuery.data.history.map((assignment) => (
                        <tr key={assignment.shiftAssignmentId}>
                          <td className="px-3 py-2 text-sm text-text-primary">
                            {assignment.shiftName ?? '-'}
                          </td>
                          <td className="px-3 py-2 text-sm text-text-secondary">
                            {formatDate(assignment.effectiveFrom)}
                          </td>
                          <td className="px-3 py-2 text-sm text-text-secondary">
                            {assignment.effectiveTo
                              ? formatDate(assignment.effectiveTo)
                              : 'Open'}
                          </td>
                          <td className="px-3 py-2 text-sm text-text-secondary">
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
