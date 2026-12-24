import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { AxiosResponse } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PlatformTenantsPage } from './PlatformTenantsPage'
import { api } from '../../services/api'

const authState = vi.hoisted(() => ({
  roles: ['PLATFORM_ADMIN'] as string[],
}))

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({
    user: {
      userId: 'platform-1',
      tenantId: null,
      tenantSlug: null,
      email: 'platform@example.com',
      fullName: 'Platform Admin',
      roles: authState.roles,
      permissions: [],
      emailVerified: true,
    },
  }),
}))

vi.mock('../../components/ui/toastContext', () => ({
  useToast: () => ({ push: vi.fn() }),
}))

vi.mock('../../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))

const tenant = {
  tenantId: 'tenant-1',
  slug: 'acme',
  displayName: 'Acme Pvt Ltd',
  businessEmail: 'hello@acme.example',
  status: 2,
  createdAt: '2026-11-01T00:00:00Z',
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <PlatformTenantsPage />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

describe('PlatformTenantsPage status history', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    authState.roles = ['PLATFORM_ADMIN']
  })

  it('loads and shows the tenant status history on row detail', async () => {
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === '/platform/tenants') {
        return Promise.resolve({
          data: { content: [tenant], page: 0, size: 10, totalElements: 1, totalPages: 1 },
        } as AxiosResponse)
      }
      if (url === '/platform/tenants/tenant-1/status-history') {
        return Promise.resolve({
          data: [
            {
              statusChangeId: 'change-1',
              tenantId: 'tenant-1',
              fromStatus: 1,
              toStatus: 2,
              changedReason: 'Non-payment',
              changedBy: 'platform-1',
              createdAt: '2026-12-01T10:00:00Z',
            },
          ],
        } as AxiosResponse)
      }
      return Promise.reject(new Error(`unexpected GET ${url}`))
    })
    const actor = userEvent.setup()
    renderPage()

    expect(await screen.findByText('Acme Pvt Ltd')).toBeInTheDocument()
    await actor.click(screen.getByRole('button', { name: 'History' }))

    expect(await screen.findByText('Status history · Acme Pvt Ltd')).toBeInTheDocument()
    expect(await screen.findByText('Active → Suspended')).toBeInTheDocument()
    expect(screen.getByText('Non-payment')).toBeInTheDocument()
  })

  it('offers tenant export and offboarding actions', async () => {
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === '/platform/tenants') {
        return Promise.resolve({
          data: { content: [tenant], page: 0, size: 10, totalElements: 1, totalPages: 1 },
        } as AxiosResponse)
      }
      if (url === '/platform/tenants/tenant-1/export') {
        return Promise.resolve({ data: new Blob(['{}']) } as AxiosResponse)
      }
      return Promise.reject(new Error(`unexpected GET ${url}`))
    })
    vi.mocked(api.post).mockResolvedValue({ data: {} } as AxiosResponse)
    Object.assign(URL, {
      createObjectURL: vi.fn().mockReturnValue('blob:tenant'),
      revokeObjectURL: vi.fn(),
    })
    const actor = userEvent.setup()
    renderPage()

    expect(await screen.findByText('Acme Pvt Ltd')).toBeInTheDocument()
    await actor.click(screen.getByRole('button', { name: 'Export' }))
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/platform/tenants/tenant-1/export', {
        responseType: 'blob',
      })
    })
    await actor.click(screen.getByRole('button', { name: 'Offboard' }))
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/platform/tenants/tenant-1/offboard', {
        reason: 'Offboarding requested by platform administrator',
        graceDays: 30,
      })
    })
  })

  it('denies access to non-platform roles without calling the API', () => {
    authState.roles = ['TENANT_ADMIN']
    renderPage()

    expect(screen.getByText('Access denied')).toBeInTheDocument()
    expect(api.get).not.toHaveBeenCalled()
  })
})
