import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { RequirePermission } from '../../components/RequirePermission'
import { SelectField, TextField } from '../../components/FormFields'
import { fetchPeriodLocks, lockPeriod, reopenPeriod } from './api'
import { MONTH_OPTIONS, formatDateTime } from './format'

const lockSchema = z.object({
  year: z
    .string()
    .min(4, 'Year is required')
    .refine((value) => Number(value) >= 2000 && Number(value) <= 2100, {
      message: 'Year must be between 2000 and 2100',
    }),
  month: z.string().min(1, 'Month is required'),
})

type LockFormValues = z.infer<typeof lockSchema>

export function PeriodLocksPage() {
  const queryClient = useQueryClient()
  const [defaults] = useState(() => {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() + 1 }
  })
  const [year, setYear] = useState(defaults.year)
  const [actionError, setActionError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const locksQuery = useQuery({
    queryKey: ['attendance-period-locks', year],
    queryFn: () => fetchPeriodLocks(year),
    retry: false,
  })

  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors },
  } = useForm<LockFormValues>({
    resolver: zodResolver(lockSchema),
    defaultValues: {
      year: String(defaults.year),
      month: String(defaults.month),
    },
  })

  const selectedMonth = useWatch({ control, name: 'month' })

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['attendance-period-locks'] })
  }

  const lockMutation = useMutation({
    mutationFn: (values: LockFormValues) =>
      lockPeriod({ year: Number(values.year), month: Number(values.month) }),
    onSuccess: () => {
      setActionError(null)
      setSuccessMessage('Attendance period locked.')
      refresh()
    },
    onError: (error) => {
      setSuccessMessage(null)
      setActionError(apiErrorMessage(error, 'Unable to lock the attendance period.'))
    },
  })

  const reopenMutation = useMutation({
    mutationFn: reopenPeriod,
    onSuccess: () => {
      setActionError(null)
      setSuccessMessage('Attendance period reopened.')
      refresh()
    },
    onError: (error) => {
      setSuccessMessage(null)
      setActionError(apiErrorMessage(error, 'Unable to reopen the attendance period.'))
    },
  })

  const locks = locksQuery.data ?? []

  return (
    <RequirePermission permission="ATTENDANCE_PERIOD_LOCK_WRITE">
      <div className="max-w-4xl mx-auto space-y-4">
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">Attendance Period Locks</h1>
          <p className="text-text-secondary mt-1">
            Locking a month blocks employee self check-in, check-out, and regularization
            submissions. HR corrections remain audited until the period is reopened.
          </p>
        </div>

        {actionError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {actionError}
          </div>
        )}
        {successMessage && (
          <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
            {successMessage}
          </div>
        )}

        <form
          onSubmit={handleSubmit((values) => {
            setActionError(null)
            setSuccessMessage(null)
            lockMutation.mutate(values)
          })}
          className="bg-white rounded-xl border border-border-default shadow-sm p-4 space-y-4"
          noValidate
        >
          <h2 className="text-lg font-semibold text-text-primary">Lock a period</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Year"
              type="number"
              min={2000}
              max={2100}
              error={errors.year?.message}
              {...register('year')}
            />
            <SelectField
              label="Month"
              name="month"
              value={selectedMonth}
              onChange={(value) => setValue('month', value)}
              options={MONTH_OPTIONS.map((month) => ({
                value: String(month.value),
                label: month.label,
              }))}
              error={errors.month?.message}
            />
          </div>
          <button
            type="submit"
            disabled={lockMutation.isPending}
            className="px-4 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90 disabled:opacity-60"
          >
            Lock period
          </button>
        </form>

        <div className="bg-white rounded-xl border border-border-default shadow-sm p-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-text-primary">Locked periods</h2>
              <p className="text-sm text-text-secondary">
                Active and reopened records for the selected year.
              </p>
            </div>
            <label className="block text-sm font-medium text-text-secondary">
              Year
              <input
                type="number"
                value={year}
                min={2000}
                max={2100}
                onChange={(event) => setYear(Number(event.target.value))}
                className="mt-1 block w-28 rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary shadow-sm"
              />
            </label>
          </div>

          {locksQuery.isLoading && (
            <p className="mt-4 text-sm text-text-secondary">Loading period locks...</p>
          )}

          {locksQuery.isError && (
            <div className="mt-4">
              <p className="text-sm text-red-700">Unable to load period locks.</p>
              <button
                type="button"
                onClick={() => locksQuery.refetch()}
                className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
              >
                Retry
              </button>
            </div>
          )}

          {locksQuery.isSuccess &&
            (locks.length === 0 ? (
              <p className="mt-4 text-sm text-text-secondary">
                No period locks recorded for {year}.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full divide-y divide-border-default">
                  <thead className="bg-surface-bg">
                    <tr>
                      {['Period', 'State', 'Locked at', 'Reopened at', ''].map((header) => (
                        <th
                          key={header || 'actions'}
                          scope="col"
                          className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-muted"
                        >
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {locks.map((lock) => (
                      <tr key={lock.periodLockId}>
                        <td className="px-4 py-3 text-sm text-text-primary">
                          {MONTH_OPTIONS.find((month) => month.value === lock.month)?.label}{' '}
                          {lock.year}
                        </td>
                        <td className="px-4 py-3 text-sm">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${
                              lock.locked
                                ? 'bg-red-100 text-red-800'
                                : 'bg-green-100 text-green-800'
                            }`}
                          >
                            {lock.locked ? 'Locked' : 'Reopened'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-text-secondary">
                          {formatDateTime(lock.lockedAt)}
                        </td>
                        <td className="px-4 py-3 text-sm text-text-secondary">
                          {formatDateTime(lock.reopenedAt)}
                        </td>
                        <td className="px-4 py-3 text-right text-sm">
                          {lock.locked && (
                            <button
                              type="button"
                              disabled={reopenMutation.isPending}
                              onClick={() => {
                                setActionError(null)
                                setSuccessMessage(null)
                                reopenMutation.mutate(lock.periodLockId)
                              }}
                              className="text-brand-blue hover:underline disabled:opacity-60"
                            >
                              Reopen
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
        </div>
      </div>
    </RequirePermission>
  )
}
