import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PageHeader } from '../../components/ui/PageHeader'
import { Card } from '../../components/ui/Card'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { useToast } from '../../components/ui/toastContext'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import { fetchSubscriptionStatus, fetchTenantPlans } from '../platform/api'
import {
  createBillingOrder,
  downloadTenantInvoicePdf,
  fetchBillingConfig,
  fetchBillingProfile,
  fetchBillingQuote,
  fetchTenantCreditNotes,
  fetchTenantInvoices,
  fetchTenantPayments,
  formatBillingDate,
  formatPaise,
  saveBillingProfile,
  simulateBillingOrder,
  verifyBillingPayment,
  type BillingConfig,
  type BillingOrder,
  type BillingProfile,
  type BillingProfileInput,
  type BillingQuote,
  type PaymentResult,
} from './api'

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void }
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') {
    return Promise.resolve(false)
  }
  if (window.Razorpay) {
    return Promise.resolve(true)
  }
  return new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.body.appendChild(script)
  })
}

function paymentSetupMessage(config: BillingConfig): string {
  if (config.gatewayMode === 'NONE') {
    if (!config.razorpayConfigured) {
      return 'Payment gateway keys are missing. Online payment is unavailable. Pay by bank transfer; the platform owner records the offline payment in Billing.'
    }
    return 'Online payment is unavailable right now. Pay by bank transfer; the platform owner records the offline payment in Billing.'
  }
  if (config.gatewayMode === 'SIMULATED') {
    return 'Simulated payments are enabled for this local/test environment. No real money is charged.'
  }
  if (config.testMode) {
    return 'Test mode: Razorpay Checkout uses test keys. Payments and invoices are marked TEST and are not real.'
  }
  return 'Live payments are enabled through Razorpay Checkout.'
}

interface BillingProfileFormProps {
  profile: BillingProfile | null
  pending: boolean
  onSave: (input: BillingProfileInput) => void
}

function BillingProfileForm({ profile, pending, onSave }: BillingProfileFormProps) {
  const [legalName, setLegalName] = useState(profile?.legalName ?? '')
  const [address, setAddress] = useState(profile?.address ?? '')
  const [state, setState] = useState(profile?.state ?? '')
  const [gstin, setGstin] = useState(profile?.gstin ?? '')

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium text-text-secondary">
          Legal name
          <input
            aria-label="Billing legal name"
            value={legalName}
            onChange={(event) => setLegalName(event.target.value)}
            className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm"
          />
        </label>
        <label className="text-sm font-medium text-text-secondary">
          State (place of supply)
          <input
            aria-label="Billing state"
            value={state}
            onChange={(event) => setState(event.target.value)}
            className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm"
          />
        </label>
        <label className="text-sm font-medium text-text-secondary sm:col-span-2">
          Address
          <textarea
            aria-label="Billing address"
            value={address}
            rows={2}
            onChange={(event) => setAddress(event.target.value)}
            className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm"
          />
        </label>
        <label className="text-sm font-medium text-text-secondary">
          GSTIN (optional)
          <input
            aria-label="Billing GSTIN"
            value={gstin}
            maxLength={15}
            onChange={(event) => setGstin(event.target.value.toUpperCase())}
            className="mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm uppercase"
          />
        </label>
      </div>
      <Button
        loading={pending}
        disabled={!legalName.trim() || !address.trim() || !state.trim()}
        onClick={() =>
          onSave({
            legalName,
            address,
            state,
            gstin: gstin.trim() ? gstin : undefined,
          })}
      >
        Save billing profile
      </Button>
    </>
  )
}

/**
 * Part A tenant billing screen: current plan and renewal date, billing profile,
 * pay/renew/change plan, payment history, invoices and credit notes. The
 * backend allows this route while a tenant is locked so the tenant can pay.
 */
export function TenantBillingPage() {
  const { user } = useAuth()
  const { push } = useToast()
  const queryClient = useQueryClient()
  const canManage = user?.permissions.includes('TENANT_SETTINGS_MANAGE') ?? false

  const statusQuery = useQuery({
    queryKey: ['tenant-subscription-status'],
    queryFn: fetchSubscriptionStatus,
    enabled: canManage,
    retry: false,
  })
  const configQuery = useQuery({
    queryKey: ['tenant-billing-config'],
    queryFn: fetchBillingConfig,
    enabled: canManage,
    retry: false,
  })
  const profileQuery = useQuery({
    queryKey: ['tenant-billing-profile'],
    queryFn: fetchBillingProfile,
    enabled: canManage,
    retry: false,
  })
  const plansQuery = useQuery({
    queryKey: ['tenant-billing-plans'],
    queryFn: fetchTenantPlans,
    enabled: canManage,
    retry: false,
  })
  const paymentsQuery = useQuery({
    queryKey: ['tenant-billing-payments'],
    queryFn: fetchTenantPayments,
    enabled: canManage,
    retry: false,
  })
  const invoicesQuery = useQuery({
    queryKey: ['tenant-billing-invoices'],
    queryFn: fetchTenantInvoices,
    enabled: canManage,
    retry: false,
  })
  const creditsQuery = useQuery({
    queryKey: ['tenant-billing-credit-notes'],
    queryFn: fetchTenantCreditNotes,
    enabled: canManage,
    retry: false,
  })

  const [planCode, setPlanCode] = useState('')
  const [billingCycle, setBillingCycle] = useState<'MONTHLY' | 'ANNUAL'>('MONTHLY')
  const [quote, setQuote] = useState<BillingQuote | null>(null)
  const [lastResult, setLastResult] = useState<PaymentResult | null>(null)

  const invalidateBilling = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['tenant-subscription-status'] }),
      queryClient.invalidateQueries({ queryKey: ['tenant-subscription'] }),
      queryClient.invalidateQueries({ queryKey: ['tenant-billing-payments'] }),
      queryClient.invalidateQueries({ queryKey: ['tenant-billing-invoices'] }),
      queryClient.invalidateQueries({ queryKey: ['tenant-billing-credit-notes'] }),
    ])
  }

  const profileMutation = useMutation({
    mutationFn: saveBillingProfile,
    onSuccess: async () => {
      push({ tone: 'success', title: 'Billing profile saved.' })
      await queryClient.invalidateQueries({ queryKey: ['tenant-billing-profile'] })
      setQuote(null)
    },
    onError: (error) =>
      push({
        tone: 'error',
        title: 'Unable to save the billing profile',
        description: apiErrorMessage(error, 'Check the billing profile details.'),
      }),
  })

  const quoteMutation = useMutation({
    mutationFn: ({ code, cycle }: { code: string; cycle: 'MONTHLY' | 'ANNUAL' }) =>
      fetchBillingQuote(code, cycle),
    onSuccess: (result) => {
      setQuote(result)
      setLastResult(null)
    },
    onError: (error) =>
      push({
        tone: 'error',
        title: 'Unable to calculate the plan price',
        description: apiErrorMessage(
          error,
          'Save the billing profile before choosing a paid plan.',
        ),
      }),
  })

  const finishSimulated = async (order: BillingOrder) => {
    if (!order.orderId) {
      return
    }
    const result = await simulateBillingOrder(order.orderId)
    setLastResult(result)
    await invalidateBilling()
    push({
      tone: 'success',
      title: result.activated
        ? `Payment recorded. ${result.invoice.documentTitle} ${result.invoice.invoiceNumber} issued.`
        : 'Payment was already recorded for this order.',
    })
  }

  const payMutation = useMutation({
    mutationFn: async () => {
      if (!quote) {
        throw new Error('Choose a plan first')
      }
      const order = await createBillingOrder(quote.planCode, quote.billingCycle)
      if (order.downgradeScheduled) {
        await invalidateBilling()
        push({
          tone: 'success',
          title: `Downgrade to ${order.planName} scheduled for ${formatBillingDate(order.effectiveDate)}.`,
        })
        setQuote(null)
        return
      }
      if (order.gateway === 'SIMULATED') {
        await finishSimulated(order)
        return
      }
      // Live Razorpay Checkout: the server verifies the signature and amount.
      const loaded = await loadRazorpayScript()
      if (!loaded || !window.Razorpay || !order.razorpayKeyId || !order.orderId) {
        throw new Error('Razorpay Checkout could not be loaded. Try again.')
      }
      const checkout = new window.Razorpay({
        key: order.razorpayKeyId,
        order_id: order.gatewayOrderId,
        amount: order.totalPaise,
        currency: order.currency,
        name: 'Vrevium HRIS',
        description: `${order.planName} (${order.billingCycle})`,
        handler: async (response: {
          razorpay_payment_id: string
          razorpay_signature: string
          razorpay_order_id?: string
        }) => {
          const result = await verifyBillingPayment(order.orderId!, {
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature,
            razorpayOrderId: response.razorpay_order_id,
          })
          setLastResult(result)
          await invalidateBilling()
          push({
            tone: 'success',
            title: `Payment recorded. ${result.invoice.documentTitle} ${result.invoice.invoiceNumber} issued.`,
          })
        },
        modal: {
          ondismiss: () => {
            push({ tone: 'info', title: 'Payment window closed before payment.' })
          },
        },
      })
      checkout.open()
    },
    onError: (error) =>
      push({
        tone: 'error',
        title: 'Unable to complete the payment',
        description: apiErrorMessage(error, 'The payment could not be completed.'),
      }),
  })

  const pdfMutation = useMutation({
    mutationFn: downloadTenantInvoicePdf,
    onSuccess: () => push({ tone: 'success', title: 'Invoice PDF downloaded.' }),
    onError: (error) =>
      push({
        tone: 'error',
        title: 'Unable to download the invoice',
        description: apiErrorMessage(error, 'The invoice PDF could not be downloaded.'),
      }),
  })

  if (!canManage) {
    return (
      <Card className="mx-auto max-w-2xl space-y-2" padded={false}>
        <h1 className="text-lg font-semibold text-text-primary">Access denied</h1>
        <p className="text-sm text-text-secondary">
          This area requires the TENANT_SETTINGS_MANAGE permission.
        </p>
      </Card>
    )
  }

  const status = statusQuery.data
  const config = configQuery.data
  const paidPlans = (plansQuery.data ?? []).filter((plan) => plan.code !== 'FREE')
  const selectedPlanCode = planCode || paidPlans[0]?.code || ''
  const payments = paymentsQuery.data ?? []
  const invoices = invoicesQuery.data ?? []
  const creditNotes = creditsQuery.data ?? []

  const startQuote = (code: string, cycle: 'MONTHLY' | 'ANNUAL') => {
    setPlanCode(code)
    setBillingCycle(cycle)
    quoteMutation.mutate({ code, cycle })
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4" data-testid="tenant-billing-page">
      <PageHeader
        title="Billing & Invoices"
        description="Your plan, renewal date, billing profile, payments and invoices."
      />

      {statusQuery.isError && (
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">
          Unable to load the current subscription status.
        </p>
      )}

      {status && (
        <Card className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs uppercase tracking-wide text-text-muted">Current plan</p>
              <h2 className="mt-1 text-xl font-semibold text-text-primary">
                {status.planName ?? 'No paid plan'}
              </h2>
              <p className="font-mono text-xs text-text-muted">{status.planCode ?? '—'}</p>
            </div>
            <Badge
              tone={
                status.locked
                  ? 'error'
                  : status.status === 'ACTIVE'
                    ? 'success'
                    : status.status === 'PAST_DUE'
                      ? 'warning'
                      : 'info'
              }
            >
              {status.locked ? 'LOCKED' : status.status}
            </Badge>
          </div>
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-text-secondary">Period start</dt>
              <dd className="text-text-primary">{formatBillingDate(status.currentPeriodStart)}</dd>
            </div>
            <div>
              <dt className="text-xs text-text-secondary">Renewal date</dt>
              <dd className="text-text-primary">{formatBillingDate(status.currentPeriodEnd)}</dd>
            </div>
            <div>
              <dt className="text-xs text-text-secondary">Trial ends</dt>
              <dd className="text-text-primary">{formatBillingDate(status.trialEndsAt)}</dd>
            </div>
          </dl>
          {status.locked && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              Your workspace is locked because the paid period ended. You can still renew below to
              restore access immediately.
            </p>
          )}
        </Card>
      )}

      {config && (
        <Card className="space-y-2">
          <h2 className="text-base font-semibold text-text-primary">Payment setup</h2>
          <p className="text-sm text-text-secondary">{paymentSetupMessage(config)}</p>
          <p className="text-xs text-text-secondary">
            {config.taxEnabled
              ? `Prices exclude GST. Current rate: ${config.gstRatePercent}% (${config.gatewayMode}).`
              : 'No supplier GSTIN is configured, so no tax is charged and the document is labelled Invoice (not Tax Invoice).'}
          </p>
        </Card>
      )}

      <Card className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Billing profile</h2>
          <p className="text-sm text-text-secondary">
            Legal name, address, state and optional GSTIN printed on invoices.
          </p>
        </div>
        {profileQuery.isError && (
          <p role="alert" className="text-sm text-red-700">
            Unable to load the billing profile.
          </p>
        )}
                {profileQuery.isSuccess && (
          <BillingProfileForm
            key={profileQuery.data?.updatedAt ?? 'new'}
            profile={profileQuery.data ?? null}
            pending={profileMutation.isPending}
            onSave={(input) => profileMutation.mutate(input)}
          />
        )}
      </Card>

      <Card className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Change, renew or pay</h2>
          <p className="text-sm text-text-secondary">
            Upgrades apply immediately and are pro-rated. Downgrades apply at the end of the paid
            period. Prices exclude GST.
          </p>
        </div>
        {plansQuery.isError && (
          <p role="alert" className="text-sm text-red-700">
            Unable to load paid plans.
          </p>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {paidPlans.map((plan) => (
            <div
              key={plan.code}
              className="rounded-lg border border-border-subtle p-3 text-sm"
            >
              <p className="font-medium text-text-primary">{plan.name}</p>
              <p className="text-xs text-text-secondary">{plan.code}</p>
              <p className="mt-1 text-text-secondary">
                Monthly {formatPaise(plan.monthlyPrice * 100)} · Annual{' '}
                {formatPaise(plan.annualPrice * 100)}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={selectedPlanCode === plan.code && billingCycle === 'MONTHLY'
                    ? 'primary' : 'secondary'}
                  onClick={() => startQuote(plan.code, 'MONTHLY')}
                  loading={quoteMutation.isPending && selectedPlanCode === plan.code
                    && billingCycle === 'MONTHLY'}
                >
                  Monthly
                </Button>
                <Button
                  size="sm"
                  variant={selectedPlanCode === plan.code && billingCycle === 'ANNUAL'
                    ? 'primary' : 'secondary'}
                  onClick={() => startQuote(plan.code, 'ANNUAL')}
                  loading={quoteMutation.isPending && selectedPlanCode === plan.code
                    && billingCycle === 'ANNUAL'}
                >
                  Annual
                </Button>
              </div>
            </div>
          ))}
        </div>

        {quote && (
          <div className="rounded-lg bg-surface-muted p-4 text-sm">
            <p className="font-medium text-text-primary">
              {quote.planName} · {quote.billingCycle} · {quote.orderKind}
            </p>
            <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div>
                <dt className="text-xs text-text-secondary">Period</dt>
                <dd>
                  {formatBillingDate(quote.periodStart)} to {formatBillingDate(quote.periodEnd)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-text-secondary">Base</dt>
                <dd>{formatPaise(quote.baseAmountPaise)}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-secondary">Proration credit</dt>
                <dd>− {formatPaise(quote.prorationCreditPaise)}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-secondary">
                  {quote.taxApplied
                    ? quote.interState
                      ? `IGST (${quote.taxRateBp / 100}%)`
                      : `CGST + SGST (${quote.taxRateBp / 100}%)`
                    : 'Tax'}
                </dt>
                <dd>
                  {quote.taxApplied
                    ? formatPaise(quote.cgstPaise + quote.sgstPaise + quote.igstPaise)
                    : formatPaise(0)}
                </dd>
              </div>
            </dl>
            <p className="mt-2 text-base font-semibold text-text-primary">
              {quote.downgradeScheduled
                ? `No charge now. Downgrade applies on ${formatBillingDate(quote.effectiveDate)}.`
                : `Total: ${formatPaise(quote.totalPaise)} · ${quote.documentTitle}`}
            </p>
            {quote.downgradeScheduled ? (
              <Button
                className="mt-3"
                loading={payMutation.isPending}
                onClick={() => payMutation.mutate()}
              >
                Schedule downgrade
              </Button>
            ) : quote.gatewayMode === 'NONE' ? (
              <p className="mt-3 rounded-lg bg-surface p-3 text-sm text-text-secondary">
                Online payment is unavailable. Pay by bank transfer; the platform owner records the
                offline payment.
              </p>
            ) : (
              <Button
                className="mt-3"
                loading={payMutation.isPending}
                onClick={() => payMutation.mutate()}
              >
                {quote.orderKind === 'RENEWAL'
                  ? 'Renew and pay'
                  : quote.orderKind === 'UPGRADE'
                    ? 'Upgrade and pay'
                    : 'Pay now'}
              </Button>
            )}
          </div>
        )}

        {lastResult && (
          <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-900">
            {lastResult.invoice.documentTitle} {lastResult.invoice.invoiceNumber} issued for{' '}
            {formatPaise(lastResult.invoice.totalPaise)}. Subscription is {lastResult.subscriptionStatus}.
          </p>
        )}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-text-primary">Payment history</h2>
        {paymentsQuery.isError && (
          <p role="alert" className="text-sm text-red-700">
            Unable to load payments.
          </p>
        )}
        {!paymentsQuery.isLoading && payments.length === 0 && (
          <p className="text-sm text-text-secondary">No payments recorded yet.</p>
        )}
        {payments.length > 0 && (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border-default text-xs uppercase text-text-muted">
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Gateway</th>
                  <th className="py-2 pr-4">Reference</th>
                  <th className="py-2 pr-4">Amount</th>
                  <th className="py-2 pr-4">TDS</th>
                  <th className="py-2 pr-4">Refunded</th>
                  <th className="py-2 pr-4">Status</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr key={payment.paymentId} className="border-b border-border-default/60">
                    <td className="py-2 pr-4">{formatBillingDate(payment.paidAt)}</td>
                    <td className="py-2 pr-4">{payment.gateway}</td>
                    <td className="py-2 pr-4 font-mono text-xs">
                      {payment.paymentReference ?? payment.gatewayPaymentId ?? '—'}
                    </td>
                    <td className="py-2 pr-4 tabular-nums">{formatPaise(payment.amountPaise)}</td>
                    <td className="py-2 pr-4 tabular-nums">{formatPaise(payment.tdsPaise)}</td>
                    <td className="py-2 pr-4 tabular-nums">{formatPaise(payment.refundedPaise)}</td>
                    <td className="py-2 pr-4">{payment.paymentStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-text-primary">Invoices</h2>
        {invoicesQuery.isError && (
          <p role="alert" className="text-sm text-red-700">
            Unable to load invoices.
          </p>
        )}
        {!invoicesQuery.isLoading && invoices.length === 0 && (
          <p className="text-sm text-text-secondary">No invoices issued yet.</p>
        )}
        {invoices.length > 0 && (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border-default text-xs uppercase text-text-muted">
                  <th className="py-2 pr-4">Number</th>
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Document</th>
                  <th className="py-2 pr-4">Plan</th>
                  <th className="py-2 pr-4">Total</th>
                  <th className="py-2 pr-4">PDF</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((invoice) => (
                  <tr key={invoice.invoiceId} className="border-b border-border-default/60">
                    <td className="py-2 pr-4 font-mono text-xs">{invoice.invoiceNumber}</td>
                    <td className="py-2 pr-4">{formatBillingDate(invoice.invoiceDate)}</td>
                    <td className="py-2 pr-4">{invoice.documentTitle}</td>
                    <td className="py-2 pr-4">{invoice.planCode}</td>
                    <td className="py-2 pr-4 tabular-nums">{formatPaise(invoice.totalPaise)}</td>
                    <td className="py-2 pr-4">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => pdfMutation.mutate(invoice)}
                      >
                        Download PDF
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {creditNotes.length > 0 && (
          <div className="pt-2">
            <h3 className="text-sm font-semibold text-text-primary">Credit notes</h3>
            <ul className="mt-2 space-y-1 text-sm">
              {creditNotes.map((note) => (
                <li key={note.creditNoteId}>
                  <span className="font-mono text-xs">{note.creditNoteNumber}</span> ·{' '}
                  {formatBillingDate(note.creditNoteDate)} · {formatPaise(note.totalPaise)} ·{' '}
                  {note.reason}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
    </div>
  )
}
