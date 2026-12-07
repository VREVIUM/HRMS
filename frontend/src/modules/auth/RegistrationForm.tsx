import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation } from '@tanstack/react-query'
import { CheckCircle2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../../services/api'
import { Button } from '../../components/ui/Button'
import { fieldClasses } from '../../components/ui/fieldStyles'
import { PasswordInput } from '../../components/ui/PasswordInput'

const registrationSchema = z.object({
  organizationName: z
    .string()
    .min(1, 'Organization name is required')
    .max(255, 'Organization name must be at most 255 characters'),
  slug: z
    .string()
    .min(3, 'Slug must be at least 3 characters')
    .max(60, 'Slug must be at most 60 characters')
    .regex(
      /^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?$/,
      'Slug may contain letters, numbers, and hyphens, and must start and end with a letter or number'
    ),
  businessEmail: z
    .string()
    .min(1, 'Business email is required')
    .email('Business email must be valid')
    .max(255, 'Business email must be at most 255 characters'),
  contactPerson: z
    .string()
    .min(1, 'Contact person is required')
    .max(150, 'Contact person must be at most 150 characters'),
  contactNumber: z
    .string()
    .min(1, 'Contact number is required')
    .max(30, 'Contact number must be at most 30 characters'),
  adminFullName: z
    .string()
    .min(1, 'Administrator name is required')
    .max(150, 'Administrator name must be at most 150 characters'),
  adminEmail: z
    .string()
    .min(1, 'Administrator email is required')
    .email('Administrator email must be valid')
    .max(255, 'Administrator email must be at most 255 characters'),
  adminPassword: z
    .string()
    .min(12, 'Password must be at least 12 characters')
    .max(72, 'Password must be at most 72 characters')
    .regex(
      /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,}$/,
      'Password must contain at least one letter, one number, and one symbol'
    ),
})

export type RegistrationFormData = z.infer<typeof registrationSchema>

interface RegistrationResponse {
  tenantId: string
  slug: string
  tenantAdminEmail: string
}

export function RegistrationForm() {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<RegistrationFormData>({
    resolver: zodResolver(registrationSchema),
    mode: 'onBlur',
  })

  const mutation = useMutation({
    mutationFn: async (data: RegistrationFormData) => {
      const response = await api.post<RegistrationResponse>('/auth/register', data)
      return response.data
    },
    onSuccess: () => {
      reset()
    },
  })

  const onSubmit = handleSubmit(async (data) => {
    try {
      await mutation.mutateAsync(data)
    } catch {
      // Error is handled by mutation state
    }
  })

  if (mutation.isSuccess && mutation.data) {
    return (
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-green-700">
          <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mb-2 text-2xl font-semibold text-text-primary">Registration Successful!</h2>
        <p className="mb-4 text-sm text-text-secondary">
          Your tenant has been created successfully.
        </p>
        <dl className="mx-auto max-w-xs space-y-2 rounded-lg border border-border-default bg-surface-bg p-4 text-left text-sm text-text-secondary">
          <div className="flex justify-between gap-3">
            <dt className="font-medium">Tenant ID:</dt>
            <dd className="font-mono text-xs break-all">{mutation.data.tenantId}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="font-medium">Slug:</dt>
            <dd>{mutation.data.slug}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="font-medium">Admin Email:</dt>
            <dd>{mutation.data.tenantAdminEmail}</dd>
          </div>
        </dl>
        <p className="mt-6 text-sm text-text-muted">
          Please save these details. You will use the slug and admin email to log in.
        </p>
        <Link
          to="/login"
          className="mt-6 inline-block text-sm text-brand-blue font-medium hover:underline"
        >
          Sign in to VREVIUM HRIS
        </Link>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <div>
        <h2 className="auth-section-title">Organization Details</h2>
        <div className="space-y-4">
          <div>
            <label
              htmlFor="organizationName"
              className="mb-1.5 block text-sm font-medium text-text-secondary"
            >
              Organization Name <span className="text-red-600">*</span>
            </label>
            <input
              {...register('organizationName')}
              id="organizationName"
              type="text"
              className={fieldClasses(Boolean(errors.organizationName))}
              placeholder="Acme Technologies"
              aria-invalid={errors.organizationName ? true : undefined}
              disabled={isSubmitting}
            />
            {errors.organizationName && (
              <p className="mt-1.5 text-sm text-red-600">{errors.organizationName.message}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="slug"
              className="mb-1.5 block text-sm font-medium text-text-secondary"
            >
              Slug <span className="text-red-600">*</span>
            </label>
            <input
              {...register('slug')}
              id="slug"
              type="text"
              className={fieldClasses(Boolean(errors.slug))}
              placeholder="acme-tech"
              aria-invalid={errors.slug ? true : undefined}
              disabled={isSubmitting}
            />
            {errors.slug && (
              <p className="mt-1.5 text-sm text-red-600">{errors.slug.message}</p>
            )}
            <p className="mt-1.5 text-xs text-text-muted">
              Used in your tenant URL. Letters, numbers, and hyphens only.
            </p>
          </div>

          <div>
            <label
              htmlFor="businessEmail"
              className="mb-1.5 block text-sm font-medium text-text-secondary"
            >
              Business Email <span className="text-red-600">*</span>
            </label>
            <input
              {...register('businessEmail')}
              id="businessEmail"
              type="email"
              className={fieldClasses(Boolean(errors.businessEmail))}
              placeholder="hello@acme.example"
              aria-invalid={errors.businessEmail ? true : undefined}
              disabled={isSubmitting}
            />
            {errors.businessEmail && (
              <p className="mt-1.5 text-sm text-red-600">{errors.businessEmail.message}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="contactPerson"
              className="mb-1.5 block text-sm font-medium text-text-secondary"
            >
              Contact Person <span className="text-red-600">*</span>
            </label>
            <input
              {...register('contactPerson')}
              id="contactPerson"
              type="text"
              className={fieldClasses(Boolean(errors.contactPerson))}
              placeholder="Asha Rao"
              aria-invalid={errors.contactPerson ? true : undefined}
              disabled={isSubmitting}
            />
            {errors.contactPerson && (
              <p className="mt-1.5 text-sm text-red-600">{errors.contactPerson.message}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="contactNumber"
              className="mb-1.5 block text-sm font-medium text-text-secondary"
            >
              Contact Number <span className="text-red-600">*</span>
            </label>
            <input
              {...register('contactNumber')}
              id="contactNumber"
              type="tel"
              className={fieldClasses(Boolean(errors.contactNumber))}
              placeholder="+91 98765 43210"
              aria-invalid={errors.contactNumber ? true : undefined}
              disabled={isSubmitting}
            />
            {errors.contactNumber && (
              <p className="mt-1.5 text-sm text-red-600">{errors.contactNumber.message}</p>
            )}
          </div>
        </div>
      </div>

      <div>
        <h2 className="auth-section-title">Administrator Account</h2>
        <div className="space-y-4">
          <div>
            <label
              htmlFor="adminFullName"
              className="mb-1.5 block text-sm font-medium text-text-secondary"
            >
              Full Name <span className="text-red-600">*</span>
            </label>
            <input
              {...register('adminFullName')}
              id="adminFullName"
              type="text"
              className={fieldClasses(Boolean(errors.adminFullName))}
              placeholder="Asha Rao"
              aria-invalid={errors.adminFullName ? true : undefined}
              disabled={isSubmitting}
            />
            {errors.adminFullName && (
              <p className="mt-1.5 text-sm text-red-600">{errors.adminFullName.message}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="adminEmail"
              className="mb-1.5 block text-sm font-medium text-text-secondary"
            >
              Email <span className="text-red-600">*</span>
            </label>
            <input
              {...register('adminEmail')}
              id="adminEmail"
              type="email"
              className={fieldClasses(Boolean(errors.adminEmail))}
              placeholder="asha@acme.example"
              aria-invalid={errors.adminEmail ? true : undefined}
              disabled={isSubmitting}
            />
            {errors.adminEmail && (
              <p className="mt-1.5 text-sm text-red-600">{errors.adminEmail.message}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="adminPassword"
              className="mb-1.5 block text-sm font-medium text-text-secondary"
            >
              Password <span className="text-red-600">*</span>
            </label>
            <PasswordInput
              {...register('adminPassword')}
              id="adminPassword"
              hasError={Boolean(errors.adminPassword)}
              placeholder="StrongPass#2026"
              aria-invalid={errors.adminPassword ? true : undefined}
              disabled={isSubmitting}
            />
            {errors.adminPassword && (
              <p className="mt-1.5 text-sm text-red-600">{errors.adminPassword.message}</p>
            )}
            <p className="mt-1.5 text-xs text-text-muted">
              Minimum 12 characters with at least one letter, one number, and one symbol.
            </p>
          </div>
        </div>
      </div>

      {mutation.isError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">
            {mutation.error instanceof Error
              ? mutation.error.message
              : 'Registration failed. Please try again.'}
          </p>
        </div>
      )}

      <Button type="submit" variant="gradient" fullWidth loading={isSubmitting} className="py-2.5">
        {isSubmitting ? 'Creating tenant...' : 'Create Tenant'}
      </Button>

      <p className="text-center text-sm text-text-secondary">
        Already have an account?{' '}
        <Link to="/login" className="text-brand-blue font-medium hover:underline">
          Sign in to VREVIUM HRIS
        </Link>
      </p>
    </form>
  )
}
