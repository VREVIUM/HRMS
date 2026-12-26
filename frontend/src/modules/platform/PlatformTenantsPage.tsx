import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../services/api'
import { useAuth } from '../../auth/AuthContext'
import { Badge, type BadgeTone } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { DataTable, type Column } from '../../components/ui/DataTable'
import { Modal } from '../../components/ui/Modal'
import { PageHeader } from '../../components/ui/PageHeader'
import { useToast } from '../../components/ui/toastContext'
import { offboardTenant } from './api'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { formatPlatformDate, formatPlatformDateTime } from './format'
import type { PageResponse, PlatformTenantSummary } from '../../types/auth'

const PAGE_SIZE = 10

interface TenantStatusHistoryEntry {
  statusChangeId: string
  tenantId: string
  fromStatus: number | null
  toStatus: number
  changedReason: string | null
  changedBy: string | null
  createdAt: string
}

type PendingActionType = 'suspend' | 'activate' | 'offboard'

interface PendingAction {
  type: PendingActionType
  tenant: PlatformTenantSummary
}

function statusLabel(status: number): string {
  if (status === 1) {
    return 'Active'
  }
  if (status === 2) {
    return 'Suspended'
  }
  return 'Inactive'
}

function statusTone(status: number): BadgeTone {
  if (status === 1) {
    return 'success'
  }
  if (status === 2) {
    return 'error'
  }
  return 'neutral'
}

const ACTION_TITLES: Record<PendingActionType, string> = {
  suspend: 'Suspend tenant',
  activate: 'Activate tenant',
  offboard: 'Schedule offboarding',
}

const ACTION_CONFIRM_LABELS: Record<PendingActionType, string> = {
  suspend: 'Confirm suspend',
  activate: 'Confirm activate',
  offboard: 'Confirm offboarding',
}

function consequenceFor(action: PendingActionType, tenantName: string): string {
  if (action === 'suspend') {
    return `${tenantName} will be signed out immediately and cannot sign in until it is activated again.`
  }
  if (action === 'activate') {
    return `${tenantName} will be able to sign in again.`
  }
  return `${tenantName} keeps access during the grace period so it can export its own data. After the grace period ends, the tenant is suspended.`
}

export function PlatformTenantsPage() {
  const { user } = useAuth()
  const { push } = useToast()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(0)
  const [actionError, setActionError] = useState<string | null>(null)
  const [historyTenant, setHistoryTenant] = useState<PlatformTenantSummary | null>(null)
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [reason, setReason] = useState('')
  const [graceDays, setGraceDays] = useState('30')
  const [confirmName, setConfirmName] = useState('')
  const [dialogError, setDialogError] = useState<string | null>(null)
  // DASH-009 drill-down: the dashboard links a tenant row here with
  // ?tenant=<slug>. The registry loads one wide page and shows that row.
  const [searchParams, setSearchParams] = useSearchParams()
  const tenantFilter = searchParams.get('tenant')

  const isPlatformAdmin = user?.roles.includes('PLATFORM_ADMIN') ?? false

  const tenantsQuery = useQuery({
    queryKey: ['platform-tenants', tenantFilter, page],
    queryFn: async () => {
      const response = await api.get<PageResponse<PlatformTenantSummary>>('/platform/tenants', {
        params: tenantFilter
          ? { page: 0, size: 100 }
          : { page, size: PAGE_SIZE },
      })
      return response.data
    },
    enabled: isPlatformAdmin,
    retry: false,
  })

  const historyQuery = useQuery({
    queryKey: ['platform-tenant-history', historyTenant?.tenantId],
    queryFn: async () => {
      const response = await api.get<TenantStatusHistoryEntry[]>(
        `/platform/tenants/${historyTenant?.tenantId}/status-history`
      )
      return response.data
    },
    enabled: isPlatformAdmin && historyTenant !== null,
    retry: false,
  })

  const closeDialog = () => {
    setPending(null)
    setReason('')
    setGraceDays('30')
    setConfirmName('')
    setDialogError(null)
  }

  const offboardMutation = useMutation({
    mutationFn: async ({
      tenantId,
      actionReason,
      days,
    }: {
      tenantId: string
      actionReason: string
      days: number
    }) => offboardTenant(tenantId, actionReason, days),
    onSuccess: async () => {
      push({
        tone: 'success',
        title: 'Tenant offboarding scheduled',
        description:
          'The tenant keeps access during the grace period so it can export its own data.',
      })
      closeDialog()
      await queryClient.invalidateQueries({ queryKey: ['platform-tenants'] })
    },
    onError: (error) => {
      setDialogError(apiErrorMessage(error, 'Unable to schedule tenant offboarding.'))
      push({
        tone: 'error',
        title: 'Unable to schedule offboarding',
        description: apiErrorMessage(error, 'Unable to schedule tenant offboarding.'),
      })
    },
  })

  const statusMutation = useMutation({
    mutationFn: async ({
      tenantId,
      status,
      actionReason,
    }: {
      tenantId: string
      status: 'ACTIVE' | 'SUSPENDED'
      actionReason: string
    }) => {
      await api.patch(`/platform/tenants/${tenantId}/status`, {
        status,
        reason: actionReason,
      })
    },
    onSuccess: async () => {
      push({ tone: 'success', title: 'Tenant status updated.' })
      setActionError(null)
      closeDialog()
      await queryClient.invalidateQueries({ queryKey: ['platform-tenants'] })
    },
    onError: (error) => {
      setDialogError(apiErrorMessage(error, 'Unable to update the tenant status.'))
      push({
        tone: 'error',
        title: 'Unable to update tenant status',
        description: apiErrorMessage(error, 'Unable to update the tenant status.'),
      })
    },
  })

  const openAction = (type: PendingActionType, tenant: PlatformTenantSummary) => {
    setPending({ type, tenant })
    setReason('')
    setGraceDays('30')
    setConfirmName('')
    setDialogError(null)
  }

  const submitAction = () => {
    if (!pending) {
      return
    }
    const trimmedReason = reason.trim()
    if (!trimmedReason) {
      setDialogError('Enter a reason. The reason is required and is stored in the audit log.')
      return
    }
    const needsTypedName = pending.type === 'suspend' || pending.type === 'offboard'
    if (needsTypedName && confirmName.trim() !== pending.tenant.displayName) {
      setDialogError(`Type "${pending.tenant.displayName}" exactly to confirm this action.`)
      return
    }
    if (pending.type === 'offboard') {
      const days = Number(graceDays)
      if (!Number.isInteger(days) || days < 1 || days > 365) {
        setDialogError('Grace days must be a whole number between 1 and 365.')
        return
      }
      offboardMutation.mutate({
        tenantId: pending.tenant.tenantId,
        actionReason: trimmedReason,
        days,
      })
      return
    }
    statusMutation.mutate({
      tenantId: pending.tenant.tenantId,
      status: pending.type === 'suspend' ? 'SUSPENDED' : 'ACTIVE',
      actionReason: trimmedReason,
    })
  }

  if (!isPlatformAdmin) {
    return (
      <Card className="max-w-2xl mx-auto p-6" padded={false}>
        <h1 className="text-lg font-semibold text-text-primary">Access denied</h1>
        <p className="text-sm text-text-secondary mt-2">
          This area requires the PLATFORM_ADMIN role.
        </p>
      </Card>
    )
  }

  const visibleTenants = tenantsQuery.data
    ? tenantFilter
      ? tenantsQuery.data.content.filter((tenant) => tenant.slug === tenantFilter)
      : tenantsQuery.data.content
    : []

  const columns: Column<PlatformTenantSummary>[] = [
    {
      key: 'tenant',
      header: 'Tenant',
      render: (tenant) => (
        <div>
          <div className="font-medium text-text-primary">{tenant.displayName}</div>
          <div className="font-mono text-xs text-text-muted">{tenant.slug}</div>
        </div>
      ),
    },
    {
      key: 'email',
      header: 'Business email',
      render: (tenant) => tenant.businessEmail,
    },
    {
      key: 'status',
      header: 'Status',
      render: (tenant) => (
        <Badge tone={statusTone(tenant.status)}>{statusLabel(tenant.status)}</Badge>
      ),
    },
    {
      key: 'created',
      header: 'Created',
      render: (tenant) => formatPlatformDate(tenant.createdAt),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (tenant) => (
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setHistoryTenant(tenant)}>
            History
          </Button>
          <Button variant="ghost" size="sm" onClick={() => openAction('offboard', tenant)}>
            Offboard
          </Button>
          {tenant.status === 1 ? (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => openAction('suspend', tenant)}
              disabled={statusMutation.isPending}
            >
              Suspend
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => openAction('activate', tenant)}
              disabled={statusMutation.isPending}
            >
              Activate
            </Button>
          )}
        </div>
      ),
    },
  ]

  const actionPending = statusMutation.isPending || offboardMutation.isPending

  return (
    <div className="space-y-4">
      <PageHeader title="Tenants" description="Platform-wide tenant registry." />

      {tenantFilter && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-default bg-surface-muted px-4 py-2 text-sm">
          <span className="text-text-secondary">
            Showing tenant <span className="font-mono text-text-primary">{tenantFilter}</span>
          </span>
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className="font-medium text-brand-blue hover:underline"
          >
            Show all tenants
          </button>
        </div>
      )}

      {actionError && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg">
          <p className="text-red-800 text-sm">{actionError}</p>
        </div>
      )}

      <DataTable
        data={visibleTenants}
        columns={columns}
        rowKey={(tenant) => tenant.tenantId}
        loading={tenantsQuery.isLoading}
        error={tenantsQuery.isError ? tenantsQuery.error : undefined}
        onRetry={() => tenantsQuery.refetch()}
        caption="Tenants"
        empty={{
          title: tenantFilter ? 'No tenant matches that slug.' : 'No tenants found.',
          description: tenantFilter ? 'Clear the filter to see the registry.' : undefined,
        }}
        pagination={
          !tenantFilter && tenantsQuery.data
            ? {
                page: tenantsQuery.data.page,
                totalPages: tenantsQuery.data.totalPages,
                totalElements: tenantsQuery.data.totalElements,
                onPageChange: setPage,
              }
            : undefined
        }
      />

      {historyTenant && (
        <Card className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-text-primary">
              Status history · {historyTenant.displayName}
            </h2>
            <Button variant="ghost" size="sm" onClick={() => setHistoryTenant(null)}>
              Close
            </Button>
          </div>
          {historyQuery.isLoading ? (
            <p className="text-sm text-text-muted">Loading status history…</p>
          ) : historyQuery.isError ? (
            <div role="alert" className="flex items-center gap-2 text-sm text-red-700">
              <span>Unable to load status history.</span>
              <button
                type="button"
                onClick={() => historyQuery.refetch()}
                className="font-medium text-brand-blue hover:underline"
              >
                Retry
              </button>
            </div>
          ) : (historyQuery.data?.length ?? 0) === 0 ? (
            <p className="text-sm text-text-muted">No status changes recorded yet.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Tenant status history</caption>
              <thead>
                <tr className="text-xs uppercase tracking-wide text-text-muted">
                  <th scope="col" className="py-1">
                    When
                  </th>
                  <th scope="col" className="py-1">
                    Change
                  </th>
                  <th scope="col" className="py-1">
                    Reason
                  </th>
                </tr>
              </thead>
              <tbody>
                {historyQuery.data?.map((entry) => (
                  <tr key={entry.statusChangeId} className="border-t border-border-subtle">
                    <td className="py-1.5">{formatPlatformDateTime(entry.createdAt)}</td>
                    <td className="py-1.5">
                      {entry.fromStatus === null
                        ? statusLabel(entry.toStatus)
                        : `${statusLabel(entry.fromStatus)} → ${statusLabel(entry.toStatus)}`}
                    </td>
                    <td className="py-1.5">{entry.changedReason ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      <Modal
        open={pending !== null}
        title={pending ? ACTION_TITLES[pending.type] : ''}
        description={
          pending
            ? consequenceFor(pending.type, pending.tenant.displayName)
            : undefined
        }
        size="md"
        onClose={() => {
          if (!actionPending) {
            closeDialog()
          }
        }}
        footer={
          <>
            <Button variant="secondary" onClick={closeDialog} disabled={actionPending}>
              Cancel
            </Button>
            <Button
              variant={pending?.type === 'activate' ? 'primary' : 'destructive'}
              onClick={submitAction}
              loading={actionPending}
            >
              {pending ? ACTION_CONFIRM_LABELS[pending.type] : 'Confirm'}
            </Button>
          </>
        }
      >
        {pending && (
          <div className="space-y-4">
            {dialogError && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
              >
                {dialogError}
              </p>
            )}
            <label className="block text-sm font-medium text-text-secondary">
              Reason
              <textarea
                rows={3}
                value={reason}
                maxLength={1000}
                onChange={(event) => setReason(event.target.value)}
                className="mt-1 w-full rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary"
              />
            </label>
            {pending.type === 'offboard' && (
              <label className="block text-sm font-medium text-text-secondary">
                Grace days (1–365)
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={graceDays}
                  onChange={(event) => setGraceDays(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary"
                />
              </label>
            )}
            {(pending.type === 'suspend' || pending.type === 'offboard') && (
              <label className="block text-sm font-medium text-text-secondary">
                Type {pending.tenant.displayName} to confirm
                <input
                  value={confirmName}
                  onChange={(event) => setConfirmName(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary"
                />
              </label>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
