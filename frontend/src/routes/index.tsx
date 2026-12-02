import { createBrowserRouter } from 'react-router-dom'
import { AuthLayout } from '../layouts/AuthLayout'
import { DashboardLayout } from '../layouts/DashboardLayout'
import { HealthPage } from '../modules/dashboard/HealthPage'
import { RegistrationPage } from '../modules/auth/RegistrationPage'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AuthLayout />,
    children: [
      {
        index: true,
        element: <div className="text-center py-8">Please log in</div>,
      },
      {
        path: 'login',
        element: <div className="text-center py-8">Login page (not implemented in Phase 1)</div>,
      },
      {
        path: 'register',
        element: <RegistrationPage />,
      },
    ],
  },
  {
    path: '/dashboard',
    element: <DashboardLayout />,
    children: [
      {
        index: true,
        element: <HealthPage />,
      },
      {
        path: 'health',
        element: <HealthPage />,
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