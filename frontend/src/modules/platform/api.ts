import { api } from '../../services/api'

/** Global reference data returned by the Phase 11 platform endpoints. */
export interface Country {
  countryId: string
  isoCode: string
  iso3Code: string
  name: string
  isDefault: boolean
  active: boolean
}

export interface StateRow {
  stateId: string
  countryId: string
  countryCode: string
  code: string
  name: string
  stateType: string
  active: boolean
}

export interface CityRow {
  cityId: string
  stateId: string
  stateName: string
  name: string
  pinCode: string | null
  active: boolean
}

/** Uniform shape of the coded global masters. */
export interface MasterRow {
  id: string
  code: string
  name: string
  description: string | null
  active: boolean
}

export interface CurrencyOption {
  isoCode: string
  name: string
  symbol: string | null
  decimalDigits: number
  isDefault: boolean
}

export interface TimezoneOption {
  zoneName: string
  displayName: string
  utcOffset: string
  dst: boolean
  isDefault: boolean
}

export interface DateFormatOption {
  code: string
  pattern: string
  example: string
  isDefault: boolean
}

export interface PlanFeature {
  featureCode: string
  name: string
  limitValue: number | null
  unlimited: boolean
}

export interface SubscriptionPlan {
  planId: string
  code: string
  name: string
  description: string | null
  monthlyPrice: number
  annualPrice: number
  currencyCode: string
  trialDays: number
  publicPlan: boolean
  sortOrder: number
  active: boolean
  features: PlanFeature[]
}

export interface Feature {
  featureId: string
  featureCode: string
  name: string
  description: string | null
  defaultLimit: number | null
  metered: boolean
  sortOrder: number
  active: boolean
}

export interface UsageMeter {
  featureCode: string
  name: string
  currentValue: number
  limitValue: number | null
  remaining: number | null
  unlimited: boolean
  periodStart: string | null
  periodEnd: string | null
}

export interface TenantSubscription {
  subscriptionId: string
  tenantId: string
  planCode: string
  planName: string
  status: 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'CANCELLED'
  currentPeriodStart: string
  currentPeriodEnd: string
  trialEndsAt: string | null
  trialDaysRemaining: number
  usage: UsageMeter[]
}

export interface PageResponse<T> {
  content: T[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

export async function fetchCountries(): Promise<Country[]> {
  const response = await api.get<PageResponse<Country>>('/platform/countries', {
    params: { page: 0, size: 300 },
  })
  return response.data.content
}

export async function fetchStates(countryCode: string): Promise<StateRow[]> {
  const response = await api.get<StateRow[]>('/platform/states', {
    params: countryCode ? { countryCode } : undefined,
  })
  return response.data
}

export async function fetchCities(stateId: string): Promise<CityRow[]> {
  const response = await api.get<CityRow[]>('/platform/cities', { params: { stateId } })
  return response.data
}

export async function fetchCurrencies(): Promise<CurrencyOption[]> {
  const response = await api.get<CurrencyOption[]>('/platform/currencies')
  return response.data
}

export async function fetchTimezones(): Promise<TimezoneOption[]> {
  const response = await api.get<TimezoneOption[]>('/platform/timezones')
  return response.data
}

export async function fetchDateFormats(): Promise<DateFormatOption[]> {
  const response = await api.get<DateFormatOption[]>('/platform/date-formats')
  return response.data
}

export async function fetchMasterRows(path: string): Promise<MasterRow[]> {
  const response = await api.get<MasterRow[]>(`/platform/${path}`)
  return response.data
}

export async function fetchPlans(): Promise<SubscriptionPlan[]> {
  const response = await api.get<SubscriptionPlan[]>('/platform/subscription-plans')
  return response.data
}

export async function fetchFeatures(): Promise<Feature[]> {
  const response = await api.get<Feature[]>('/platform/features')
  return response.data
}

export async function fetchTenantSubscription(): Promise<TenantSubscription> {
  const response = await api.get<TenantSubscription>('/tenant/subscription')
  return response.data
}
