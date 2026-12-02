import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation } from '@tanstack/react-query'
import { api } from '../../services/api'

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
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-green-600 text-xl font-bold text-white">
          ✓
        </div>
        <h2 className="text-2xl font-bold text-gray-900 mb-2">Registration Successful!</h2>
        <p className="text-gray-600 mb-4">
          Your tenant has been created successfully.
        </p>
        <dl className="text-left text-sm text-gray-600 space-y-2 max-w-xs mx-auto">
          <div className="flex justify-between">
            <dt className="font-medium">Tenant ID:</dt>
            <dd className="font-mono text-xs break-all">{mutation.data.tenantId}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="font-medium">Slug:</dt>
            <dd>{mutation.data.slug}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="font-medium">Admin Email:</dt>
            <dd>{mutation.data.tenantAdminEmail}</dd>
          </div>
        </dl>
        <p className="text-gray-500 text-sm mt-6">
          Please save these details. You will use the slug and admin email to log in.
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <div className="border-b border-gray-200 pb-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Organization Details</h2>
        <div className="space-y-4">
          <div>
            <label htmlFor="organizationName" className="block text-sm font-medium text-gray-700 mb-1">
              Organization Name *
            </label>
            <input
              {...register('organizationName')}
              id="organizationName"
              type="text"
              className={`w-full px-3 py-2 border rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 ${
                errors.organizationName ? 'border-red-500' : 'border-gray-300'
              }`}
              placeholder="Acme Technologies"
              disabled={isSubmitting}
            />
            {errors.organizationName && (
              <p className="mt-1 text-sm text-red-600">{errors.organizationName.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="slug" className="block text-sm font-medium text-gray-700 mb-1">
              Slug *
            </label>
            <input
              {...register('slug')}
              id="slug"
              type="text"
              className={`w-full px-3 py-2 border rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 ${
                errors.slug ? 'border-red-500' : 'border-gray-300'
              }`}
              placeholder="acme-tech"
              disabled={isSubmitting}
            />
            {errors.slug && (
              <p className="mt-1 text-sm text-red-600">{errors.slug.message}</p>
            )}
            <p className="mt-1 text-xs text-gray-500">
              Used in your tenant URL. Letters, numbers, and hyphens only.
            </p>
          </div>

          <div>
            <label htmlFor="businessEmail" className="block text-sm font-medium text-gray-700 mb-1">
              Business Email *
            </label>
            <input
              {...register('businessEmail')}
              id="businessEmail"
              type="email"
              className={`w-full px-3 py-2 border rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 ${
                errors.businessEmail ? 'border-red-500' : 'border-gray-300'
              }`}
              placeholder="hello@acme.example"
              disabled={isSubmitting}
            />
            {errors.businessEmail && (
              <p className="mt-1 text-sm text-red-600">{errors.businessEmail.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="contactPerson" className="block text-sm font-medium text-gray-700 mb-1">
              Contact Person *
            </label>
            <input
              {...register('contactPerson')}
              id="contactPerson"
              type="text"
              className={`w-full px-3 py-2 border rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 ${
                errors.contactPerson ? 'border-red-500' : 'border-gray-300'
              }`}
              placeholder="Asha Rao"
              disabled={isSubmitting}
            />
            {errors.contactPerson && (
              <p className="mt-1 text-sm text-red-600">{errors.contactPerson.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="contactNumber" className="block text-sm font-medium text-gray-700 mb-1">
              Contact Number *
            </label>
            <input
              {...register('contactNumber')}
              id="contactNumber"
              type="tel"
              className={`w-full px-3 py-2 border rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 ${
                errors.contactNumber ? 'border-red-500' : 'border-gray-300'
              }`}
              placeholder="+91 98765 43210"
              disabled={isSubmitting}
            />
            {errors.contactNumber && (
              <p className="mt-1 text-sm text-red-600">{errors.contactNumber.message}</p>
            )}
          </div>
        </div>
      </div>

      <div className="border-b border-gray-200 pb-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Administrator Account</h2>
        <div className="space-y-4">
          <div>
            <label htmlFor="adminFullName" className="block text-sm font-medium text-gray-700 mb-1">
              Full Name *
            </label>
            <input
              {...register('adminFullName')}
              id="adminFullName"
              type="text"
              className={`w-full px-3 py-2 border rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 ${
                errors.adminFullName ? 'border-red-500' : 'border-gray-300'
              }`}
              placeholder="Asha Rao"
              disabled={isSubmitting}
            />
            {errors.adminFullName && (
              <p className="mt-1 text-sm text-red-600">{errors.adminFullName.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="adminEmail" className="block text-sm font-medium text-gray-700 mb-1">
              Email *
            </label>
            <input
              {...register('adminEmail')}
              id="adminEmail"
              type="email"
              className={`w-full px-3 py-2 border rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 ${
                errors.adminEmail ? 'border-red-500' : 'border-gray-300'
              }`}
              placeholder="asha@acme.example"
              disabled={isSubmitting}
            />
            {errors.adminEmail && (
              <p className="mt-1 text-sm text-red-600">{errors.adminEmail.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="adminPassword" className="block text-sm font-medium text-gray-700 mb-1">
              Password *
            </label>
            <input
              {...register('adminPassword')}
              id="adminPassword"
              type="password"
              className={`w-full px-3 py-2 border rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 ${
                errors.adminPassword ? 'border-red-500' : 'border-gray-300'
              }`}
              placeholder="StrongPass#2026"
              disabled={isSubmitting}
            />
            {errors.adminPassword && (
              <p className="mt-1 text-sm text-red-600">{errors.adminPassword.message}</p>
            )}
            <p className="mt-1 text-xs text-gray-500">
              Minimum 12 characters with at least one letter, one number, and one symbol.
            </p>
          </div>
        </div>
      </div>

      {mutation.isError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-md">
          <p className="text-red-800 text-sm">
            {mutation.error instanceof Error
              ? mutation.error.message
              : 'Registration failed. Please try again.'}
          </p>
        </div>
      )}

      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full py-3 px-4 bg-primary-600 text-white font-medium rounded-md hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isSubmitting ? (
          <span className="flex items-center justify-center gap-2">
            <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
                fill="none"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
            Creating tenant...
          </span>
        ) : (
          'Create Tenant'
        )}
      </button>
    </form>
  )
}