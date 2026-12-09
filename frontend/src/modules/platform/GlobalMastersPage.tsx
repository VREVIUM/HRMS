import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { DataTable, type Column } from '../../components/ui/DataTable'
import { PageHeader } from '../../components/ui/PageHeader'
import { Tabs } from '../../components/ui/Tabs'
import { TextField } from '../../components/FormFields'
import {
  fetchCities,
  fetchCountries,
  fetchMasterRows,
  fetchStates,
  type CityRow,
  type Country,
  type MasterRow,
  type StateRow,
} from './api'

type TabId =
  | 'countries'
  | 'states'
  | 'cities'
  | 'employment-types'
  | 'genders'
  | 'marital-statuses'
  | 'leave-categories'
  | 'punch-types'
  | 'attendance-statuses'

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'countries', label: 'Countries' },
  { id: 'states', label: 'States' },
  { id: 'cities', label: 'Cities' },
  { id: 'employment-types', label: 'Employment Types' },
  { id: 'genders', label: 'Genders' },
  { id: 'marital-statuses', label: 'Marital Statuses' },
  { id: 'leave-categories', label: 'Leave Categories' },
  { id: 'punch-types', label: 'Punch Types' },
  { id: 'attendance-statuses', label: 'Attendance Statuses' },
]

/**
 * TAB_CONFIG maps each coded-master tab to its API path. The endpoint shape is
 * uniform across these masters, so one panel renders all of them.
 */
const CODED_TABS: Record<string, { listPath: string; title: string; hint: string }> = {
  'employment-types': {
    listPath: 'employment-types',
    title: 'Employment types',
    hint: 'Global employment types tenants can reference.',
  },
  genders: {
    listPath: 'genders',
    title: 'Genders',
    hint: 'Gender values used on employee and family records.',
  },
  'marital-statuses': {
    listPath: 'marital-statuses',
    title: 'Marital statuses',
    hint: 'Marital status values used on employee records.',
  },
  'leave-categories': {
    listPath: 'leave-categories',
    title: 'Leave categories',
    hint: 'Statutory and non-statutory leave categories.',
  },
  'punch-types': {
    listPath: 'punch-types',
    title: 'Punch types',
    hint: 'Sources an attendance punch can originate from.',
  },
  'attendance-statuses': {
    listPath: 'attendance-statuses',
    title: 'Attendance statuses',
    hint: 'Global attendance status catalog.',
  },
}

const inputClassName =
  'mt-1 block w-full rounded-lg border border-border-default px-3 py-2 text-sm text-text-primary shadow-sm'

function PanelShell({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <Card className="space-y-4" padded={false}>
      <div className="border-b border-border-subtle px-5 py-3">
        <h2 className="text-base font-semibold text-text-primary">{title}</h2>
        <p className="mt-0.5 text-sm text-text-secondary">{description}</p>
      </div>
      <div className="px-5 pb-5">{children}</div>
    </Card>
  )
}

function useInvalidate(keys: string[]) {
  const queryClient = useQueryClient()
  return () => {
    for (const key of keys) {
      void queryClient.invalidateQueries({ queryKey: [key] })
    }
  }
}

function CountriesPanel() {
  const invalidate = useInvalidate(['platform-countries'])
  const [isoCode, setIsoCode] = useState('')
  const [iso3Code, setIso3Code] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const countriesQuery = useQuery({ queryKey: ['platform-countries'], queryFn: fetchCountries })

  const createMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post<Country>('/platform/countries', {
        isoCode,
        iso3Code,
        name,
      })
      return response.data
    },
    onSuccess: () => {
      setIsoCode('')
      setIso3Code('')
      setName('')
      setError(null)
      invalidate()
    },
    onError: (mutationError) => {
      setError(apiErrorMessage(mutationError, 'Unable to create the country.'))
    },
  })

  const columns: Column<Country>[] = [
    { key: 'iso', header: 'ISO', render: (row) => <span className="font-mono">{row.isoCode}</span> },
    {
      key: 'iso3',
      header: 'ISO3',
      render: (row) => <span className="font-mono text-text-secondary">{row.iso3Code}</span>,
    },
    { key: 'name', header: 'Name', render: (row) => row.name },
    {
      key: 'default',
      header: 'Default',
      render: (row) =>
        row.isDefault ? <Badge tone="info">Default</Badge> : <span className="text-text-muted">—</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge tone={row.active ? 'success' : 'neutral'}>{row.active ? 'Active' : 'Inactive'}</Badge>
      ),
    },
  ]

  return (
    <PanelShell
      title="Countries"
      description="ISO 3166-1 country master shared by every tenant."
    >
      <form
        className="grid gap-3 sm:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault()
          setError(null)
          createMutation.mutate()
        }}
      >
        <TextField
          label="ISO code"
          name="countryIsoCode"
          maxLength={2}
          value={isoCode}
          onChange={(event) => setIsoCode(event.target.value.toUpperCase())}
        />
        <TextField
          label="ISO3 code"
          name="countryIso3Code"
          maxLength={3}
          value={iso3Code}
          onChange={(event) => setIso3Code(event.target.value.toUpperCase())}
        />
        <TextField
          label="Name"
          name="countryName"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="flex items-end">
          <Button type="submit" loading={createMutation.isPending}>
            Add country
          </Button>
        </div>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="mt-4">
        <DataTable
          data={countriesQuery.data}
          columns={columns}
          rowKey={(row) => row.countryId}
          loading={countriesQuery.isLoading}
          error={countriesQuery.isError ? countriesQuery.error : undefined}
          onRetry={() => countriesQuery.refetch()}
          caption="Countries"
          empty={{ title: 'No countries found.' }}
        />
      </div>
    </PanelShell>
  )
}

function StatesPanel() {
  const [countryCode, setCountryCode] = useState('IN')
  const invalidateCountries = useInvalidate(['platform-countries'])
  const queryClient = useQueryClient()
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const countriesQuery = useQuery({ queryKey: ['platform-countries'], queryFn: fetchCountries })
  const statesQuery = useQuery({
    queryKey: ['platform-states', countryCode],
    queryFn: () => fetchStates(countryCode),
    enabled: Boolean(countryCode),
  })

  const createMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post<StateRow>('/platform/states', { countryCode, code, name })
      return response.data
    },
    onSuccess: () => {
      setCode('')
      setName('')
      setError(null)
      void queryClient.invalidateQueries({ queryKey: ['platform-states', countryCode] })
      invalidateCountries()
    },
    onError: (mutationError) => {
      setError(apiErrorMessage(mutationError, 'Unable to create the state.'))
    },
  })

  const columns: Column<StateRow>[] = [
    { key: 'code', header: 'Code', render: (row) => <span className="font-mono">{row.code}</span> },
    { key: 'name', header: 'Name', render: (row) => row.name },
    {
      key: 'type',
      header: 'Type',
      render: (row) => (
        <Badge tone={row.stateType === 'UNION_TERRITORY' ? 'warning' : 'neutral'}>
          {row.stateType === 'UNION_TERRITORY' ? 'Union territory' : 'State'}
        </Badge>
      ),
    },
  ]

  return (
    <PanelShell title="States and union territories" description="States belong to one country.">
      <form
        className="grid gap-3 sm:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault()
          setError(null)
          createMutation.mutate()
        }}
      >
        <label className="block text-sm font-medium text-text-secondary">
          Country
          <select
            className={inputClassName}
            value={countryCode}
            onChange={(event) => setCountryCode(event.target.value)}
          >
            {(countriesQuery.data ?? []).map((country) => (
              <option key={country.isoCode} value={country.isoCode}>
                {country.name}
              </option>
            ))}
          </select>
        </label>
        <TextField
          label="Code"
          name="stateCode"
          maxLength={10}
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
        />
        <TextField
          label="Name"
          name="stateName"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="flex items-end">
          <Button type="submit" loading={createMutation.isPending}>
            Add state
          </Button>
        </div>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="mt-4">
        <DataTable
          data={statesQuery.data}
          columns={columns}
          rowKey={(row) => row.stateId}
          loading={statesQuery.isLoading}
          error={statesQuery.isError ? statesQuery.error : undefined}
          onRetry={() => statesQuery.refetch()}
          caption="States"
          empty={{ title: 'No states found for this country.' }}
        />
      </div>
    </PanelShell>
  )
}

function CitiesPanel() {
  const [countryCode, setCountryCode] = useState('IN')
  const [stateId, setStateId] = useState('')
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [pinCode, setPinCode] = useState('')
  const [error, setError] = useState<string | null>(null)

  const countriesQuery = useQuery({ queryKey: ['platform-countries'], queryFn: fetchCountries })
  const statesQuery = useQuery({
    queryKey: ['platform-states', countryCode],
    queryFn: () => fetchStates(countryCode),
    enabled: Boolean(countryCode),
  })
  const citiesQuery = useQuery({
    queryKey: ['platform-cities', stateId],
    queryFn: () => fetchCities(stateId),
    enabled: Boolean(stateId),
  })

  const createMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post<CityRow>('/platform/cities', { stateId, name, pinCode })
      return response.data
    },
    onSuccess: () => {
      setName('')
      setPinCode('')
      setError(null)
      void queryClient.invalidateQueries({ queryKey: ['platform-cities', stateId] })
    },
    onError: (mutationError) => {
      setError(apiErrorMessage(mutationError, 'Unable to create the city.'))
    },
  })

  const columns: Column<CityRow>[] = [
    { key: 'name', header: 'City', render: (row) => row.name },
    {
      key: 'pin',
      header: 'PIN code',
      render: (row) => <span className="font-mono">{row.pinCode ?? '—'}</span>,
    },
    { key: 'state', header: 'State', render: (row) => row.stateName },
  ]

  return (
    <PanelShell title="Cities" description="City master with optional PIN code mapping.">
      <form
        className="grid gap-3 sm:grid-cols-5"
        onSubmit={(event) => {
          event.preventDefault()
          setError(null)
          createMutation.mutate()
        }}
      >
        <label className="block text-sm font-medium text-text-secondary">
          Country
          <select
            className={inputClassName}
            value={countryCode}
            onChange={(event) => {
              setCountryCode(event.target.value)
              setStateId('')
            }}
          >
            {(countriesQuery.data ?? []).map((country) => (
              <option key={country.isoCode} value={country.isoCode}>
                {country.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-text-secondary">
          State
          <select
            className={inputClassName}
            value={stateId}
            onChange={(event) => setStateId(event.target.value)}
          >
            <option value="">Select a state</option>
            {(statesQuery.data ?? []).map((state) => (
              <option key={state.stateId} value={state.stateId}>
                {state.name}
              </option>
            ))}
          </select>
        </label>
        <TextField
          label="City name"
          name="cityName"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <TextField
          label="PIN code"
          name="cityPinCode"
          maxLength={6}
          value={pinCode}
          onChange={(event) => setPinCode(event.target.value)}
        />
        <div className="flex items-end">
          <Button type="submit" loading={createMutation.isPending} disabled={!stateId}>
            Add city
          </Button>
        </div>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="mt-4">
        <DataTable
          data={stateId ? citiesQuery.data : []}
          columns={columns}
          rowKey={(row) => row.cityId}
          loading={Boolean(stateId) && citiesQuery.isLoading}
          error={citiesQuery.isError ? citiesQuery.error : undefined}
          onRetry={() => citiesQuery.refetch()}
          caption="Cities"
          empty={{
            title: stateId ? 'No cities for this state yet.' : 'Select a state to list its cities.',
          }}
        />
      </div>
    </PanelShell>
  )
}

function CodedMasterPanel({ tabId }: { tabId: string }) {
  const config = CODED_TABS[tabId]
  const queryClient = useQueryClient()
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const listQuery = useQuery({
    queryKey: ['platform-master', config.listPath],
    queryFn: () => fetchMasterRows(config.listPath),
  })

  const createMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post<MasterRow>(`/platform/${config.listPath}`, { code, name })
      return response.data
    },
    onSuccess: () => {
      setCode('')
      setName('')
      setError(null)
      void queryClient.invalidateQueries({ queryKey: ['platform-master', config.listPath] })
    },
    onError: (mutationError) => {
      setError(apiErrorMessage(mutationError, 'Unable to create this master value.'))
    },
  })

  const toggleMutation = useMutation({
    mutationFn: async (row: MasterRow) => {
      await api.put(`/platform/${config.listPath}/${row.id}`, {
        code: row.code,
        name: row.name,
        description: row.description,
        active: !row.active,
      })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['platform-master', config.listPath] })
    },
    onError: (mutationError) => {
      setError(apiErrorMessage(mutationError, 'Unable to update this master value.'))
    },
  })

  const columns: Column<MasterRow>[] = [
    { key: 'code', header: 'Code', render: (row) => <span className="font-mono">{row.code}</span> },
    { key: 'name', header: 'Name', render: (row) => row.name },
    { key: 'description', header: 'Description', render: (row) => row.description ?? '—' },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge tone={row.active ? 'success' : 'neutral'}>{row.active ? 'Active' : 'Inactive'}</Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => toggleMutation.mutate(row)}
          disabled={toggleMutation.isPending}
        >
          {row.active ? 'Deactivate' : 'Activate'}
        </Button>
      ),
    },
  ]

  return (
    <PanelShell title={config.title} description={config.hint}>
      <form
        className="grid gap-3 sm:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault()
          setError(null)
          createMutation.mutate()
        }}
      >
        <TextField
          label="Code"
          name={`${config.listPath}-code`}
          maxLength={40}
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
        />
        <TextField
          label="Name"
          name={`${config.listPath}-name`}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="flex items-end">
          <Button type="submit" loading={createMutation.isPending}>
            Add value
          </Button>
        </div>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="mt-4">
        <DataTable
          data={listQuery.data}
          columns={columns}
          rowKey={(row) => row.id}
          loading={listQuery.isLoading}
          error={listQuery.isError ? listQuery.error : undefined}
          onRetry={() => listQuery.refetch()}
          caption={config.title}
          empty={{ title: 'No values configured yet.' }}
        />
      </div>
    </PanelShell>
  )
}

export function GlobalMastersPage() {
  const [activeTab, setActiveTab] = useState<TabId>('countries')

  return (
    <div className="space-y-4">
      <PageHeader
        title="Global Masters"
        description="Platform-owned reference data shared by every tenant. Writes here affect the whole platform."
      />
      <Tabs
        tabs={TABS}
        value={activeTab}
        onChange={(id) => setActiveTab(id as TabId)}
        ariaLabel="Global master categories"
      />
      <div role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`}>
        {activeTab === 'countries' && <CountriesPanel />}
        {activeTab === 'states' && <StatesPanel />}
        {activeTab === 'cities' && <CitiesPanel />}
        {CODED_TABS[activeTab] && <CodedMasterPanel tabId={activeTab} />}
      </div>
    </div>
  )
}
