import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../services/api'
import { useAuth } from '../../auth/AuthContext'
import { RequirePermission } from '../../components/RequirePermission'
import { Pagination } from '../../components/Pagination'
import { StatusBadge } from '../../components/StatusBadge'
import type { PageResponse } from '../../types/auth'
import type { Department } from '../../types/org'
import {
  EMPLOYMENT_STATUSES,
  type EmployeeListParams,
  type EmployeeSummary,
} from '../../types/employee'
import { fetchEmployees } from './api'

const PAGE_SIZE = 10

export function EmployeesPage() {
  const { user } = useAuth()
  const canWrite = user?.permissions.includes('EMPLOYEE_WRITE') ?? false

  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [employmentStatus, setEmploymentStatus] = useState('')

  const departmentsQuery = useQuery({
    queryKey: ['org-departments', 'employee-filter'],
    queryFn: async () => {
      const response = await api.get<PageResponse<Department>>('/org/departments', {
        params: { page: 0, size: 100 },
      })
      return response.data
    },
  })

  const params: EmployeeListParams = {
    page,
    size: PAGE_SIZE,
    q: appliedSearch || undefined,
    departmentId: departmentId || undefined,
    employmentStatus: employmentStatus || undefined,
  }

  const employeesQuery = useQuery({
    queryKey: ['employees', params],
    queryFn: () => fetchEmployees(params),
  })

  return (
    <RequirePermission permission="EMPLOYEE_READ">
      <div className="max-w-6xl mx-auto space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Employees</h1>
            <p className="text-gray-600 mt-1">
              Directory of everyone employed in this tenant.
            </p>
          </div>
          {canWrite && (
            <Link
              to="/dashboard/employees/new"
              className="inline-flex px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
            >
              New employee
            </Link>
          )}
        </div>

        <form
          className="bg-white rounded-lg shadow-sm border border-gray-200 p-4"
          onSubmit={(event) => {
            event.preventDefault()
            setAppliedSearch(search.trim())
            setPage(0)
          }}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label
                htmlFor="employee-search"
                className="block text-sm font-medium text-gray-700"
              >
                Search employees
              </label>
              <input
                id="employee-search"
                value={search}
                maxLength={150}
                placeholder="Name, code, or email"
                onChange={(event) => setSearch(event.target.value)}
                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>
            <div className="sm:w-52">
              <label
                htmlFor="employee-department-filter"
                className="block text-sm font-medium text-gray-700"
              >
                Department
              </label>
              <select
                id="employee-department-filter"
                value={departmentId}
                onChange={(event) => {
                  setDepartmentId(event.target.value)
                  setPage(0)
                }}
                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm"
              >
                <option value="">All departments</option>
                {departmentsQuery.data?.content.map((department) => (
                  <option key={department.departmentId} value={department.departmentId}>
                    {department.departmentName}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:w-44">
              <label
                htmlFor="employee-status-filter"
                className="block text-sm font-medium text-gray-700"
              >
                Status
              </label>
              <select
                id="employee-status-filter"
                value={employmentStatus}
                onChange={(event) => {
                  setEmploymentStatus(event.target.value)
                  setPage(0)
                }}
                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm"
              >
                <option value="">All statuses</option>
                {EMPLOYMENT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
            >
              Search
            </button>
          </div>
        </form>

        {employeesQuery.isLoading && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 text-gray-600">
            Loading employees...
          </div>
        )}

        {employeesQuery.isError && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <p className="text-red-700 text-sm">Unable to load employees.</p>
            <button
              type="button"
              onClick={() => employeesQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
            >
              Retry
            </button>
          </div>
        )}

        {employeesQuery.data && (
          <>
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium text-gray-600">Employee</th>
                    <th className="px-4 py-3 text-left font-medium text-gray-600">Department</th>
                    <th className="px-4 py-3 text-left font-medium text-gray-600">Designation</th>
                    <th className="px-4 py-3 text-left font-medium text-gray-600">Status</th>
                    <th className="px-4 py-3 text-left font-medium text-gray-600">Joined</th>
                    <th className="px-4 py-3 text-right font-medium text-gray-600">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {employeesQuery.data.content.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-gray-500">
                        No employees found.
                      </td>
                    </tr>
                  ) : (
                    employeesQuery.data.content.map((employee) => (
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
                          {employee.departmentName ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-gray-700">
                          {employee.designationName ?? '—'}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={employee.employmentStatus} />
                        </td>
                        <td className="px-4 py-3 text-gray-700">
                          {new Date(employee.dateOfJoining).toLocaleDateString()}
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
            <Pagination
              page={employeesQuery.data.page}
              totalPages={employeesQuery.data.totalPages}
              totalElements={employeesQuery.data.totalElements}
              entityLabel="employees"
              onPageChange={setPage}
            />
          </>
        )}
      </div>
    </RequirePermission>
  )
}

export type { EmployeeSummary }
