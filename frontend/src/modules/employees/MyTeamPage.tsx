import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { RequirePermission } from '../../components/RequirePermission'
import { StatusBadge } from '../../components/StatusBadge'
import { fetchMyTeam } from './api'

export function MyTeamPage() {
  const teamQuery = useQuery({
    queryKey: ['employees', 'me', 'team'],
    queryFn: fetchMyTeam,
    retry: false,
  })

  return (
    <RequirePermission permission="EMPLOYEE_READ_TEAM">
      <div className="max-w-5xl mx-auto space-y-4">
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">My Team</h1>
          <p className="text-text-secondary mt-1">Employees who report directly to you.</p>
        </div>

        {teamQuery.isLoading && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 text-text-secondary">
            Loading your team...
          </div>
        )}

        {teamQuery.isError && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
            <p className="text-red-700 text-sm">Unable to load your team.</p>
            <button
              type="button"
              onClick={() => teamQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              Retry
            </button>
          </div>
        )}

        {teamQuery.data && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm overflow-x-auto">
            <table className="min-w-full divide-y divide-border-default text-sm">
              <thead className="bg-surface-bg">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-muted">Employee</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-muted">Designation</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-muted">Status</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-text-muted">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {teamQuery.data.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-text-muted">
                      No direct reports.
                    </td>
                  </tr>
                ) : (
                  teamQuery.data.map((employee) => (
                    <tr key={employee.employeeId}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-text-primary">
                          {[employee.firstName, employee.middleName, employee.lastName]
                            .filter(Boolean)
                            .join(' ')}
                        </div>
                        <div className="text-text-muted font-mono text-xs">
                          {employee.employeeCode} · {employee.officialEmail}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-text-secondary">
                        {employee.designationName ?? '—'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={employee.employmentStatus} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/dashboard/employees/${employee.employeeId}`}
                          className="px-2 py-1 text-xs font-medium text-brand-blue bg-brand-blue/5 rounded-lg hover:bg-brand-blue/10"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </RequirePermission>
  )
}
