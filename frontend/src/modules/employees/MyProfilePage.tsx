import { useQuery } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { RequirePermission } from '../../components/RequirePermission'
import { fetchMyProfile } from './api'
import { EmployeeProfileCard } from './EmployeeProfileCard'
import { EmployeeSubresources } from './EmployeeSubresources'

export function MyProfilePage() {
  const profileQuery = useQuery({
    queryKey: ['employees', 'me'],
    queryFn: fetchMyProfile,
    retry: false,
  })

  const notLinked =
    profileQuery.isError &&
    isAxiosError(profileQuery.error) &&
    profileQuery.error.response?.status === 404

  return (
    <RequirePermission permission="EMPLOYEE_READ_SELF">
      <div className="max-w-5xl mx-auto space-y-4">
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">My Profile</h1>
          <p className="text-text-secondary mt-1">
            Your employee record. Contact HR if any information needs correction.
          </p>
        </div>

        {profileQuery.isLoading && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 text-text-secondary">
            Loading your employee profile...
          </div>
        )}

        {notLinked && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
            <p className="text-text-secondary text-sm">
              No employee profile is linked to your account yet. An employee record must use
              your sign-in email as its official email. Please ask your HR administrator to
              create or update it.
            </p>
          </div>
        )}

        {profileQuery.isError && !notLinked && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
            <p className="text-red-700 text-sm">Unable to load your employee profile.</p>
            <button
              type="button"
              onClick={() => profileQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              Retry
            </button>
          </div>
        )}

        {profileQuery.data && (
          <>
            <EmployeeProfileCard employee={profileQuery.data} />
            <EmployeeSubresources employeeId={profileQuery.data.employeeId} canWrite={false} />
          </>
        )}
      </div>
    </RequirePermission>
  )
}
