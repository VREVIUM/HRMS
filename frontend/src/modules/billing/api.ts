import { api } from '../../services/api'

export interface BillingConfig {
  livePaymentsEnabled: boolean
  razorpayConfigured: boolean
  webhookConfigured: boolean
  gatewayMode: 'RAZORPAY' | 'SIMULATED' | 'NONE'
  simulationEnabled: boolean
  testMode: boolean
  taxEnabled: boolean
  gstRatePercent: number
  sacCode: string
  supplierLegalName: string
  supplierAddress: string
  supplierState: string
  supplierGstin: string
  invoicePrefix: string
  settingsConfirmed: boolean
}

export interface BillingProfile {
  billingProfileId: string
  tenantId: string
  legalName: string
  address: string
  state: string
  gstin: string | null
  updatedAt: string
}

export interface BillingProfileInput {
  legalName: string
  address: string
  state: string
  gstin?: string
}

export interface BillingQuote {
  planCode: string
  planName: string
  billingCycle: 'MONTHLY' | 'ANNUAL'
  orderKind: 'NEW' | 'RENEWAL' | 'UPGRADE' | 'DOWNGRADE'
  downgradeScheduled: boolean
  effectiveDate: string | null
  periodStart: string
  periodEnd: string
  baseAmountPaise: number
  prorationCreditPaise: number
  taxablePaise: number
  taxRateBp: number
  cgstPaise: number
  sgstPaise: number
  igstPaise: number
  totalPaise: number
  taxApplied: boolean
  interState: boolean
  documentTitle: string
  currency: string
  livePaymentsEnabled: boolean
  razorpayConfigured: boolean
  gatewayMode: 'RAZORPAY' | 'SIMULATED' | 'NONE'
  testMode: boolean
}

export interface BillingOrder {
  orderId: string | null
  tenantId: string
  planCode: string
  planName: string
  billingCycle: 'MONTHLY' | 'ANNUAL'
  orderKind: string
  periodStart: string | null
  periodEnd: string | null
  baseAmountPaise: number
  prorationCreditPaise: number
  taxablePaise: number
  taxRateBp: number
  cgstPaise: number
  sgstPaise: number
  igstPaise: number
  totalPaise: number
  taxApplied: boolean
  currency: string
  orderStatus: string
  gateway: 'RAZORPAY' | 'SIMULATED' | 'OFFLINE' | 'NONE'
  gatewayOrderId: string | null
  razorpayKeyId: string | null
  downgradeScheduled: boolean
  effectiveDate: string | null
  createdAt: string
  testMode: boolean
}

export interface BillingPayment {
  paymentId: string
  tenantId: string
  orderId: string
  amountPaise: number
  tdsPaise: number
  grossPaise: number
  refundedPaise: number
  currency: string
  paymentStatus: 'CAPTURED' | 'PARTIALLY_REFUNDED' | 'REFUNDED' | 'FAILED'
  gateway: string
  gatewayPaymentId: string | null
  paymentReference: string | null
  paymentDate: string | null
  paidAt: string
  notes: string | null
}

export interface BillingInvoice {
  invoiceId: string
  tenantId: string
  orderId: string
  paymentId: string
  invoiceNumber: string
  financialYear: string
  documentTitle: string
  invoiceDate: string
  supplierLegalName: string
  supplierAddress: string
  supplierState: string
  supplierGstin: string | null
  recipientLegalName: string
  recipientAddress: string
  recipientState: string
  recipientGstin: string | null
  placeOfSupplyState: string
  sacCode: string | null
  planCode: string
  planName: string
  billingCycle: string
  periodStart: string
  periodEnd: string
  baseAmountPaise: number
  prorationCreditPaise: number
  taxablePaise: number
  taxRateBp: number
  cgstPaise: number
  sgstPaise: number
  igstPaise: number
  totalPaise: number
  currency: string
  taxApplied: boolean
  authorisedSignatory: string
  createdAt: string
  testMode: boolean
}

export interface BillingCreditNote {
  creditNoteId: string
  tenantId: string
  invoiceId: string
  paymentId: string
  creditNoteNumber: string
  financialYear: string
  creditNoteDate: string
  reason: string
  amountPaise: number
  taxableReversalPaise: number
  cgstPaise: number
  sgstPaise: number
  igstPaise: number
  totalPaise: number
  currency: string
  createdAt: string
  testMode: boolean
}

export interface PaymentResult {
  payment: BillingPayment
  invoice: BillingInvoice
  activated: boolean
  subscriptionStatus: string
  planCode: string
}

export interface OverdueTenant {
  tenantId: string
  tenantName: string
  tenantSlug: string
  planCode: string
  status: string
  periodEnd: string
  daysOverdue: number
  locked: boolean
}

export interface PlatformBillingSummary {
  generatedAt: string
  tenantCount: number
  trialCount: number
  activeCount: number
  pastDueCount: number
  mrr: number
  currency: string
  distribution?: Record<string, number>
}

export interface OfflinePaymentInput {
  tenantId: string
  planCode: string
  billingCycle: 'MONTHLY' | 'ANNUAL'
  reference: string
  paidOn: string
  amountPaise?: number
  tdsPaise?: number
  notes?: string
}

export interface RefundInput {
  paymentId: string
  amountPaise: number
  reason: string
}

export interface ComplianceSignoff {
  signoffId: string
  reviewerName: string
  organisation: string
  reviewDate: string
  versionReviewed: string
  wordingHash: string
  documentFilename: string
  documentContentType: string
  documentSha256: string
  createdBy: string
  createdAt: string
  matchesCurrentWording: boolean
}

export interface ComplianceReviewStatus {
  status: 'NO_SIGNOFF' | 'SIGNED_CURRENT' | 'PENDING_REVIEW'
  currentWordingHash: string
  latestSignoff: ComplianceSignoff | null
  signoffs: ComplianceSignoff[]
}

export interface SignoffInput {
  reviewerName: string
  organisation: string
  reviewDate: string
  versionReviewed: string
  document: File
}

/** Formats integer paise as Indian rupees, for example 149900 -> ₹1,499.00. */
export function formatPaise(paise: number, currency = 'INR'): string {
  const value = Number(paise ?? 0) / 100
  const formatted = value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `${currency === 'INR' ? '₹' : currency + ' '}${formatted}`
}

export function formatBillingDate(value: string | null | undefined): string {
  if (!value) {
    return '—'
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }
  return date.toLocaleDateString('en-IN')
}

export async function fetchBillingConfig(): Promise<BillingConfig> {
  return (await api.get<BillingConfig>('/tenant/billing/config')).data
}

export async function fetchBillingProfile(): Promise<BillingProfile | null> {
  const response = await api.get<BillingProfile | ''>('/tenant/billing/profile')
  return response.data && typeof response.data === 'object' ? response.data : null
}

export async function saveBillingProfile(input: BillingProfileInput): Promise<BillingProfile> {
  const body: BillingProfileInput = {
    legalName: input.legalName.trim(),
    address: input.address.trim(),
    state: input.state.trim(),
  }
  if (input.gstin?.trim()) {
    body.gstin = input.gstin.trim().toUpperCase()
  }
  return (await api.put<BillingProfile>('/tenant/billing/profile', body)).data
}

export async function fetchBillingQuote(
  planCode: string,
  billingCycle: 'MONTHLY' | 'ANNUAL',
): Promise<BillingQuote> {
  return (
    await api.post<BillingQuote>('/tenant/billing/quote', { planCode, billingCycle })
  ).data
}

export async function createBillingOrder(
  planCode: string,
  billingCycle: 'MONTHLY' | 'ANNUAL',
): Promise<BillingOrder> {
  return (
    await api.post<BillingOrder>('/tenant/billing/orders', { planCode, billingCycle })
  ).data
}

export async function simulateBillingOrder(orderId: string): Promise<PaymentResult> {
  return (await api.post<PaymentResult>(`/tenant/billing/orders/${orderId}/simulate`)).data
}

export async function verifyBillingPayment(
  orderId: string,
  payload: {
    razorpayPaymentId: string
    razorpaySignature: string
    razorpayOrderId?: string
  },
): Promise<PaymentResult> {
  return (await api.post<PaymentResult>(`/tenant/billing/orders/${orderId}/verify`, payload)).data
}

export async function fetchTenantPayments(): Promise<BillingPayment[]> {
  return (await api.get<BillingPayment[]>('/tenant/billing/payments')).data
}

export async function fetchTenantInvoices(): Promise<BillingInvoice[]> {
  return (await api.get<BillingInvoice[]>('/tenant/billing/invoices')).data
}

export async function fetchTenantCreditNotes(): Promise<BillingCreditNote[]> {
  return (await api.get<BillingCreditNote[]>('/tenant/billing/credit-notes')).data
}

export async function downloadTenantInvoicePdf(invoice: BillingInvoice): Promise<void> {
  const response = await api.get<Blob>(`/tenant/billing/invoices/${invoice.invoiceId}/pdf`, {
    responseType: 'blob',
  })
  triggerDownload(response.data, `invoice-${invoice.invoiceNumber}.pdf`)
}

export function triggerDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(objectUrl)
}

export async function fetchPlatformBillingSummary(): Promise<PlatformBillingSummary> {
  return (await api.get<PlatformBillingSummary>('/platform/billing/summary')).data
}

export async function fetchPlatformPayments(tenantId?: string): Promise<BillingPayment[]> {
  return (
    await api.get<BillingPayment[]>('/platform/billing/payments', {
      params: tenantId ? { tenantId } : undefined,
    })
  ).data
}

export async function fetchPlatformInvoices(tenantId?: string): Promise<BillingInvoice[]> {
  return (
    await api.get<BillingInvoice[]>('/platform/billing/invoices', {
      params: tenantId ? { tenantId } : undefined,
    })
  ).data
}

export async function fetchOverdueTenants(): Promise<OverdueTenant[]> {
  return (await api.get<OverdueTenant[]>('/platform/billing/overdue')).data
}

export async function recordOfflinePayment(
  input: OfflinePaymentInput,
  stepUpToken: string,
): Promise<PaymentResult> {
  const body: Record<string, unknown> = {
    tenantId: input.tenantId,
    planCode: input.planCode.trim().toUpperCase(),
    billingCycle: input.billingCycle,
    reference: input.reference.trim(),
    paidOn: input.paidOn,
    notes: input.notes?.trim() ? input.notes.trim() : undefined,
  }
  if (input.amountPaise !== undefined && !Number.isNaN(input.amountPaise)) {
    body.amountPaise = input.amountPaise
  }
  if (input.tdsPaise !== undefined && !Number.isNaN(input.tdsPaise)) {
    body.tdsPaise = input.tdsPaise
  }
  return (
    await api.post<PaymentResult>('/platform/billing/offline-payments', body, {
      headers: { 'X-Step-Up-Token': stepUpToken },
    })
  ).data
}

export async function refundPlatformPayment(
  input: RefundInput,
  stepUpToken: string,
): Promise<{ payment: BillingPayment; creditNote: BillingCreditNote }> {
  return (
    await api.post('/platform/billing/refunds', input, {
      headers: { 'X-Step-Up-Token': stepUpToken },
    })
  ).data
}

export async function exportGstRegister(): Promise<Blob> {
  const response = await api.get<Blob>('/platform/billing/gst-register', { responseType: 'blob' })
  return response.data
}

export async function reconcileBilling(): Promise<{
  razorpayConfigured: boolean
  checked: number
  activated: number
  failed: number
  message: string
}> {
  return (await api.post('/platform/billing/reconcile', {})).data
}

export async function fetchComplianceReviewStatus(): Promise<ComplianceReviewStatus> {
  return (await api.get<ComplianceReviewStatus>('/platform/compliance/reviews/status')).data
}

export async function uploadComplianceSignoff(
  input: SignoffInput,
  stepUpToken: string,
): Promise<ComplianceSignoff> {
  const form = new FormData()
  form.append('reviewerName', input.reviewerName.trim())
  form.append('organisation', input.organisation.trim())
  form.append('reviewDate', input.reviewDate)
  form.append('versionReviewed', input.versionReviewed.trim())
  form.append('document', input.document)
  return (
    await api.post<ComplianceSignoff>('/platform/compliance/reviews', form, {
      headers: { 'X-Step-Up-Token': stepUpToken, 'Content-Type': 'multipart/form-data' },
    })
  ).data
}

export async function downloadComplianceDocument(signoff: ComplianceSignoff): Promise<void> {
  const response = await api.get<Blob>(
    `/platform/compliance/reviews/${signoff.signoffId}/document`,
    { responseType: 'blob' },
  )
  triggerDownload(response.data, signoff.documentFilename)
}
