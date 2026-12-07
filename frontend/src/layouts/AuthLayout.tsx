import type { ReactNode } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'

interface AuthLayoutProps {
  children?: ReactNode
}

interface AuthMarketingCopy {
  title: string
  subtitle: string
}

const MARKETING_FEATURES = [
  'Core HR & employee directory management',
  'Configurable attendance & shift tracking',
  'Multi-stage leave policies & holiday calendars',
]

const AUTH_CONTENT: Record<string, AuthMarketingCopy> = {
  '/login': {
    title: 'Welcome back to your workspace.',
    subtitle:
      'Securely access your employee records, attendance, and HR operations.',
  },
  '/register': {
    title: 'Transform your HR operations today.',
    subtitle:
      'Join Indian businesses scaling their workforce with Vrevium HRIS.',
  },
  '/forgot-password': {
    title: "We've got you covered.",
    subtitle:
      'Securely reset your password and get back to managing your team.',
  },
}

const DEFAULT_AUTH_CONTENT: AuthMarketingCopy = {
  title: 'Simple, secure, scalable HR operations.',
  subtitle:
    'Centralize employee records, attendance, leave and shifts for Indian businesses.',
}

export function AuthLayout({ children }: AuthLayoutProps) {
  const { pathname } = useLocation()
  const normalizedPath = pathname.replace(/\/+$/, '') || '/'
  const content = AUTH_CONTENT[normalizedPath] ?? DEFAULT_AUTH_CONTENT

  return (
    <div className="flex min-h-screen w-full bg-surface-white">
      {/* Form column */}
      <div className="relative z-10 flex w-full flex-col items-center justify-center p-6 pb-20 sm:p-12 sm:pb-24 lg:w-1/2">
        <div className="w-full max-w-md">
          <img
            src="/brand/vrevium-hris-logo-on-light.png"
            className="mb-8 h-10 w-auto object-contain"
            alt="VREVIUM HRIS"
          />
          {children ?? <Outlet />}
        </div>

        <p className="absolute bottom-6 left-6 text-xs text-text-muted sm:left-12">
          &copy; 2026 VREVIUM. All rights reserved.
        </p>
      </div>

      {/* Marketing / branding column */}
      <aside className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-brand-navy p-12 lg:sticky lg:top-0 lg:flex lg:h-screen">
        {/* Decorative background — fluid brand blobs */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -left-4 top-0 h-72 w-72 animate-blob rounded-full bg-brand-blue opacity-20 mix-blend-screen blur-3xl" />
          <div className="animation-delay-2000 absolute bottom-0 right-10 h-80 w-80 animate-blob rounded-full bg-brand-teal opacity-20 mix-blend-screen blur-3xl" />
          <div className="animation-delay-4000 absolute left-1/3 top-1/2 h-64 w-64 animate-blob rounded-full bg-brand-green opacity-10 mix-blend-screen blur-3xl" />
          <div className="animation-delay-2000 absolute -bottom-24 left-1/4 h-72 w-72 animate-blob rounded-full bg-brand-blue opacity-20 mix-blend-screen blur-3xl" />
        </div>

        {/* Top: parent organization logo */}
        <div className="relative z-10">
          <img
            src="/brand/vrevium-org-logo.png"
            className="h-20 w-auto rounded-lg object-contain"
            alt="VREVIUM — Innovation & Vision"
          />
        </div>

        {/* Middle: screen-specific marketing copy */}
        <div className="relative z-10">
          <h2 className="mb-4 text-4xl font-bold leading-tight text-white">
            {content.title}
          </h2>
          <p className="max-w-lg text-lg text-white/70">{content.subtitle}</p>

          <p className="mt-6 mb-2 text-sm font-semibold tracking-wider uppercase text-brand-teal">
            Innovation &amp; Vision.
          </p>
          <p className="text-lg text-white font-medium">
            Building next-gen solutions.
          </p>

          <ul className="mt-8">
            {MARKETING_FEATURES.map((feature) => (
              <li key={feature} className="mb-4 flex items-center gap-3 text-white/80">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-brand-green" aria-hidden="true" />
                {feature}
              </li>
            ))}
          </ul>
        </div>

        {/* Bottom: product line */}
        <div className="relative z-10 border-t border-white/10 pt-6">
          <p className="text-sm text-white/60">
            VREVIUM HRIS — a VREVIUM product, built for the modern Indian workforce.
          </p>
        </div>
      </aside>
    </div>
  )
}
