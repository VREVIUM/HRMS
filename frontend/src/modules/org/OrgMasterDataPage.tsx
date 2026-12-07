import { useState, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import type { PageResponse } from '../../types/auth'
import { useAuth } from '../../auth/AuthContext'
import { RequirePermission } from '../../components/RequirePermission'
import { useConfirm } from '../../components/ui/useConfirm'
import { Pagination } from '../../components/Pagination'
import { ActiveBadge } from '../../components/StatusBadge'
import { SelectField, TextAreaField, TextField } from '../../components/FormFields'

const PAGE_SIZE = 10

export interface MasterDataField {
  name: string
  label: string
  required?: boolean
  type?: 'text' | 'select' | 'textarea'
  options?: Array<{ value: string; label: string }>
  placeholder?: string
  maxLength?: number
  hint?: string
  validate?: (value: string) => string | null
}

export interface MasterDataColumn<T> {
  header: string
  render: (item: T) => ReactNode
}

interface MasterDataItem {
  active: boolean
  createdAt: string
}

interface OrgMasterDataPageProps<T extends MasterDataItem> {
  title: string
  description: string
  endpoint: string
  idKey: keyof T & string
  queryKey: string
  entityLabel: string
  entityLabelPlural: string
  readPermission: string
  writePermission: string
  columns: Array<MasterDataColumn<T>>
  fields: MasterDataField[]
  filterFields?: MasterDataField[]
  emptyValues: Record<string, string>
  toFormValues: (item: T) => Record<string, string>
  buildPayload: (values: Record<string, string>) => Record<string, unknown>
  onAfterMutation?: () => Promise<unknown> | void
}

export function OrgMasterDataPage<T extends MasterDataItem>({
  title,
  description,
  endpoint,
  idKey,
  queryKey,
  entityLabel,
  entityLabelPlural,
  readPermission,
  writePermission,
  columns,
  fields,
  filterFields = [],
  emptyValues,
  toFormValues,
  buildPayload,
  onAfterMutation,
}: OrgMasterDataPageProps<T>) {
  const { user } = useAuth()
  const { confirm, dialog } = useConfirm()
  const queryClient = useQueryClient()
  const canWrite = user?.permissions.includes(writePermission) ?? false

  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<T | null>(null)
  const [values, setValues] = useState<Record<string, string>>(emptyValues)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const listQuery = useQuery({
    queryKey: [queryKey, page, appliedSearch, filters],
    queryFn: async () => {
      const response = await api.get<PageResponse<T>>(endpoint, {
        params: {
          page,
          size: PAGE_SIZE,
          q: appliedSearch || undefined,
          ...Object.fromEntries(
            Object.entries(filters).filter(([, value]) => value !== '')
          ),
        },
      })
      return response.data
    },
  })

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: [queryKey] })
    await onAfterMutation?.()
  }

  const saveMutation = useMutation({
    mutationFn: async (formValues: Record<string, string>) => {
      const payload = buildPayload(formValues)
      if (editing) {
        await api.put(`${endpoint}/${String(editing[idKey])}`, payload)
      } else {
        await api.post(endpoint, payload)
      }
    },
    onSuccess: async () => {
      setFormOpen(false)
      setEditing(null)
      setFormError(null)
      setActionError(null)
      await invalidate()
    },
    onError: (error) => {
      setFormError(apiErrorMessage(error, `Unable to save the ${entityLabel.toLowerCase()}.`))
    },
  })

  const statusMutation = useMutation({
    mutationFn: async (item: T) => {
      await api.patch(`${endpoint}/${String(item[idKey])}/status`, {
        status: item.active ? 'INACTIVE' : 'ACTIVE',
      })
    },
    onSuccess: async () => {
      setActionError(null)
      await invalidate()
    },
    onError: (error) => {
      setActionError(
        apiErrorMessage(error, `Unable to update the ${entityLabel.toLowerCase()} status.`)
      )
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async (item: T) => {
      await api.delete(`${endpoint}/${String(item[idKey])}`)
    },
    onSuccess: async () => {
      setActionError(null)
      await invalidate()
    },
    onError: (error) => {
      setActionError(apiErrorMessage(error, `Unable to delete the ${entityLabel.toLowerCase()}.`))
    },
  })

  const openCreate = () => {
    setEditing(null)
    setValues({ ...emptyValues })
    setFieldErrors({})
    setFormError(null)
    setFormOpen(true)
  }

  const openEdit = (item: T) => {
    setEditing(item)
    setValues(toFormValues(item))
    setFieldErrors({})
    setFormError(null)
    setFormOpen(true)
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const nextErrors: Record<string, string> = {}
    for (const field of fields) {
      const value = (values[field.name] ?? '').trim()
      if (field.required && value === '') {
        nextErrors[field.name] = `${field.label} is required`
        continue
      }
      if (field.validate) {
        const message = value === '' ? null : field.validate(value)
        if (message) {
          nextErrors[field.name] = message
        }
      }
    }
    setFieldErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      return
    }
    setFormError(null)
    saveMutation.mutate(values)
  }

  const handleDelete = async (item: T) => {
    const confirmed = await confirm({
      title: `Delete ${entityLabel.toLowerCase()}?`,
      description: 'This action cannot be undone from the UI.',
      confirmLabel: 'Delete',
      tone: 'destructive',
    })
    if (confirmed) {
      deleteMutation.mutate(item)
    }
  }

  return (
    <RequirePermission permission={readPermission}>
      <div className="max-w-6xl mx-auto space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-text-primary">{title}</h1>
            <p className="text-text-secondary mt-1">{description}</p>
          </div>
          {canWrite && (
            <button
              type="button"
              onClick={openCreate}
              className="px-4 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              New {entityLabel.toLowerCase()}
            </button>
          )}
        </div>

        {actionError && (
          <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-red-800 text-sm">{actionError}</p>
          </div>
        )}

        <form
          className="bg-white rounded-xl border border-border-default shadow-sm p-4"
          onSubmit={(event) => {
            event.preventDefault()
            setAppliedSearch(search.trim())
            setPage(0)
          }}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <TextField
                label={`Search ${entityLabelPlural.toLowerCase()}`}
                name={`${queryKey}-search`}
                value={search}
                maxLength={150}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Code or name"
              />
            </div>
            {filterFields.map((field) => (
              <div key={field.name} className="sm:w-52">
                <SelectField
                  label={field.label}
                  name={`${queryKey}-filter-${field.name}`}
                  value={filters[field.name] ?? ''}
                  placeholder={field.placeholder ?? 'All'}
                  options={field.options ?? []}
                  onChange={(value) => {
                    setFilters((current) => ({ ...current, [field.name]: value }))
                    setPage(0)
                  }}
                />
              </div>
            ))}
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              Search
            </button>
          </div>
        </form>

        {formOpen && (
          <form
            onSubmit={handleSubmit}
            aria-label={editing ? `Edit ${entityLabel}` : `New ${entityLabel}`}
            className="bg-white rounded-xl border border-border-default shadow-sm p-4 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-text-primary">
                {editing ? `Edit ${entityLabel.toLowerCase()}` : `New ${entityLabel.toLowerCase()}`}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="text-sm text-text-muted hover:text-text-primary"
              >
                Cancel
              </button>
            </div>
            {formError && (
              <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg">
                <p className="text-red-800 text-sm">{formError}</p>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {fields.map((field) => {
                const value = values[field.name] ?? ''
                const error = fieldErrors[field.name]
                const change = (next: string) =>
                  setValues((current) => ({ ...current, [field.name]: next }))
                if (field.type === 'select') {
                  return (
                    <SelectField
                      key={field.name}
                      label={`${field.label}${field.required ? ' *' : ''}`}
                      name={`${queryKey}-form-${field.name}`}
                      value={value}
                      options={field.options ?? []}
                      placeholder={field.placeholder ?? 'Select an option'}
                      error={error}
                      hint={field.hint}
                      onChange={change}
                    />
                  )
                }
                if (field.type === 'textarea') {
                  return (
                    <div key={field.name} className="sm:col-span-2">
                      <TextAreaField
                        label={`${field.label}${field.required ? ' *' : ''}`}
                        name={`${queryKey}-form-${field.name}`}
                        value={value}
                        rows={3}
                        maxLength={field.maxLength}
                        placeholder={field.placeholder}
                        error={error}
                        onChange={change}
                      />
                    </div>
                  )
                }
                return (
                  <TextField
                    key={field.name}
                    label={`${field.label}${field.required ? ' *' : ''}`}
                    name={`${queryKey}-form-${field.name}`}
                    value={value}
                    maxLength={field.maxLength}
                    placeholder={field.placeholder}
                    error={error}
                    hint={field.hint}
                    onChange={(event) => change(event.target.value)}
                  />
                )
              })}
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saveMutation.isPending}
                className="px-4 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90 disabled:opacity-50"
              >
                {saveMutation.isPending ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        )}

        {listQuery.isLoading && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 text-text-secondary">
            Loading {entityLabelPlural.toLowerCase()}...
          </div>
        )}

        {listQuery.isError && (
          <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
            <p className="text-red-700 text-sm">
              Unable to load {entityLabelPlural.toLowerCase()}.
            </p>
            <button
              type="button"
              onClick={() => listQuery.refetch()}
              className="mt-3 px-3 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90"
            >
              Retry
            </button>
          </div>
        )}

        {listQuery.data && (
          <>
            <div className="bg-white rounded-xl border border-border-default shadow-sm overflow-x-auto">
              <table className="min-w-full divide-y divide-border-default text-sm">
                <thead className="bg-surface-bg">
                  <tr>
                    {columns.map((column) => (
                      <th
                        key={column.header}
                        className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-muted"
                      >
                        {column.header}
                      </th>
                    ))}
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-muted">Status</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-muted">Created</th>
                    {canWrite && (
                      <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-text-muted">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {listQuery.data.content.length === 0 ? (
                    <tr>
                      <td
                        colSpan={columns.length + 2 + (canWrite ? 1 : 0)}
                        className="px-4 py-6 text-center text-text-muted"
                      >
                        No {entityLabelPlural.toLowerCase()} found.
                      </td>
                    </tr>
                  ) : (
                    listQuery.data.content.map((item) => (
                      <tr key={String(item[idKey])}>
                        {columns.map((column) => (
                          <td key={column.header} className="px-4 py-3 text-text-secondary">
                            {column.render(item)}
                          </td>
                        ))}
                        <td className="px-4 py-3">
                          <ActiveBadge active={item.active} />
                        </td>
                        <td className="px-4 py-3 text-text-secondary">
                          {new Date(item.createdAt).toLocaleDateString()}
                        </td>
                        {canWrite && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEdit(item)}
                              className="px-2 py-1 text-xs font-medium text-brand-blue bg-brand-blue/5 rounded-lg hover:bg-brand-blue/10"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => statusMutation.mutate(item)}
                              disabled={statusMutation.isPending}
                              className="ml-2 px-2 py-1 text-xs font-medium text-amber-800 bg-amber-50 rounded-lg hover:bg-amber-100 disabled:opacity-50"
                            >
                              {item.active ? 'Deactivate' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item)}
                              disabled={deleteMutation.isPending}
                              className="ml-2 px-2 py-1 text-xs font-medium text-red-700 bg-red-50 rounded-lg hover:bg-red-100 disabled:opacity-50"
                            >
                              Delete
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              page={listQuery.data.page}
              totalPages={listQuery.data.totalPages}
              totalElements={listQuery.data.totalElements}
              entityLabel={entityLabelPlural.toLowerCase()}
              onPageChange={setPage}
            />
          </>
        )}
        {dialog}
      </div>
    </RequirePermission>
  )
}
