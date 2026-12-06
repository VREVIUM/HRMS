import type { ReactNode } from 'react'
import { Outlet } from 'react-router-dom'

interface AuthLayoutProps {
  children?: ReactNode
}

export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="auth-shell flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="w-full max-w-md rounded-xl border border-border-default bg-white p-8 shadow-sm">
          <div className="mb-8 flex flex-col items-center text-center">
            <img
              src="/brand/vrevium-hris-logo.png"
              alt="VREVIUM HRIS"
              className="mb-6 h-12 w-auto object-contain"
            />
            <p className="text-sm text-text-secondary">Human Resource Information System</p>
          </div>
          {children ?? <Outlet />}
        </div>
        <p className="auth-footer">&copy; 2026 VREVIUM. All rights reserved.</p>
      </div>
    </div>
  )
}
