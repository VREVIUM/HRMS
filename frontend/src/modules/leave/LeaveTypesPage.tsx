import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { useAuth } from '../../auth/AuthContext'
import { RequirePermission } from '../../components/RequirePermission'
import { useConfirm } from '../../components/ui/useConfirm'
import { TextAreaField, TextField } from '../../components/FormFields'
import { createLeaveType, deleteLeaveType, fetchLeaveTypes, updateLeaveType } from './api'
import type { LeaveType } from './types'

const typeSchema = z.object({
  leaveTypeCode: z
    .string()
    .trim()
    .min(2, 'Code must be at least 2 characters')
    .max(40, 'Code supports up to 40 characters')
    .regex(
      /^[A-Za-z0-9][A-Za-z0-9_-]*$/,
      'Code may only contain letters, digits, underscores and hyphens'
    ),
  leaveTypeName: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name supports up to 100 characters'),
  paid: z.boolean(),
  description: z.string().max(1000, 'Description supports up to 1000 characters'),
  active: z.boolean(),
})

type TypeFormValues = z.infer<typeof typeSchema>

const emptyType: TypeFormValues = {
  leaveTypeCode: '',
  leaveTypeName: '',
  paid: true,
  description: '',
  active: true,
}

export function LeaveTypesPage() {
  const { user } = useAuth()
  const { confirm, dialog } = useConfirm()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<LeaveType | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const canWrite = user?.permissions.includes('LEAVE_TYPE_WRITE') ?? false

  const typesQuery = useQuery({
    queryKey: ['leave-types'],
    queryFn: () => fetchLeaveTypes(false),
    retry: false,
  })

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<TypeFormValues>({
    resolver: zodResolver(typeSchema),
    defaultValues: emptyType,
  })

  useEffect(() => {
    if (editing) {
      reset({
        leaveTypeCode: editing.leaveTypeCode,
        leaveTypeName: editing.leaveTypeName,
        paid: editing.paid,
        description: editing.description ?? '',
        active: editing.active,
      })
    } else {
      reset(emptyType)
    }
  }, [editing, reset])

  const saveMutation = useMutation({
    mutationFn: (values: TypeFormValues) => {
      const payload = {
        leaveTypeCode: values.leaveTypeCode.trim().toUpperCase(),
        leaveTypeName: values.leaveTypeName.trim(),
        paid: values.paid,
        description: values.description.trim() || null,
        active: values.active,
      }
      return editing
        ? updateLeaveType(editing.leaveTypeId, payload)
        : createLeaveType(payload)
    },
    onSuccess: () => {
      setFormError(null)
      setSuccessMessage(editing ? 'Leave type updated.' : 'Leave type created.')
      setEditing(null)
      reset(emptyType)
      queryClient.invalidateQueries({ queryKey: ['leave-types'] })
    },
    onError: (error) => {
      setSuccessMessage(null)
      setFormError(apiErrorMessage(error, 'Unable to save the leave type.'))
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deleteLeaveType,
    onSuccess: () => {
      setFormError(null)
      setSuccessMessage('Leave type deleted.')
      setEditing(null)
      queryClient.invalidateQueries({ queryKey: ['leave-types'] })
    },
    onError: (error) => {
      setSuccessMessage(null)
      setFormError(apiErrorMessage(error, 'Unable to delete the leave type.'))
    },
  })

  const types = typesQuery.data ?? []

  return (
    <RequirePermission permission="LEAVE_TYPE_READ">
      <div className="max-w-5xl mx-auto space-y-4">
        {dialog}
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">Leave Types</h1>
          <p className="text-text-secondary mt-1">
            Configure the leave categories available to employees, including paid and unpaid
            classifications.
          </p>
        </div>

        {canWrite && (
          <form
            onSubmit={handleSubmit((values) => {
              setFormError(null)
              setSuccessMessage(null)
              saveMutation.mutate(values)
            })}
            className="bg-white rounded-xl border border-border-default shadow-sm p-4 space-y-4"
            noValidate
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-text-primary">
                {editing ? `Edit leave type · ${editing.leaveTypeCode}` : 'New leave type'}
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
                label="Code"
                maxLength={40}
                error={errors.leaveTypeCode?.message}
                {...register('leaveTypeCode')}
              />
              <TextField
                label="Name"
                maxLength={100}
                error={errors.leaveTypeName?.message}
                {...register('leaveTypeName')}
              />
              <label className="flex items-center gap-2 text-sm font-medium text-text-secondary">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-border-default text-brand-blue"
                  {...register('paid')}
                />
                Paid leave
              </label>
              <label className="flex items-center gap-2 text-sm font-medium text-text-secondary">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-border-default text-brand-blue"
                  {...register('active')}
                />
                Active
              </label>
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
            {successMessage && (
              <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
                {successMessage}
              </div>
            )}
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90 disabled:opacity-60"
            >
              {editing ? 'Save changes' : 'Create leave type'}
            </button>
          </form>
        )}

        {typesQuery.isLoading && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 text-sm text-text-secondary">
            Loading leave types...
          </div>
        )}

        {typesQuery.isError && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
            <p className="text-sm text-red-700">Unable to load leave types.</p>
            <button
              type="button"
              onClick={() => typesQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              Retry
            </button>
          </div>
        )}

        {typesQuery.isSuccess && types.length === 0 && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 text-sm text-text-secondary">
            No leave types configured yet.
          </div>
        )}

        {typesQuery.isSuccess && types.length > 0 && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-border-default">
                <thead className="bg-surface-bg">
                  <tr>
                    {['Code', 'Name', 'Paid', 'Status', 'Description', ''].map(
                      (header) => (
                        <th
                          key={header || 'actions'}
                          scope="col"
                          className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-muted"
                        >
                          {header}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {types.map((type) => (
                    <tr key={type.leaveTypeId}>
                      <td className="px-4 py-3 text-sm font-medium text-text-primary">
                        {type.leaveTypeCode}
                      </td>
                      <td className="px-4 py-3 text-sm text-text-primary">
                        {type.leaveTypeName}
                      </td>
                      <td className="px-4 py-3 text-sm text-text-secondary">
                        {type.paid ? 'Paid' : 'Unpaid'}
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <span
                          className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${
                            type.active
                              ? 'bg-green-100 text-green-800'
                              : 'bg-surface-muted text-text-secondary'
                          }`}
                        >
                          {type.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm text-text-secondary">
                        {type.description || '-'}
                      </td>
                      <td className="px-4 py-3 text-right text-sm">
                        {canWrite && (
                          <div className="flex justify-end gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(type)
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
                                  title: 'Delete leave type?',
                                  description: `Delete ${type.leaveTypeName}? Existing requests keep their history.`,
                                  confirmLabel: 'Delete',
                                  tone: 'destructive',
                                })
                                if (confirmed) {
                                  deleteMutation.mutate(type.leaveTypeId)
                                }
                              }}
                              className="text-red-700 hover:underline"
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </RequirePermission>
  )
}
