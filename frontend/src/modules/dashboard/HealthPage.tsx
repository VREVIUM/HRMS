import { useHealth } from '../../hooks/useHealth'

export function HealthPage() {
  const { data, isLoading, isError, error, refetch } = useHealth()

  if (isLoading) {
    return (
      <div className="max-w-2xl mx-auto">
        <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
          <h2 className="text-lg font-semibold text-text-primary mb-4">System Health</h2>
          <div className="flex items-center space-x-3">
            <svg
              className="animate-spin h-6 w-6 text-brand-blue"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
            <span className="text-text-secondary">Checking system health...</span>
          </div>
        </div>
      </div>
    )
  }

  if (isError) {
    return (
      <div className="max-w-2xl mx-auto">
        <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
          <h2 className="text-lg font-semibold text-text-primary mb-4">System Health</h2>
          <div className="flex items-center space-x-3 text-red-600">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
            <span>Failed to connect to backend</span>
          </div>
          <p className="text-sm text-text-muted mt-2">
            {error instanceof Error ? error.message : 'Unknown error'}
          </p>
          <button
            onClick={() => refetch()}
            className="mt-4 px-4 py-2 text-sm font-medium text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90 transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-2xl mx-auto">
      <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
        <h2 className="text-lg font-semibold text-text-primary mb-4">System Health</h2>
        <div className="flex items-center space-x-3 text-green-600">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <span className="font-medium">System is healthy</span>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-text-muted">Status</dt>
            <dd className="font-medium text-text-primary capitalize">{data?.status?.toLowerCase()}</dd>
          </div>
          <div>
            <dt className="text-text-muted">Service</dt>
            <dd className="font-medium text-text-primary">{data?.service}</dd>
          </div>
        </dl>
        <button
          onClick={() => refetch()}
          className="mt-4 px-4 py-2 text-sm font-medium text-brand-blue bg-brand-blue/5 rounded-lg hover:bg-brand-blue/10 transition-colors"
        >
          Refresh
        </button>
      </div>
    </div>
  )
}