import type { ReactNode } from 'react'
import { Outlet } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'

interface AuthLayoutProps {
  children?: ReactNode
}

const MARKETING_FEATURES = [
  'Core HR & employee directory management',
  'Configurable attendance & shift tracking',
  'Multi-stage leave policies & holiday calendars',
]

export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen w-full bg-surface-white">
      {/* Form column */}
      <div className="relative z-10 flex w-full flex-col items-center justify-center p-6 pb-20 sm:p-12 sm:pb-24 lg:w-1/2">
        <div className="w-full max-w-md">
          <img
            src="/brand/vrevium-hris-logo.png"
            className="mb-8 h-10 w-auto object-contain"
            alt="VREVIUM"
          />
          {children ?? <Outlet />}
        </div>

        <p className="absolute bottom-6 left-6 text-xs text-text-muted sm:left-12">
          &copy; 2026 VREVIUM. All rights reserved.
        </p>
      </div>

      {/* Marketing / branding column */}
      <aside className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-brand-navy p-12 lg:sticky lg:top-0 lg:flex lg:h-screen">
        {/* Decorative background */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -top-32 -right-32 h-96 w-96 rounded-full bg-brand-blue/20 blur-3xl" />
          <div className="absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-brand-teal/10 blur-3xl" />
          <div className="absolute inset-y-0 left-12 right-12 border-x border-white/10" />
          <div className="absolute inset-x-0 top-24 bottom-24 border-y border-white/10" />
        </div>

        {/* Top: inverted logo */}
        <div className="relative z-10">
          <img
            src="/brand/vrevium-hris-logo.png"
            className="h-8 w-auto brightness-0 invert"
            alt="VREVIUM"
          />
        </div>

        {/* Middle: marketing copy */}
        <div className="relative z-10">
          <h2 className="mb-6 text-4xl font-bold leading-tight text-white">
            Simple, secure, scalable HR operations.
          </h2>
          <p className="mb-8 max-w-lg text-lg text-slate-300">
            Centralize employee records, attendance, leave and shifts for Indian businesses.
          </p>
          <ul>
            {MARKETING_FEATURES.map((feature) => (
              <li key={feature} className="mb-4 flex items-center gap-3 text-slate-200">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-brand-green" aria-hidden="true" />
                {feature}
              </li>
            ))}
          </ul>
        </div>

        {/* Bottom: tagline */}
        <div className="relative z-10 border-t border-white/10 pt-6">
          <p className="text-sm text-slate-400">Built for the modern Indian workforce.</p>
        </div>
      </aside>
    </div>
  )
}
