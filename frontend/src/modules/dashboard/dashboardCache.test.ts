import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { invalidateDashboardCounts } from './dashboardCache'

describe('invalidateDashboardCounts', () => {
  it('invalidates both admin and manager dashboard count caches', () => {
    const queryClient = new QueryClient()
    const spy = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue()

    invalidateDashboardCounts(queryClient)

    expect(spy).toHaveBeenCalledWith({ queryKey: ['dashboard', 'admin'] })
    expect(spy).toHaveBeenCalledWith({ queryKey: ['dashboard', 'manager'] })
  })
})
