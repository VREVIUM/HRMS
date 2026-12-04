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
          <h1 className="text-2xl font-bold text-gray-900">My Team</h1>
          <p className="text-gray-600 mt-1">Employees who report directly to you.</p>
        </div>

        {teamQuery.isLoading && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 text-gray-600">
            Loading your team...
          </div>
        )}

        {teamQuery.isError && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <p className="text-red-700 text-sm">Unable to load your team.</p>
            <button
              type="button"
              onClick={() => teamQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
            >
              Retry
            </button>
          </div>
        )}

        {teamQuery.data && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">Employee</th>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">Designation</th>
                  <th className="px-4 py-3 text-left font-medium text-gray-600">Status</th>
                  <th className="px-4 py-3 text-right font-medium text-gray-600">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {teamQuery.data.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-gray-500">
                      No direct reports.
                    </td>
                  </tr>
                ) : (
                  teamQuery.data.map((employee) => (
                    <tr key={employee.employeeId}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-gray-900">
                          {[employee.firstName, employee.middleName, employee.lastName]
                            .filter(Boolean)
                            .join(' ')}
                        </div>
                        <div className="text-gray-500 font-mono text-xs">
                          {employee.employeeCode} · {employee.officialEmail}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-gray-700">
                        {employee.designationName ?? '—'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={employee.employmentStatus} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/dashboard/employees/${employee.employeeId}`}
                          className="px-2 py-1 text-xs font-medium text-primary-700 bg-primary-50 rounded-md hover:bg-primary-100"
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
