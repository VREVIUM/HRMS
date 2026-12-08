import { createBrowserRouter, Navigate } from 'react-router-dom'
import { AuthLayout } from '../layouts/AuthLayout'
import { DashboardLayout } from '../layouts/DashboardLayout'
import { ProtectedRoute } from '../auth/ProtectedRoute'
import { RequireAnyPermission, RequirePermission, RequireRole } from '../components/RequirePermission'
import { DashboardRouter } from '../modules/dashboard/DashboardRouter'
import { HealthPage } from '../modules/dashboard/HealthPage'
import { ForgotPasswordPage } from '../modules/auth/ForgotPasswordPage'
import { LoginPage } from '../modules/auth/LoginPage'
import { OnboardingPage } from '../modules/auth/OnboardingPage'
import { RegistrationPage } from '../modules/auth/RegistrationPage'
import { ResetPasswordPage } from '../modules/auth/ResetPasswordPage'
import { VerifyEmailPage } from '../modules/auth/VerifyEmailPage'
import { PlatformTenantsPage } from '../modules/platform/PlatformTenantsPage'
import { AuditLogPage, PlatformAuditPage } from '../modules/audit/AuditLogPage'
import { OperationsPage } from '../modules/operations/OperationsPage'
import { OrgProfilePage } from '../modules/org/OrgProfilePage'
import { DepartmentsPage } from '../modules/org/DepartmentsPage'
import { DesignationsPage } from '../modules/org/DesignationsPage'
import { BranchesPage } from '../modules/org/BranchesPage'
import { WorkLocationsPage } from '../modules/org/WorkLocationsPage'
import { EmploymentTypesPage } from '../modules/org/EmploymentTypesPage'
import { EmployeesPage } from '../modules/employees/EmployeesPage'
import { EmployeeFormPage } from '../modules/employees/EmployeeFormPage'
import { EmployeeDetailPage } from '../modules/employees/EmployeeDetailPage'
import { MyProfilePage } from '../modules/employees/MyProfilePage'
import { MyTeamPage } from '../modules/employees/MyTeamPage'
import { ShiftsPage } from '../modules/shifts/ShiftsPage'
import { ShiftFormPage } from '../modules/shifts/ShiftFormPage'
import { ShiftDetailPage } from '../modules/shifts/ShiftDetailPage'
import { MyShiftPage } from '../modules/shifts/MyShiftPage'
import { MyAttendancePage } from '../modules/attendance/MyAttendancePage'
import { MyRegularizationPage } from '../modules/attendance/MyRegularizationPage'
import { AttendanceListPage } from '../modules/attendance/AttendanceListPage'
import { AttendanceDetailPage } from '../modules/attendance/AttendanceDetailPage'
import { RegularizationReviewPage } from '../modules/attendance/RegularizationReviewPage'
import { AttendancePolicyPage } from '../modules/attendance/AttendancePolicyPage'
import { HolidaysPage } from '../modules/attendance/HolidaysPage'
import { PeriodLocksPage } from '../modules/attendance/PeriodLocksPage'
import { MyLeavePage } from '../modules/leave/MyLeavePage'
import { LeaveApprovalsPage } from '../modules/leave/LeaveApprovalsPage'
import { LeaveTypesPage } from '../modules/leave/LeaveTypesPage'
import { LeavePoliciesPage } from '../modules/leave/LeavePoliciesPage'
import { LeaveBalancesPage } from '../modules/leave/LeaveBalancesPage'

const EMPLOYEE_READ_PERMISSIONS = [
  'EMPLOYEE_READ',
  'EMPLOYEE_READ_SELF',
  'EMPLOYEE_READ_TEAM',
]

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AuthLayout />,
    children: [
      {
        index: true,
        element: <Navigate to="/dashboard" replace />,
      },
      {
        path: 'login',
        element: <LoginPage />,
      },
      {
        path: 'register',
        element: <RegistrationPage />,
      },
      {
        path: 'forgot-password',
        element: <ForgotPasswordPage />,
      },
      {
        path: 'reset-password',
        element: <ResetPasswordPage />,
      },
      {
        path: 'verify-email',
        element: <VerifyEmailPage />,
      },
      {
        path: 'onboarding',
        element: <OnboardingPage />,
      },
    ],
  },
  {
    path: '/dashboard',
    element: <ProtectedRoute />,
    children: [
      {
        element: <DashboardLayout />,
        children: [
          {
            index: true,
            element: <DashboardRouter />,
          },
          {
            path: 'health',
            element: (
              <RequireRole role="PLATFORM_ADMIN">
                <HealthPage />
              </RequireRole>
            ),
          },
          {
            path: 'platform/tenants',
            element: (
              <RequireRole role="PLATFORM_ADMIN">
                <PlatformTenantsPage />
              </RequireRole>
            ),
          },
          {
            path: 'platform/audit',
            element: (
              <RequireRole role="PLATFORM_ADMIN">
                <PlatformAuditPage />
              </RequireRole>
            ),
          },
          {
            path: 'operations',
            element: (
              <RequirePermission permission="SCHEDULER_JOB_RUN">
                <OperationsPage />
              </RequirePermission>
            ),
          },
          {
            path: 'audit-log',
            element: (
              <RequirePermission permission="AUDIT_LOG_READ">
                <AuditLogPage />
              </RequirePermission>
            ),
          },
          {
            path: 'my-profile',
            element: (
              <RequirePermission permission="EMPLOYEE_READ_SELF">
                <MyProfilePage />
              </RequirePermission>
            ),
          },
          {
            path: 'my-team',
            element: (
              <RequirePermission permission="EMPLOYEE_READ_TEAM">
                <MyTeamPage />
              </RequirePermission>
            ),
          },
          {
            path: 'my-shift',
            element: (
              <RequirePermission permission="SHIFT_SELF_READ">
                <MyShiftPage />
              </RequirePermission>
            ),
          },
          {
            path: 'attendance/my',
            element: (
              <RequirePermission permission="ATTENDANCE_SELF_READ">
                <MyAttendancePage />
              </RequirePermission>
            ),
          },
          {
            path: 'attendance/regularization',
            element: (
              <RequirePermission permission="ATTENDANCE_REGULARIZATION_SELF_CREATE">
                <MyRegularizationPage />
              </RequirePermission>
            ),
          },
          {
            path: 'attendance/records',
            element: (
              <RequireAnyPermission
                permissions={['ATTENDANCE_READ', 'ATTENDANCE_TEAM_READ']}
              >
                <AttendanceListPage />
              </RequireAnyPermission>
            ),
          },
          {
            path: 'attendance/records/:attendanceId',
            element: (
              <RequireAnyPermission
                permissions={[
                  'ATTENDANCE_SELF_READ',
                  'ATTENDANCE_READ',
                  'ATTENDANCE_TEAM_READ',
                ]}
              >
                <AttendanceDetailPage />
              </RequireAnyPermission>
            ),
          },
          {
            path: 'attendance/regularization/review',
            element: (
              <RequirePermission permission="ATTENDANCE_REGULARIZATION_REVIEW">
                <RegularizationReviewPage />
              </RequirePermission>
            ),
          },
          {
            path: 'attendance/policy',
            element: (
              <RequirePermission permission="ATTENDANCE_POLICY_READ">
                <AttendancePolicyPage />
              </RequirePermission>
            ),
          },
          {
            path: 'attendance/holidays',
            element: (
              <RequirePermission permission="ATTENDANCE_POLICY_READ">
                <HolidaysPage />
              </RequirePermission>
            ),
          },
          {
            path: 'attendance/period-locks',
            element: (
              <RequirePermission permission="ATTENDANCE_PERIOD_LOCK_WRITE">
                <PeriodLocksPage />
              </RequirePermission>
            ),
          },
          {
            path: 'leave/my',
            element: (
              <RequireAnyPermission
                permissions={['LEAVE_REQUEST_SELF_READ', 'LEAVE_REQUEST_SELF_CREATE']}
              >
                <MyLeavePage />
              </RequireAnyPermission>
            ),
          },
          {
            path: 'leave/approvals',
            element: (
              <RequirePermission permission="LEAVE_REQUEST_APPROVE">
                <LeaveApprovalsPage />
              </RequirePermission>
            ),
          },
          {
            path: 'leave/types',
            element: (
              <RequirePermission permission="LEAVE_TYPE_READ">
                <LeaveTypesPage />
              </RequirePermission>
            ),
          },
          {
            path: 'leave/policies',
            element: (
              <RequirePermission permission="LEAVE_POLICY_READ">
                <LeavePoliciesPage />
              </RequirePermission>
            ),
          },
          {
            path: 'leave/balances',
            element: (
              <RequireAnyPermission
                permissions={[
                  'LEAVE_BALANCE_READ',
                  'LEAVE_BALANCE_READ_TEAM',
                  'LEAVE_BALANCE_ADJUST',
                  'LEAVE_BALANCE_INITIALIZE',
                ]}
              >
                <LeaveBalancesPage />
              </RequireAnyPermission>
            ),
          },
          {
            path: 'shifts',
            element: (
              <RequirePermission permission="SHIFT_READ">
                <ShiftsPage />
              </RequirePermission>
            ),
          },
          {
            path: 'shifts/new',
            element: (
              <RequirePermission permission="SHIFT_WRITE">
                <ShiftFormPage />
              </RequirePermission>
            ),
          },
          {
            path: 'shifts/:shiftId',
            element: (
              <RequirePermission permission="SHIFT_READ">
                <ShiftDetailPage />
              </RequirePermission>
            ),
          },
          {
            path: 'shifts/:shiftId/edit',
            element: (
              <RequirePermission permission="SHIFT_WRITE">
                <ShiftFormPage />
              </RequirePermission>
            ),
          },
          {
            path: 'organization/profile',
            element: (
              <RequirePermission permission="ORG_PROFILE_READ">
                <OrgProfilePage />
              </RequirePermission>
            ),
          },
          {
            path: 'organization/departments',
            element: (
              <RequirePermission permission="ORG_DEPARTMENT_READ">
                <DepartmentsPage />
              </RequirePermission>
            ),
          },
          {
            path: 'organization/designations',
            element: (
              <RequirePermission permission="ORG_DESIGNATION_READ">
                <DesignationsPage />
              </RequirePermission>
            ),
          },
          {
            path: 'organization/branches',
            element: (
              <RequirePermission permission="ORG_BRANCH_READ">
                <BranchesPage />
              </RequirePermission>
            ),
          },
          {
            path: 'organization/work-locations',
            element: (
              <RequirePermission permission="ORG_WORK_LOCATION_READ">
                <WorkLocationsPage />
              </RequirePermission>
            ),
          },
          {
            path: 'organization/employment-types',
            element: (
              <RequirePermission permission="ORG_EMPLOYMENT_TYPE_READ">
                <EmploymentTypesPage />
              </RequirePermission>
            ),
          },
          {
            path: 'employees',
            element: (
              <RequirePermission permission="EMPLOYEE_READ">
                <EmployeesPage />
              </RequirePermission>
            ),
          },
          {
            path: 'employees/new',
            element: (
              <RequirePermission permission="EMPLOYEE_WRITE">
                <EmployeeFormPage />
              </RequirePermission>
            ),
          },
          {
            path: 'employees/:employeeId',
            element: (
              <RequireAnyPermission permissions={EMPLOYEE_READ_PERMISSIONS}>
                <EmployeeDetailPage />
              </RequireAnyPermission>
            ),
          },
          {
            path: 'employees/:employeeId/edit',
            element: (
              <RequirePermission permission="EMPLOYEE_WRITE">
                <EmployeeFormPage />
              </RequirePermission>
            ),
          },
        ],
      },
    ],
  },
  {
    path: '*',
    element: (
      <div className="min-h-screen flex items-center justify-center bg-surface-bg">
        <div className="text-center">
          <h1 className="text-4xl font-bold text-text-primary">404</h1>
          <p className="text-text-secondary mt-2">Page not found</p>
        </div>
      </div>
    ),
  },
])
