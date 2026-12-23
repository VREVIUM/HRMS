import { api } from '../../services/api'

export interface PrivacyNotice {
  noticeId: string
  version: string
  title: string
  content: string
  purposeSummary: string
  effectiveFrom: string
  publishedAt: string
  tenantSpecific: boolean
  current: boolean
  accepted: boolean
  optionalSensitiveWithdrawn: boolean
}

export interface PrivacyConsentRecord {
  consentId: string
  noticeId: string
  noticeVersion: string
  purpose: string
  action: 'ACCEPTED' | 'WITHDRAWN'
  recordedAt: string
  ipAddress: string | null
  userAgent: string | null
}

export interface PrivacyCatalog {
  platformDefaultVersion: string | null
  effectiveVersion: string
  tenantOverride: boolean
  notices: PrivacyNotice[]
}

export interface PublishPrivacyNoticeInput {
  version: string
  title: string
  content: string
  purposeSummary: string
  effectiveFrom?: string
}

export async function fetchCurrentPrivacyNotice(): Promise<PrivacyNotice> {
  const response = await api.get<PrivacyNotice>('/privacy/notice')
  return response.data
}

export async function acceptCurrentPrivacyNotice(): Promise<PrivacyNotice> {
  const response = await api.post<PrivacyNotice>('/privacy/notice/accept')
  return response.data
}

export async function withdrawOptionalConsent(): Promise<PrivacyConsentRecord> {
  const response = await api.post<PrivacyConsentRecord>('/privacy/consent/withdraw', {
    purpose: 'OPTIONAL_SENSITIVE_DATA',
  })
  return response.data
}

export async function fetchConsentHistory(): Promise<PrivacyConsentRecord[]> {
  const response = await api.get<PrivacyConsentRecord[]>('/privacy/consent/history')
  return response.data
}

export async function fetchPrivacyCatalog(): Promise<PrivacyCatalog> {
  const response = await api.get<PrivacyCatalog>('/privacy/notices')
  return response.data
}

export async function publishPrivacyNotice(
  input: PublishPrivacyNoticeInput,
): Promise<PrivacyNotice> {
  const response = await api.post<PrivacyNotice>('/privacy/notices', input)
  return response.data
}
