import { createBrowserRouter, Navigate } from 'react-router-dom'
import { AuthLayout } from '../layouts/AuthLayout'
import { DashboardLayout } from '../layouts/DashboardLayout'
import { ProtectedRoute } from '../auth/ProtectedRoute'
import { DashboardHomePage } from '../modules/dashboard/DashboardHomePage'
import { HealthPage } from '../modules/dashboard/HealthPage'
import { ForgotPasswordPage } from '../modules/auth/ForgotPasswordPage'
import { LoginPage } from '../modules/auth/LoginPage'
import { RegistrationPage } from '../modules/auth/RegistrationPage'
import { ResetPasswordPage } from '../modules/auth/ResetPasswordPage'
import { VerifyEmailPage } from '../modules/auth/VerifyEmailPage'
import { PlatformTenantsPage } from '../modules/platform/PlatformTenantsPage'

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
            element: <DashboardHomePage />,
          },
          {
            path: 'health',
            element: <HealthPage />,
          },
          {
            path: 'platform/tenants',
            element: <PlatformTenantsPage />,
          },
        ],
      },
    ],
  },
  {
    path: '*',
    element: (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <h1 className="text-4xl font-bold text-gray-900">404</h1>
          <p className="text-gray-600 mt-2">Page not found</p>
        </div>
      </div>
    ),
  },
])
