import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { Button } from '../../components/ui/Button'
import { fieldClasses } from '../../components/ui/fieldStyles'
import { PasswordInput } from '../../components/ui/PasswordInput'

const loginSchema = z.object({
  email: z.string().min(1, 'Email is required').email('Email must be valid'),
  password: z.string().min(1, 'Password is required').max(72, 'Password must be at most 72 characters'),
})

type LoginFormData = z.infer<typeof loginSchema>

export function LoginPage() {
  const { login, status } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [submitError, setSubmitError] = useState<string | null>(null)

  const from = (location.state as { from?: string } | null)?.from ?? '/dashboard'

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    mode: 'onBlur',
  })

  if (status === 'authenticated') {
    return <Navigate to={from} replace />
  }

  const onSubmit = handleSubmit(async (data) => {
    setSubmitError(null)
    try {
      await login(data.email.trim(), data.password)
      navigate(from, { replace: true })
    } catch (error) {
      setSubmitError(apiErrorMessage(error, 'Unable to sign in. Please try again.'))
    }
  })

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-semibold text-text-primary">Sign in to your workspace</h2>
        <p className="mt-1 text-sm text-text-secondary">
          Enter your credentials to access your organization.
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-text-secondary">
            Email
          </label>
          <input
            {...register('email')}
            id="email"
            type="email"
            autoComplete="email"
            className={fieldClasses(Boolean(errors.email))}
            placeholder="you@company.example"
            aria-invalid={errors.email ? true : undefined}
            disabled={isSubmitting}
          />
          {errors.email && <p className="mt-1.5 text-sm text-red-600">{errors.email.message}</p>}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="password" className="block text-sm font-medium text-text-secondary">
              Password
            </label>
            <Link
              to="/forgot-password"
              className="text-sm text-brand-blue font-medium hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            {...register('password')}
            id="password"
            autoComplete="current-password"
            hasError={Boolean(errors.password)}
            placeholder="Your password"
            aria-invalid={errors.password ? true : undefined}
            disabled={isSubmitting}
          />
          {errors.password && (
            <p className="mt-1.5 text-sm text-red-600">{errors.password.message}</p>
          )}
        </div>

        {submitError && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3">
            <p className="text-sm text-red-800">{submitError}</p>
          </div>
        )}

        <Button
          type="submit"
          variant="gradient"
          fullWidth
          loading={isSubmitting}
          className="py-2.5"
        >
          {isSubmitting ? 'Signing in...' : 'Sign In'}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-text-secondary">
        New to VREVIUM?{' '}
        <Link to="/register" className="text-brand-blue font-medium hover:underline">
          Register your organization
        </Link>
      </p>
    </div>
  )
}
