import { useEffect, useState } from 'react'
import { PageHeader } from '../../components/ui/PageHeader'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { api } from '../../services/api'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import { RequirePermission } from '../../components/RequirePermission'
import { SelectField, TextField } from '../../components/FormFields'
import {
  fetchCities,
  fetchCountries,
  fetchCurrencies,
  fetchDateFormats,
  fetchStates,
  fetchTimezones,
} from '../platform/api'
import type { OrganizationProfile, OrganizationProfileUpdate } from '../../types/org'
import { Card } from '../../components/ui/Card'

const profileSchema = z.object({
  legalName: z.string().max(200, 'Legal name supports up to 200 characters'),
  logoUrl: z.string().max(500, 'Logo URL supports up to 500 characters'),
  website: z.string().max(200, 'Website supports up to 200 characters'),
  businessEmail: z.union([
    z.literal(''),
    z.string().email('Business email must be valid').max(255),
  ]),
  contactNumber: z.string().max(30, 'Contact number supports up to 30 characters'),
  addressLine1: z.string().max(200),
  addressLine2: z.string().max(200),
  city: z.string().max(100),
  state: z.string().max(100),
  pinCode: z.union([
    z.literal(''),
    z.string().regex(/^[1-9][0-9]{5}$/, 'PIN code must be 6 digits and cannot start with 0'),
  ]),
  country: z.union([z.literal(''), z.string().length(2, 'Country must be a two-letter code')]),
  currency: z.union([z.literal(''), z.string().length(3, 'Currency must be a three-letter code')]),
  timezone: z.string().min(1, 'Timezone is required').max(50),
  dateFormat: z.string().min(1, 'Date format is required').max(20),
  weekStart: z.number().min(1, 'Week start must be between 1 and 7').max(7),
  financialYearStartMonth: z
    .number()
    .min(1, 'Financial year start month must be between 1 and 12')
    .max(12),
  defaultWorkingDays: z
    .number()
    .min(1, 'Default working days must be between 1 and 7')
    .max(7),
  employeeCodePrefix: z
    .string()
    .min(1, 'Employee code prefix is required')
    .max(10, 'Employee code prefix supports up to 10 characters')
    .regex(/^[A-Za-z0-9-]+$/, 'Prefix may contain letters, digits and hyphens'),
})

type ProfileFormValues = z.infer<typeof profileSchema>

const emptyProfile: ProfileFormValues = {
  legalName: '',
  logoUrl: '',
  website: '',
  businessEmail: '',
  contactNumber: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
  pinCode: '',
  country: '',
  currency: 'INR',
  timezone: 'Asia/Kolkata',
  dateFormat: 'DD-MM-YYYY',
  weekStart: 1,
  financialYearStartMonth: 4,
  defaultWorkingDays: 5,
  employeeCodePrefix: 'VRE',
}

function toFormValues(profile: OrganizationProfile): ProfileFormValues {
  return {
    legalName: profile.legalName ?? '',
    logoUrl: profile.logoUrl ?? '',
    website: profile.website ?? '',
    businessEmail: profile.businessEmail ?? '',
    contactNumber: profile.contactNumber ?? '',
    addressLine1: profile.addressLine1 ?? '',
    addressLine2: profile.addressLine2 ?? '',
    city: profile.city ?? '',
    state: profile.state ?? '',
    pinCode: profile.pinCode ?? '',
    country: profile.country ?? '',
    currency: profile.currency ?? '',
    timezone: profile.timezone,
    dateFormat: profile.dateFormat,
    weekStart: profile.weekStart,
    financialYearStartMonth: profile.financialYearStartMonth,
    defaultWorkingDays: profile.defaultWorkingDays,
    employeeCodePrefix: profile.employeeCodePrefix,
  }
}

function emptyToUndefined(value: string): string | undefined {
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

export function OrgProfilePage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const canWrite = user?.permissions.includes('ORG_PROFILE_WRITE') ?? false
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const profileQuery = useQuery({
    queryKey: ['org-profile'],
    queryFn: async () => {
      const response = await api.get<OrganizationProfile>('/org/profile')
      return response.data
    },
  })

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    control,
    formState: { errors },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: emptyProfile,
  })

  const countryValue = useWatch({ control, name: 'country' }) ?? ''
  const stateValue = useWatch({ control, name: 'state' }) ?? ''
  const cityValue = useWatch({ control, name: 'city' }) ?? ''
  const timezoneValue = useWatch({ control, name: 'timezone' }) ?? ''
  const currencyValue = useWatch({ control, name: 'currency' }) ?? ''
  const dateFormatValue = useWatch({ control, name: 'dateFormat' }) ?? ''

  useEffect(() => {
    if (profileQuery.data) {
      reset(toFormValues(profileQuery.data))
    }
  }, [profileQuery.data, reset])

  // Phase 11.5: the address and HR-default fields come from the global
  // reference endpoints instead of free-text or hardcoded option lists.
  const selectedCountry = countryValue
  const selectedStateName = stateValue

  const countriesQuery = useQuery({ queryKey: ['reference-countries'], queryFn: fetchCountries })
  const statesQuery = useQuery({
    queryKey: ['reference-states', selectedCountry],
    queryFn: () => fetchStates(selectedCountry),
    enabled: Boolean(selectedCountry),
  })
  const selectedStateId = statesQuery.data?.find((state) => state.name === selectedStateName)?.stateId
  const citiesQuery = useQuery({
    queryKey: ['reference-cities', selectedStateId],
    queryFn: () => fetchCities(selectedStateId ?? ''),
    enabled: Boolean(selectedStateId),
  })
  const currenciesQuery = useQuery({ queryKey: ['reference-currencies'], queryFn: fetchCurrencies })
  const timezonesQuery = useQuery({ queryKey: ['reference-timezones'], queryFn: fetchTimezones })
  const dateFormatsQuery = useQuery({
    queryKey: ['reference-date-formats'],
    queryFn: fetchDateFormats,
  })


  const saveMutation = useMutation({
    mutationFn: async (values: ProfileFormValues) => {
      const payload: OrganizationProfileUpdate = {
        legalName: emptyToUndefined(values.legalName),
        logoUrl: emptyToUndefined(values.logoUrl),
        website: emptyToUndefined(values.website),
        businessEmail: emptyToUndefined(values.businessEmail),
        contactNumber: emptyToUndefined(values.contactNumber),
        addressLine1: emptyToUndefined(values.addressLine1),
        addressLine2: emptyToUndefined(values.addressLine2),
        city: emptyToUndefined(values.city),
        state: emptyToUndefined(values.state),
        pinCode: emptyToUndefined(values.pinCode),
        country: emptyToUndefined(values.country),
        currency: emptyToUndefined(values.currency),
        timezone: values.timezone.trim(),
        dateFormat: values.dateFormat,
        weekStart: values.weekStart,
        financialYearStartMonth: values.financialYearStartMonth,
        defaultWorkingDays: values.defaultWorkingDays,
        employeeCodePrefix: values.employeeCodePrefix.trim(),
      }
      const response = await api.put<OrganizationProfile>('/org/profile', payload)
      return response.data
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['org-profile'], updated)
      reset(toFormValues(updated))
      setSaveError(null)
      setSaved(true)
    },
    onError: (error) => {
      setSaved(false)
      setSaveError(apiErrorMessage(error, 'Unable to save the organization profile.'))
    },
  })

  const onSubmit = handleSubmit((values) => {
    setSaved(false)
    setSaveError(null)
    saveMutation.mutate(values)
  })

  return (
    <RequirePermission permission="ORG_PROFILE_READ">
      <div className="max-w-4xl mx-auto space-y-4">
        <PageHeader title="Organization Profile" description="Company identity, contact details, and HR defaults for this tenant." />

        {!canWrite && (
          <div className="p-3 bg-surface-bg border border-border-default rounded-lg">
            <p className="text-sm text-text-secondary">
              You have read-only access to the organization profile.
            </p>
          </div>
        )}

        {profileQuery.isLoading && (
          <Card className="p-6 text-text-secondary" padded={false}>
            Loading organization profile...
          </Card>
        )}

        {profileQuery.isError && (
          <Card className="p-6" padded={false}>
            <p className="text-red-700 text-sm">Unable to load the organization profile.</p>
            <button
              type="button"
              onClick={() => profileQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              Retry
            </button>
          </Card>
        )}

        {profileQuery.data && (
          <Card as="form"
            onSubmit={onSubmit}
            aria-label="Organization profile"
            className="p-6 space-y-6" padded={false}
          >
            {saved && (
              <div role="status" className="p-3 bg-green-50 border border-green-200 rounded-lg">
                <p className="text-green-800 text-sm">Organization profile saved.</p>
              </div>
            )}
            {saveError && (
              <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg">
                <p className="text-red-800 text-sm">{saveError}</p>
              </div>
            )}

            <section className="space-y-4">
              <h2 className="text-lg font-semibold text-text-primary">Company</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <TextField
                  label="Legal name"
                  maxLength={200}
                  disabled={!canWrite}
                  error={errors.legalName?.message}
                  {...register('legalName')}
                />
                <TextField
                  label="Website"
                  maxLength={200}
                  disabled={!canWrite}
                  error={errors.website?.message}
                  {...register('website')}
                />
                <TextField
                  label="Business email"
                  type="email"
                  maxLength={255}
                  disabled={!canWrite}
                  error={errors.businessEmail?.message}
                  {...register('businessEmail')}
                />
                <TextField
                  label="Contact number"
                  maxLength={30}
                  disabled={!canWrite}
                  error={errors.contactNumber?.message}
                  {...register('contactNumber')}
                />
                <TextField
                  label="Logo URL"
                  maxLength={500}
                  disabled={!canWrite}
                  error={errors.logoUrl?.message}
                  {...register('logoUrl')}
                />
              </div>
            </section>

            <section className="space-y-4">
              <h2 className="text-lg font-semibold text-text-primary">Address</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <TextField
                  label="Address line 1"
                  maxLength={200}
                  disabled={!canWrite}
                  error={errors.addressLine1?.message}
                  {...register('addressLine1')}
                />
                <TextField
                  label="Address line 2"
                  maxLength={200}
                  disabled={!canWrite}
                  error={errors.addressLine2?.message}
                  {...register('addressLine2')}
                />
                <SelectField
                  label="Country"
                  name="country"
                  value={countryValue ?? ''}
                  placeholder="Select a country"
                  disabled={!canWrite}
                  error={errors.country?.message}
                  options={(countriesQuery.data ?? []).map((country) => ({
                    value: country.isoCode,
                    label: country.name,
                  }))}
                  onChange={(value) => {
                    setValue('country', value, { shouldDirty: true })
                    setValue('state', '')
                    setValue('city', '')
                  }}
                />
                <SelectField
                  label="State"
                  name="state"
                  value={stateValue ?? ''}
                  placeholder="Select a state"
                  disabled={!canWrite || !selectedCountry}
                  error={errors.state?.message}
                  options={(statesQuery.data ?? []).map((state) => ({
                    value: state.name,
                    label: state.name,
                  }))}
                  onChange={(value) => {
                    setValue('state', value, { shouldDirty: true })
                    setValue('city', '')
                  }}
                />
                <SelectField
                  label="City"
                  name="city"
                  value={cityValue ?? ''}
                  placeholder="Select a city"
                  disabled={!canWrite || !selectedStateId}
                  error={errors.city?.message}
                  options={(citiesQuery.data ?? []).map((city) => ({
                    value: city.name,
                    label: city.pinCode ? `${city.name} (${city.pinCode})` : city.name,
                  }))}
                  onChange={(value) => setValue('city', value, { shouldDirty: true })}
                />
                <TextField
                  label="PIN code"
                  maxLength={6}
                  disabled={!canWrite}
                  error={errors.pinCode?.message}
                  {...register('pinCode')}
                />
              </div>
            </section>

            <section className="space-y-4">
              <h2 className="text-lg font-semibold text-text-primary">HR Defaults</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <SelectField
                  label="Timezone"
                  name="timezone"
                  value={timezoneValue ?? ''}
                  disabled={!canWrite}
                  error={errors.timezone?.message}
                  options={(timezonesQuery.data ?? []).map((zone) => ({
                    value: zone.zoneName,
                    label: `${zone.displayName} (${zone.utcOffset})`,
                  }))}
                  onChange={(value) => setValue('timezone', value, { shouldDirty: true })}
                />
                <SelectField
                  label="Currency"
                  name="currency"
                  value={currencyValue ?? ''}
                  disabled={!canWrite}
                  error={errors.currency?.message}
                  options={(currenciesQuery.data ?? []).map((currency) => ({
                    value: currency.isoCode,
                    label: `${currency.name} (${currency.isoCode})`,
                  }))}
                  onChange={(value) => setValue('currency', value, { shouldDirty: true })}
                />
                <SelectField
                  label="Date format"
                  name="dateFormat"
                  value={dateFormatValue ?? ''}
                  disabled={!canWrite}
                  error={errors.dateFormat?.message}
                  options={(dateFormatsQuery.data ?? []).map((format) => ({
                    value: format.code,
                    label: `${format.code} (e.g. ${format.example})`,
                  }))}
                  onChange={(value) => setValue('dateFormat', value, { shouldDirty: true })}
                />
                <label className="block text-sm font-medium text-text-secondary">
                  Week starts on
                  <select
                    disabled={!canWrite}
                    className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary shadow-sm disabled:bg-surface-bg disabled:text-text-muted"
                    {...register('weekStart', { valueAsNumber: true })}
                  >
                    <option value={1}>Monday</option>
                    <option value={2}>Tuesday</option>
                    <option value={3}>Wednesday</option>
                    <option value={4}>Thursday</option>
                    <option value={5}>Friday</option>
                    <option value={6}>Saturday</option>
                    <option value={7}>Sunday</option>
                  </select>
                  {errors.weekStart?.message && (
                    <p className="mt-1 text-xs text-red-600">{errors.weekStart.message}</p>
                  )}
                </label>
                <TextField
                  label="Financial year start month"
                  type="number"
                  min={1}
                  max={12}
                  disabled={!canWrite}
                  error={errors.financialYearStartMonth?.message}
                  {...register('financialYearStartMonth', { valueAsNumber: true })}
                />
                <TextField
                  label="Default working days per week"
                  type="number"
                  min={1}
                  max={7}
                  disabled={!canWrite}
                  error={errors.defaultWorkingDays?.message}
                  {...register('defaultWorkingDays', { valueAsNumber: true })}
                />
                <TextField
                  label="Employee code prefix"
                  maxLength={10}
                  hint="Used for generated codes, for example VRE-0001"
                  disabled={!canWrite}
                  error={errors.employeeCodePrefix?.message}
                  {...register('employeeCodePrefix')}
                />
              </div>
            </section>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-text-muted border-t border-border-default pt-4">
              <div>
                <dt>Profile ID</dt>
                <dd className="font-mono break-all">
                  {profileQuery.data.organizationProfileId}
                </dd>
              </div>
              <div>
                <dt>Tenant ID</dt>
                <dd className="font-mono break-all">{profileQuery.data.tenantId}</dd>
              </div>
            </dl>

            {canWrite && (
              <div className="flex justify-end border-t border-border-default pt-4">
                <button
                  type="submit"
                  disabled={saveMutation.isPending}
                  className="px-4 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90 disabled:opacity-50"
                >
                  {saveMutation.isPending ? 'Saving...' : 'Save profile'}
                </button>
              </div>
            )}
          </Card>
        )}
      </div>
    </RequirePermission>
  )
}
