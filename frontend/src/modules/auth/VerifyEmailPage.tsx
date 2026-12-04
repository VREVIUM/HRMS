import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../services/api'

type VerifyState = 'verifying' | 'verified' | 'failed'

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')
  const [state, setState] = useState<VerifyState>(token ? 'verifying' : 'failed')
  const started = useRef(false)

  useEffect(() => {
    if (!token || started.current) {
      return
    }
    started.current = true

    api
      .post('/auth/verify-email', { token })
      .then(() => setState('verified'))
      .catch(() => setState('failed'))
  }, [token])

  if (state === 'verifying') {
    return (
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-100 text-primary-700">
          <svg className="animate-spin h-6 w-6" fill="none" viewBox="0 0 24 24">
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
        </div>
        <h2 className="text-xl font-semibold text-gray-900 mb-2">Verifying your email</h2>
        <p className="text-gray-600 text-sm">This will only take a moment.</p>
      </div>
    )
  }

  if (state === 'verified') {
    return (
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-green-600 text-white">
          ✓
        </div>
        <h2 className="text-xl font-semibold text-gray-900 mb-2">Email verified</h2>
        <p className="text-gray-600 text-sm">
          Your email address has been verified. You can now sign in to your workspace.
        </p>
        <Link
          to="/login"
          className="inline-block mt-6 text-sm font-medium text-primary-700 hover:text-primary-800"
        >
          Continue to sign in
        </Link>
      </div>
    )
  }

  return (
    <div className="text-center">
      <h2 className="text-xl font-semibold text-gray-900 mb-2">Verification failed</h2>
      <p className="text-gray-600 text-sm">
        This verification link is invalid or has expired. Sign in and request a new verification
        email.
      </p>
      <Link
        to="/login"
        className="inline-block mt-6 text-sm font-medium text-primary-700 hover:text-primary-800"
      >
        Back to sign in
      </Link>
    </div>
  )
}
