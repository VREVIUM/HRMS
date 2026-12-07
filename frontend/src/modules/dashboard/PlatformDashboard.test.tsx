import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import type { AxiosResponse } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PlatformDashboard } from './PlatformDashboard'
import { api } from '../../services/api'
import type { PlatformDashboard as PlatformDashboardData } from './types'

vi.mock('../../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}))

const dashboard: PlatformDashboardData = {
  tenants: { totalTenants: 3, activeTenants: 2, suspendedTenants: 1, inactiveTenants: 0 },
  recentTenants: [
    {
      tenantId: 'tenant-1',
      slug: 'acme',
      displayName: 'Acme Corp',
      status: 1,
      createdAt: '2026-12-01T10:00:00Z',
    },
    {
      tenantId: 'tenant-2',
      slug: 'paused',
      displayName: 'Paused Corp',
      status: 2,
      createdAt: '2026-12-02T10:00:00Z',
    },
  ],
}

describe('PlatformDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders tenant counts and the recent tenant list', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: dashboard } as AxiosResponse)
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    })
    render(
      <QueryClientProvider client={queryClient}>
        <PlatformDashboard />
      </QueryClientProvider>
    )

    expect(await screen.findByText('Total tenants')).toBeInTheDocument()
    expect(screen.getByText('Acme Corp')).toBeInTheDocument()
    expect(screen.getByText('Paused Corp')).toBeInTheDocument()
    expect(screen.getByText('Suspended')).toBeInTheDocument()
    expect(api.get).toHaveBeenCalledWith('/dashboard/platform')
  })
})
