import type { ReactNode } from 'react'
import { Outlet } from 'react-router-dom'

interface AuthLayoutProps {
  children?: ReactNode
}

export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-md">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
          <div className="text-center mb-8">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-600 text-xl font-bold text-white">
              V
            </div>
            <h1 className="text-2xl font-bold text-gray-900">Vrevium HRIS</h1>
            <p className="text-gray-500 mt-1">Multi-tenant HR Platform</p>
          </div>
          {children ?? <Outlet />}
        </div>
        <p className="text-center text-gray-400 text-sm mt-6">
          &copy; 2026 Vrevium. All rights reserved.
        </p>
      </div>
    </div>
  )
}