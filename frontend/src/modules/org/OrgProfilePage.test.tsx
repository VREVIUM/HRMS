import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AxiosResponse } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { OrgProfilePage } from './OrgProfilePage'
import { api } from '../../services/api'
import type { OrganizationProfile } from '../../types/org'

vi.mock('../../services/api', () => ({
  api: {
    get: vi.fn(),
    put: vi.fn(),
  },
}))

const authState = vi.hoisted(() => ({
  permissions: [] as string[],
}))

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({
    user: {
      userId: 'user-1',
      tenantId: 'tenant-1',
      tenantSlug: 'acme',
      email: 'admin@example.com',
      fullName: 'Admin User',
      roles: ['TENANT_ADMIN'],
      permissions: authState.permissions,
      emailVerified: true,
    },
    status: 'authenticated',
    login: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn(),
  }),
}))

const profile: OrganizationProfile = {
  organizationProfileId: 'profile-1',
  tenantId: 'tenant-1',
  legalName: 'Acme Corp',
  logoUrl: null,
  website: 'https://acme.example',
  businessEmail: 'hello@acme.example',
  contactNumber: '+91 90000 00000',
  addressLine1: '1 MG Road',
  addressLine2: null,
  city: 'Pune',
  state: 'Maharashtra',
  pinCode: '411001',
  country: 'IN',
  timezone: 'Asia/Kolkata',
  dateFormat: 'DD-MM-YYYY',
  weekStart: 1,
  financialYearStartMonth: 4,
  defaultWorkingDays: 5,
  employeeCodePrefix: 'VRE',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <OrgProfilePage />
    </QueryClientProvider>
  )
}

describe('OrgProfilePage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    authState.permissions = ['ORG_PROFILE_READ', 'ORG_PROFILE_WRITE']
    vi.mocked(api.get).mockResolvedValue({ data: profile } as AxiosResponse)
  })

  it('loads the profile into the form', async () => {
    renderPage()

    expect(await screen.findByDisplayValue('Acme Corp')).toBeInTheDocument()
    expect(screen.getByDisplayValue('VRE')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Asia/Kolkata')).toBeInTheDocument()
  })

  it('saves edited profile values', async () => {
    const user = userEvent.setup()
    vi.mocked(api.put).mockResolvedValue({
      data: { ...profile, legalName: 'Acme Updated' },
    } as AxiosResponse)
    renderPage()

    const legalName = await screen.findByDisplayValue('Acme Corp')
    await user.clear(legalName)
    await user.type(legalName, 'Acme Updated')
    await user.click(screen.getByRole('button', { name: 'Save profile' }))

    await waitFor(() => {
      expect(api.put).toHaveBeenCalledWith(
        '/org/profile',
        expect.objectContaining({
          legalName: 'Acme Updated',
          employeeCodePrefix: 'VRE',
          timezone: 'Asia/Kolkata',
        })
      )
    })
    expect(await screen.findByText('Organization profile saved.')).toBeInTheDocument()
  })

  it('renders read-only when the write permission is missing', async () => {
    authState.permissions = ['ORG_PROFILE_READ']
    renderPage()

    expect(await screen.findByDisplayValue('Acme Corp')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Save profile' })).not.toBeInTheDocument()
    expect(
      screen.getByText('You have read-only access to the organization profile.')
    ).toBeInTheDocument()
  })

  it('shows a retry state when the profile cannot be loaded', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('network down'))
    renderPage()

    expect(await screen.findByText('Unable to load the organization profile.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })
})
