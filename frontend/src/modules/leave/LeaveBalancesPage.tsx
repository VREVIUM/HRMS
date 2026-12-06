import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import { RequireAnyPermission } from '../../components/RequirePermission'
import { TextAreaField, TextField } from '../../components/FormFields'
import {
  adjustLeaveBalance,
  fetchLeaveBalances,
  fetchLeaveLedger,
  initializeLeaveBalances,
} from './api'
import {
  currentYear,
  formatDays,
  formatLeaveDate,
  formatLeaveDateTime,
  todayIsoDate,
} from './format'
import type { LeaveBalance } from './types'

const adjustSchema = z.object({
  days: z
    .string()
    .trim()
    .min(1, 'Adjustment amount is required')
    .refine((value) => {
      const parsed = Number(value)
      return Number.isFinite(parsed) && parsed !== 0
    }, 'Adjustment amount must be a non-zero number'),
  reason: z
    .string()
    .trim()
    .min(5, 'Reason must be at least 5 characters')
    .max(2000, 'Reason supports up to 2000 characters'),
  effectiveDate: z.string().min(1, 'Effective date is required'),
})

type AdjustFormValues = z.infer<typeof adjustSchema>

export function LeaveBalancesPage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [year, setYear] = useState(currentYear)
  const [adjusting, setAdjusting] = useState<LeaveBalance | null>(null)
  const [ledgerBalance, setLedgerBalance] = useState<LeaveBalance | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const canAdjust = user?.permissions.includes('LEAVE_BALANCE_ADJUST') ?? false
  const canInitialize =
    user?.permissions.includes('LEAVE_BALANCE_INITIALIZE') ?? false

  const balancesQuery = useQuery({
    queryKey: ['leave-balances', 'tenant', year],
    queryFn: () => fetchLeaveBalances({ year }),
    retry: false,
  })

  const ledgerQuery = useQuery({
    queryKey: ['leave-ledger', ledgerBalance?.leaveBalanceId],
    queryFn: () => fetchLeaveLedger(ledgerBalance!.leaveBalanceId),
    enabled: Boolean(ledgerBalance),
    retry: false,
  })

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AdjustFormValues>({
    resolver: zodResolver(adjustSchema),
    defaultValues: {
      days: '',
      reason: '',
      effectiveDate: `${year}-01-01`,
    },
  })

  useEffect(() => {
    reset({
      days: '',
      reason: '',
      effectiveDate:
        year === currentYear() ? todayIsoDate() : `${year}-01-01`,
    })
  }, [year, reset])

  const initializeMutation = useMutation({
    mutationFn: () => initializeLeaveBalances(year),
    onSuccess: (result) => {
      setActionError(null)
      setMessage(
        `Leave balances initialized for ${result.year}: ${result.created} created, ${result.skipped} skipped.`
      )
      queryClient.invalidateQueries({ queryKey: ['leave-balances'] })
    },
    onError: (error) => {
      setMessage(null)
      setActionError(apiErrorMessage(error, 'Unable to initialize leave balances.'))
    },
  })

  const adjustMutation = useMutation({
    mutationFn: (values: AdjustFormValues) =>
      adjustLeaveBalance(adjusting!.leaveBalanceId, {
        days: Number(values.days),
        reason: values.reason.trim(),
        effectiveDate: values.effectiveDate,
      }),
    onSuccess: (updated) => {
      setActionError(null)
      setMessage(
        `Balance updated to ${formatDays(updated.balanceDays)} day(s) for ${
          updated.leaveTypeName ?? updated.leaveTypeCode ?? 'leave'
        }.`
      )
      setAdjusting(null)
      reset({ days: '', reason: '', effectiveDate: `${year}-01-01` })
      queryClient.invalidateQueries({ queryKey: ['leave-balances'] })
    },
    onError: (error) => {
      setMessage(null)
      setActionError(apiErrorMessage(error, 'Unable to adjust the leave balance.'))
    },
  })

  const balances = balancesQuery.data ?? []
  const ledger = ledgerQuery.data ?? []

  return (
    <RequireAnyPermission
      permissions={[
        'LEAVE_BALANCE_READ',
        'LEAVE_BALANCE_READ_TEAM',
        'LEAVE_BALANCE_ADJUST',
        'LEAVE_BALANCE_INITIALIZE',
      ]}
    >
      <div className="max-w-6xl mx-auto space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Leave Balances</h1>
            <p className="text-gray-600 mt-1">
              Review ledger-backed balances, initialize a year, and record auditable
              adjustments.
            </p>
          </div>
          <label className="block text-sm font-medium text-gray-700">
            Balance year
            <input
              type="number"
              value={year}
              min={2000}
              max={2100}
              onChange={(event) => setYear(Number(event.target.value))}
              className="mt-1 block w-32 rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm"
            />
          </label>
        </div>

        {canInitialize && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Initialize year</h2>
                <p className="text-sm text-gray-600">
                  Creates opening balances from the applicable policy for every active
                  employee. Existing balances are skipped.
                </p>
              </div>
              <button
                type="button"
                disabled={initializeMutation.isPending}
                onClick={() => {
                  setMessage(null)
                  setActionError(null)
                  initializeMutation.mutate()
                }}
                className="px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700 disabled:opacity-60"
              >
                Initialize {year}
              </button>
            </div>
          </div>
        )}

        {message && (
          <div className="rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
            {message}
          </div>
        )}
        {actionError && (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {actionError}
          </div>
        )}

        {balancesQuery.isLoading && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 text-sm text-gray-600">
            Loading leave balances...
          </div>
        )}

        {balancesQuery.isError && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <p className="text-sm text-red-700">Unable to load leave balances.</p>
            <button
              type="button"
              onClick={() => balancesQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
            >
              Retry
            </button>
          </div>
        )}

        {balancesQuery.isSuccess && balances.length === 0 && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 text-sm text-gray-600">
            No leave balances recorded for {year}.
          </div>
        )}

        {balancesQuery.isSuccess && balances.length > 0 && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    {[
                      'Employee',
                      'Leave type',
                      'Opening',
                      'Used',
                      'Adjusted',
                      'Available',
                      '',
                    ].map((header) => (
                      <th
                        key={header || 'actions'}
                        scope="col"
                        className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {balances.map((balance) => (
                    <tr key={balance.leaveBalanceId}>
                      <td className="px-4 py-3 text-sm font-medium text-gray-900">
                        {balance.employeeName ?? balance.employeeCode ?? 'Employee'}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {balance.leaveTypeName ?? balance.leaveTypeCode ?? 'Leave'}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {formatDays(balance.openingDays)}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {formatDays(balance.usedDays)}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {formatDays(balance.adjustedDays)}
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-gray-900">
                        {formatDays(balance.balanceDays)}
                      </td>
                      <td className="px-4 py-3 text-right text-sm">
                        <div className="flex justify-end gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setLedgerBalance(balance)
                              setMessage(null)
                              setActionError(null)
                            }}
                            className="text-primary-700 hover:underline"
                          >
                            Ledger
                          </button>
                          {canAdjust && (
                            <button
                              type="button"
                              onClick={() => {
                                setAdjusting(balance)
                                setMessage(null)
                                setActionError(null)
                              }}
                              className="text-primary-700 hover:underline"
                            >
                              Adjust
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {adjusting && (
          <form
            onSubmit={handleSubmit((values) => {
              setMessage(null)
              setActionError(null)
              adjustMutation.mutate(values)
            })}
            className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 space-y-4"
            noValidate
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  Adjust balance ·{' '}
                  {adjusting.employeeName ?? adjusting.employeeCode ?? 'Employee'}
                </h2>
                <p className="text-sm text-gray-600">
                  {adjusting.leaveTypeName ?? adjusting.leaveTypeCode} · {adjusting.balanceYear}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjusting(null)}
                className="text-sm text-gray-600 hover:underline"
              >
                Close
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Days"
                type="number"
                step="0.25"
                error={errors.days?.message}
                {...register('days')}
              />
              <TextField
                label="Effective date"
                type="date"
                error={errors.effectiveDate?.message}
                {...register('effectiveDate')}
              />
              <div className="sm:col-span-2">
                <Controller
                  control={control}
                  name="reason"
                  render={({ field }) => (
                    <TextAreaField
                      label="Reason"
                      name="reason"
                      rows={2}
                      maxLength={2000}
                      value={field.value}
                      onChange={field.onChange}
                      error={errors.reason?.message}
                    />
                  )}
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={isSubmitting || adjustMutation.isPending}
              className="px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700 disabled:opacity-60"
            >
              Save adjustment
            </button>
          </form>
        )}

        {ledgerBalance && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  Ledger ·{' '}
                  {ledgerBalance.employeeName ?? ledgerBalance.employeeCode ?? 'Employee'}
                </h2>
                <p className="text-sm text-gray-600">
                  {ledgerBalance.leaveTypeName ?? ledgerBalance.leaveTypeCode} ·{' '}
                  {ledgerBalance.balanceYear}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLedgerBalance(null)}
                className="text-sm text-gray-600 hover:underline"
              >
                Close
              </button>
            </div>

            {ledgerQuery.isLoading && (
              <p className="text-sm text-gray-600">Loading ledger entries...</p>
            )}
            {ledgerQuery.isError && (
              <div>
                <p className="text-sm text-red-700">Unable to load the leave ledger.</p>
                <button
                  type="button"
                  onClick={() => ledgerQuery.refetch()}
                  className="mt-2 px-3 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
                >
                  Retry
                </button>
              </div>
            )}
            {ledgerQuery.isSuccess && ledger.length === 0 && (
              <p className="text-sm text-gray-600">No ledger entries recorded yet.</p>
            )}
            {ledgerQuery.isSuccess && ledger.length > 0 && (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      {['Entry', 'Amount', 'Effective', 'Reference', 'Notes', 'Created'].map(
                        (header) => (
                          <th
                            key={header}
                            scope="col"
                            className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500"
                          >
                            {header}
                          </th>
                        )
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {ledger.map((entry) => (
                      <tr key={entry.leaveLedgerId}>
                        <td className="px-4 py-3 text-sm font-medium text-gray-900">
                          {entry.entryType}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-700">
                          {formatDays(entry.amountDays)}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-700">
                          {formatLeaveDate(entry.effectiveDate)}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-700">
                          {entry.referenceType}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {entry.notes || '-'}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {formatLeaveDateTime(entry.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </RequireAnyPermission>
  )
}
