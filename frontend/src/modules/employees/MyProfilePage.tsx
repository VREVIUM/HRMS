import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/ui/PageHeader'
import { isAxiosError } from 'axios'
import { RequirePermission } from '../../components/RequirePermission'
import { useAuth } from '../../auth/AuthContext'
import { fetchMyProfile } from './api'
import { EmployeeProfileCard } from './EmployeeProfileCard'
import { EmployeeSubresources } from './EmployeeSubresources'
import { Card } from '../../components/ui/Card'
import { PersonalDataExportPanel } from '../privacy/PersonalDataExportPanel'

export function MyProfilePage() {
  const { user } = useAuth()
  // Tenant and HR administrators are the HR team, so the "Contact HR" copy is
  // redundant for them; the linking guidance only targets EMPLOYEE accounts.
  const isHrRole =
    user?.roles.some((role) => role === 'TENANT_ADMIN' || role === 'HR_ADMIN') ?? false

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
        <PageHeader
          title="My Profile"
          description={
            isHrRole
              ? 'Your employee record.'
              : 'Your employee record. Contact HR if any information needs correction.'
          }
        />

        <Card className="flex flex-wrap items-center justify-between gap-2 p-4" padded={false}>
          <p className="text-sm text-text-secondary">
            Review the privacy notice and manage your consent choices.
          </p>
          <Link
            to="/dashboard/privacy"
            className="text-sm font-medium text-brand-blue hover:underline"
          >
            Privacy Notice &amp; Consent
          </Link>
        </Card>

        <PersonalDataExportPanel />

        {profileQuery.isLoading && (
          <Card className="p-6 text-text-secondary" padded={false}>
            Loading your employee profile...
          </Card>
        )}

        {notLinked && (
          <Card className="p-6" padded={false}>
            <p className="text-text-secondary text-sm">
              {isHrRole
                ? 'No employee profile is linked to your account yet. Create your employee record from the Employees page so self-service pages can use it.'
                : 'No employee profile is linked to your account yet. An employee record must use your sign-in email as its official email. Please ask your HR administrator to create or update it.'}
            </p>
          </Card>
        )}

        {profileQuery.isError && !notLinked && (
          <Card className="p-6" padded={false}>
            <p className="text-red-700 text-sm">Unable to load your employee profile.</p>
            <button
              type="button"
              onClick={() => profileQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              Retry
            </button>
          </Card>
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
