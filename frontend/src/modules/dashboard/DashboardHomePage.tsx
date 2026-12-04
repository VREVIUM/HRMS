import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-gray-500">{label}</dt>
      <dd className="font-medium text-gray-900 break-all">{value}</dd>
    </div>
  )
}

export function DashboardHomePage() {
  const { user } = useAuth()

  if (!user) {
    return null
  }

  const isPlatformAdmin = user.roles.includes('PLATFORM_ADMIN')

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Welcome, {user.fullName}</h1>
        <p className="text-gray-600 mt-1">
          {isPlatformAdmin
            ? 'You are signed in as a platform administrator.'
            : `You are signed in to ${user.tenantSlug ?? 'your workspace'}.`}
        </p>
      </div>

      {!user.emailVerified && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
          <p className="text-sm text-amber-900">
            Your email address is not verified yet. Check your inbox for the verification link.
          </p>
        </div>
      )}

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Account</h2>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <Detail label="Email" value={user.email} />
          <Detail label="User ID" value={user.userId} />
          {user.tenantId && <Detail label="Tenant ID" value={user.tenantId} />}
          {user.tenantSlug && <Detail label="Tenant Slug" value={user.tenantSlug} />}
        </dl>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Access</h2>
        <div className="space-y-4 text-sm">
          <div>
            <p className="text-gray-500 mb-2">Roles</p>
            <div className="flex flex-wrap gap-2">
              {user.roles.length === 0 ? (
                <span className="text-gray-500">No roles assigned</span>
              ) : (
                user.roles.map((role) => (
                  <span
                    key={role}
                    className="px-2.5 py-1 rounded-full bg-primary-50 text-primary-700 font-medium"
                  >
                    {role}
                  </span>
                ))
              )}
            </div>
          </div>
          <div>
            <p className="text-gray-500 mb-2">Permissions ({user.permissions.length})</p>
            {user.permissions.length === 0 ? (
              <span className="text-gray-500">No tenant permissions</span>
            ) : (
              <div className="flex flex-wrap gap-2">
                {user.permissions.map((permission) => (
                  <span
                    key={permission}
                    className="px-2 py-1 rounded bg-gray-100 text-gray-700 font-mono text-xs"
                  >
                    {permission}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Link
          to="/dashboard/health"
          className="bg-white rounded-lg shadow-sm border border-gray-200 p-5 hover:border-primary-300 transition-colors"
        >
          <h3 className="font-semibold text-gray-900">System Health</h3>
          <p className="text-sm text-gray-600 mt-1">View backend and database health details.</p>
        </Link>
        {isPlatformAdmin && (
          <Link
            to="/dashboard/platform/tenants"
            className="bg-white rounded-lg shadow-sm border border-gray-200 p-5 hover:border-primary-300 transition-colors"
          >
            <h3 className="font-semibold text-gray-900">Tenant Administration</h3>
            <p className="text-sm text-gray-600 mt-1">List, suspend, and activate tenants.</p>
          </Link>
        )}
        {user.permissions.includes('EMPLOYEE_READ_SELF') && (
          <Link
            to="/dashboard/my-profile"
            className="bg-white rounded-lg shadow-sm border border-gray-200 p-5 hover:border-primary-300 transition-colors"
          >
            <h3 className="font-semibold text-gray-900">My Profile</h3>
            <p className="text-sm text-gray-600 mt-1">
              View your employee record, addresses, contacts, and documents.
            </p>
          </Link>
        )}
        {user.permissions.includes('EMPLOYEE_READ') && (
          <Link
            to="/dashboard/employees"
            className="bg-white rounded-lg shadow-sm border border-gray-200 p-5 hover:border-primary-300 transition-colors"
          >
            <h3 className="font-semibold text-gray-900">Employees</h3>
            <p className="text-sm text-gray-600 mt-1">
              Search the employee directory and manage records.
            </p>
          </Link>
        )}
        {user.permissions.includes('ORG_DEPARTMENT_READ') && (
          <Link
            to="/dashboard/organization/departments"
            className="bg-white rounded-lg shadow-sm border border-gray-200 p-5 hover:border-primary-300 transition-colors"
          >
            <h3 className="font-semibold text-gray-900">Organization</h3>
            <p className="text-sm text-gray-600 mt-1">
              Maintain departments, designations, branches, and work locations.
            </p>
          </Link>
        )}
      </div>
    </div>
  )
}
