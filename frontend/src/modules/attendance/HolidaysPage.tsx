import { useEffect, useState } from 'react'
import { useToast } from '../../components/ui/toastContext'
import { PageHeader } from '../../components/ui/PageHeader'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import { RequirePermission } from '../../components/RequirePermission'
import { useConfirm } from '../../components/ui/useConfirm'
import { SelectField, TextAreaField, TextField } from '../../components/FormFields'
import { api } from '../../services/api'
import type { PageResponse } from '../../types/auth'
import type { WorkLocation } from '../../types/org'
import { createHoliday, deleteHoliday, fetchHolidays, updateHoliday } from './api'
import { formatDate, yearRange } from './format'
import type { AttendanceHoliday } from './types'
import { Card } from '../../components/ui/Card'
import { DataTable, type Column } from '../../components/ui/DataTable'

const holidaySchema = z.object({
  holidayDate: z.string().min(1, 'Holiday date is required'),
  holidayName: z
    .string()
    .trim()
    .min(2, 'Holiday name must be at least 2 characters')
    .max(150, 'Holiday name supports up to 150 characters'),
  applicableWorkLocationId: z.string(),
  description: z.string().max(1000, 'Description supports up to 1000 characters'),
})

type HolidayFormValues = z.infer<typeof holidaySchema>

const emptyHoliday: HolidayFormValues = {
  holidayDate: '',
  holidayName: '',
  applicableWorkLocationId: '',
  description: '',
}

export function HolidaysPage() {
  const { push } = useToast()
  const notifySuccess = (message: string) => {
    setSuccessMessage(message)
    push({ tone: 'success', title: message })
  }
  const notifyFailure = (
    error: unknown,
    fallback: string,
    setInline: (message: string | null) => void
  ) => {
    const description = apiErrorMessage(error, fallback)
    setInline(description)
    push({ tone: 'error', title: fallback, description })
  }
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const { confirm, dialog } = useConfirm()
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [editing, setEditing] = useState<AttendanceHoliday | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [, setSuccessMessage] = useState<string | null>(null)

  const canWrite = user?.permissions.includes('ATTENDANCE_HOLIDAY_WRITE') ?? false
  const canReadWorkLocations = user?.permissions.includes('ORG_WORK_LOCATION_READ') ?? false

  const range = yearRange(year)

  const holidaysQuery = useQuery({
    queryKey: ['attendance-holidays', range],
    queryFn: () => fetchHolidays(range),
    retry: false,
  })

  const locationsQuery = useQuery({
    queryKey: ['work-locations', 'holiday-options'],
    queryFn: async () => {
      const response = await api.get<PageResponse<WorkLocation>>('/org/work-locations', {
        params: { page: 0, size: 100 },
      })
      return response.data
    },
    enabled: canReadWorkLocations,
  })

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<HolidayFormValues>({
    resolver: zodResolver(holidaySchema),
    defaultValues: emptyHoliday,
  })

  const selectedWorkLocation = useWatch({
    control,
    name: 'applicableWorkLocationId',
  })

  useEffect(() => {
    if (editing) {
      reset({
        holidayDate: editing.holidayDate,
        holidayName: editing.holidayName,
        applicableWorkLocationId: editing.applicableWorkLocationId ?? '',
        description: editing.description ?? '',
      })
    } else {
      reset({ ...emptyHoliday, holidayDate: `${year}-01-01` })
    }
  }, [editing, year, reset])

  const saveMutation = useMutation({
    mutationFn: (values: HolidayFormValues) => {
      const payload = {
        holidayDate: values.holidayDate,
        holidayName: values.holidayName.trim(),
        applicableWorkLocationId: values.applicableWorkLocationId || null,
        description: values.description.trim() || null,
      }
      return editing ? updateHoliday(editing.holidayId, payload) : createHoliday(payload)
    },
    onSuccess: () => {
      setFormError(null)
      notifySuccess(editing ? 'Holiday updated.' : 'Holiday created.')
      setEditing(null)
      reset({ ...emptyHoliday, holidayDate: `${year}-01-01` })
      queryClient.invalidateQueries({ queryKey: ['attendance-holidays'] })
    },
    onError: (error) => {
      setSuccessMessage(null)
      notifyFailure(error, 'Unable to save the holiday.', setFormError)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deleteHoliday,
    onSuccess: () => {
      setFormError(null)
      notifySuccess('Holiday deleted.')
      setEditing(null)
      queryClient.invalidateQueries({ queryKey: ['attendance-holidays'] })
    },
    onError: (error) => {
      setSuccessMessage(null)
      notifyFailure(error, 'Unable to delete the holiday.', setFormError)
    },
  })

  const locationOptions =
    locationsQuery.data?.content.map((location) => ({
      value: location.workLocationId,
      label: `${location.workLocationCode} · ${location.workLocationName}`,
    })) ?? []

  const columns: Column<AttendanceHoliday>[] = [
    { key: 'date', header: 'Date', render: (holiday) => formatDate(holiday.holidayDate) },
    {
      key: 'name',
      header: 'Holiday',
      render: (holiday) => (
        <span className="font-medium text-text-primary">{holiday.holidayName}</span>
      ),
    },
    {
      key: 'location',
      header: 'Work location',
      render: (holiday) => holiday.applicableWorkLocationName ?? 'All locations',
    },
    { key: 'description', header: 'Description', render: (holiday) => holiday.description || '-' },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (holiday) =>
        canWrite ? (
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setEditing(holiday)
                setFormError(null)
                setSuccessMessage(null)
              }}
              className="text-brand-blue hover:underline"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={async () => {
                const confirmed = await confirm({
                  title: 'Delete holiday?',
                  description: `Delete ${holiday.holidayName}? This cannot be undone.`,
                  confirmLabel: 'Delete',
                  tone: 'destructive',
                })
                if (confirmed) {
                  deleteMutation.mutate(holiday.holidayId)
                }
              }}
              className="text-red-700 hover:underline"
            >
              Delete
            </button>
          </div>
        ) : null,
    },
  ]

  return (
    <RequirePermission permission="ATTENDANCE_POLICY_READ">
      <div className="max-w-5xl mx-auto space-y-4">
        {dialog}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <PageHeader title="Holidays" description="Configure the holiday calendar used when attendance status is derived." />
          <label className="block text-sm font-medium text-text-secondary">
            Year
            <input
              type="number"
              value={year}
              min={2000}
              max={2100}
              onChange={(event) => setYear(Number(event.target.value))}
              className="mt-1 block w-32 rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary shadow-sm"
            />
          </label>
        </div>

        {canWrite && (
          <Card as="form"
            onSubmit={handleSubmit((values) => {
              setFormError(null)
              setSuccessMessage(null)
              saveMutation.mutate(values)
            })}
            className="p-4 space-y-4" padded={false}
            noValidate
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-text-primary">
                {editing ? `Edit holiday · ${editing.holidayName}` : 'Add holiday'}
              </h2>
              {editing && (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null)
                    setFormError(null)
                  }}
                  className="text-sm text-text-secondary hover:underline"
                >
                  Cancel edit
                </button>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Date"
                type="date"
                error={errors.holidayDate?.message}
                {...register('holidayDate')}
              />
              <TextField
                label="Holiday name"
                maxLength={150}
                error={errors.holidayName?.message}
                {...register('holidayName')}
              />
              <SelectField
                label="Applies to work location"
                name="applicableWorkLocationId"
                value={selectedWorkLocation}
                onChange={(value) => setValue('applicableWorkLocationId', value)}
                options={locationOptions}
                placeholder="All work locations"
                disabled={!canReadWorkLocations}
                hint={
                  canReadWorkLocations
                    ? undefined
                    : 'You need work location read permission to filter by location.'
                }
              />
              <div className="sm:col-span-2">
                <Controller
                  control={control}
                  name="description"
                  render={({ field }) => (
                    <TextAreaField
                      label="Description"
                      name="description"
                      rows={2}
                      maxLength={1000}
                      value={field.value}
                      onChange={field.onChange}
                      error={errors.description?.message}
                    />
                  )}
                />
              </div>
            </div>
            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                {formError}
              </div>
            )}
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90 disabled:opacity-60"
            >
              {editing ? 'Save changes' : 'Add holiday'}
            </button>
          </Card>
        )}

        {holidaysQuery.isLoading && (
          <Card className="p-6 text-text-secondary" padded={false}>
            Loading holidays...
          </Card>
        )}

        {holidaysQuery.isError && (
          <Card className="p-6" padded={false}>
            <p className="text-sm text-red-700">Unable to load holidays.</p>
            <button
              type="button"
              onClick={() => holidaysQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              Retry
            </button>
          </Card>
        )}

        <DataTable
          data={holidaysQuery.data}
          columns={columns}
          rowKey={(holiday) => holiday.holidayId}
          loading={holidaysQuery.isLoading}
          error={holidaysQuery.isError ? holidaysQuery.error : undefined}
          onRetry={() => holidaysQuery.refetch()}
          caption={"Holidays for " + year}
          empty={{ title: "No holidays configured for " + year + "." }}
        />
      </div>
    </RequirePermission>
  )
}
