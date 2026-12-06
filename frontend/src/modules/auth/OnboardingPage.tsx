import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../services/api'
import { apiErrorMessage } from '../../auth/apiErrorMessage'

const onboardingSchema = z
  .object({
    newPassword: z
      .string()
      .min(12, 'Password must be at least 12 characters')
      .max(72, 'Password must be at most 72 characters')
      .regex(
        /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,}$/,
        'Password must contain at least one letter, one number, and one symbol'
      ),
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  })

type OnboardingForm = z.infer<typeof onboardingSchema>

export function OnboardingPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingForm>({
    resolver: zodResolver(onboardingSchema),
    mode: 'onBlur',
  })

  if (!token) {
    return (
      <div className="text-center">
        <h2 className="mb-2 text-xl font-semibold text-gray-900">Invalid onboarding link</h2>
        <p className="text-sm text-gray-600">
          This link is missing or malformed. Ask your HR administrator to reprovision your
          account.
        </p>
        <Link
          to="/login"
          className="mt-6 inline-block text-sm font-medium text-primary-700 hover:text-primary-800"
        >
          Back to sign in
        </Link>
      </div>
    )
  }

  if (success) {
    return (
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-green-600 text-white">
          ✓
        </div>
        <h2 className="mb-2 text-xl font-semibold text-gray-900">You are all set</h2>
        <p className="text-sm text-gray-600">
          Your email is verified and your password is set. Sign in to reach your dashboard.
        </p>
        <Link
          to="/login"
          className="mt-6 inline-block text-sm font-medium text-primary-700 hover:text-primary-800"
        >
          Sign in
        </Link>
      </div>
    )
  }

  return (
    <div>
      <h2 className="mb-2 text-xl font-semibold text-gray-900">Set up your account</h2>
      <p className="mb-6 text-sm text-gray-600">
        Choose a password to activate your employee account.
      </p>

      <form
        onSubmit={handleSubmit(async (data) => {
          setSubmitError(null)
          try {
            await api.post('/auth/onboarding', {
              token,
              newPassword: data.newPassword,
            })
            setSuccess(true)
          } catch (error) {
            setSubmitError(apiErrorMessage(error, 'Unable to complete onboarding.'))
          }
        })}
        className="space-y-4"
        noValidate
      >
        <div>
          <label
            htmlFor="newPassword"
            className="mb-1 block text-sm font-medium text-gray-700"
          >
            New password
          </label>
          <input
            {...register('newPassword')}
            id="newPassword"
            type="password"
            autoComplete="new-password"
            className={`w-full rounded-md border px-3 py-2 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500 ${
              errors.newPassword ? 'border-red-500' : 'border-gray-300'
            }`}
            disabled={isSubmitting}
          />
          {errors.newPassword && (
            <p className="mt-1 text-sm text-red-600">{errors.newPassword.message}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="confirmPassword"
            className="mb-1 block text-sm font-medium text-gray-700"
          >
            Confirm password
          </label>
          <input
            {...register('confirmPassword')}
            id="confirmPassword"
            type="password"
            autoComplete="new-password"
            className={`w-full rounded-md border px-3 py-2 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500 ${
              errors.confirmPassword ? 'border-red-500' : 'border-gray-300'
            }`}
            disabled={isSubmitting}
          />
          {errors.confirmPassword && (
            <p className="mt-1 text-sm text-red-600">{errors.confirmPassword.message}</p>
          )}
        </div>

        {submitError && (
          <div role="alert" className="rounded-md bg-red-50 p-3">
            <p className="text-sm text-red-800">{submitError}</p>
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-md bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
        >
          {isSubmitting ? 'Setting up...' : 'Activate account'}
        </button>
      </form>
    </div>
  )
}
