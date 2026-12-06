import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { CheckCircle2 } from 'lucide-react'
import { api } from '../../services/api'
import { Button } from '../../components/ui/Button'
import { fieldClasses } from '../../components/ui/fieldStyles'

const forgotSchema = z.object({
  email: z.string().min(1, 'Email is required').email('Email must be valid'),
})

type ForgotFormData = z.infer<typeof forgotSchema>

export function ForgotPasswordPage() {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotFormData>({
    resolver: zodResolver(forgotSchema),
    mode: 'onBlur',
  })

  const mutation = useMutation({
    mutationFn: async (data: ForgotFormData) => {
      await api.post('/auth/forgot-password', { email: data.email.trim() })
    },
  })

  if (mutation.isSuccess) {
    return (
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-green-700">
          <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-xl font-semibold text-text-primary mb-2">Check your email</h2>
        <p className="text-sm text-text-secondary">
          If an account exists for that address, we sent a password reset link. The link expires in
          60 minutes.
        </p>
        <Link
          to="/login"
          className="mt-6 inline-block text-sm font-medium text-brand-blue hover:text-brand-blue/80"
        >
          Back to sign in
        </Link>
      </div>
    )
  }

  return (
    <div>
      <h2 className="text-xl font-semibold text-text-primary mb-2">Reset your password</h2>
      <p className="text-sm text-text-secondary mb-6">
        Enter the email address associated with your account and we will send a reset link.
      </p>

      <form
        onSubmit={handleSubmit(async (data) => {
          await mutation.mutateAsync(data)
        })}
        className="space-y-4"
        noValidate
      >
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

        {mutation.isError && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3">
            <p className="text-sm text-red-800">
              Unable to send the reset link. Please try again.
            </p>
          </div>
        )}

        <Button
          type="submit"
          variant="gradient"
          fullWidth
          loading={isSubmitting}
          className="py-2.5"
        >
          {isSubmitting ? 'Sending...' : 'Send reset link'}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-text-secondary">
        <Link to="/login" className="font-medium text-brand-blue hover:text-brand-blue/80">
          Back to sign in
        </Link>
      </p>
    </div>
  )
}
