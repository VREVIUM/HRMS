import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, RefreshCw } from 'lucide-react'
import { api } from '../../services/api'
import type { OrgChartNode } from '../../types/org'
import { RequirePermission } from '../../components/RequirePermission'
import { PageHeader } from '../../components/ui/PageHeader'
import { Card } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorState } from '../../components/ui/ErrorState'
import { SkeletonText } from '../../components/ui/Skeleton'

export function OrgChartPage() {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})

  const chartQuery = useQuery({
    queryKey: ['org-chart'],
    queryFn: async () => {
      const response = await api.get<OrgChartNode[]>('/org/chart')
      return response.data
    },
  })

  const toggle = (employeeId: string) => {
    setCollapsed((current) => ({ ...current, [employeeId]: !current[employeeId] }))
  }

  const nodeCount = (nodes: OrgChartNode[]): number =>
    nodes.reduce((total, node) => total + 1 + nodeCount(node.children), 0)

  return (
    <RequirePermission permission="ORG_CHART_READ">
      <div className="space-y-4">
        <PageHeader
          title="Organization Chart"
          description="Reporting hierarchy across the whole tenant, refreshed whenever reporting lines change."
          meta={
            chartQuery.data ? `${nodeCount(chartQuery.data)} employees in the chart` : undefined
          }
          actions={
            <Button
              variant="secondary"
              onClick={() => chartQuery.refetch()}
              loading={chartQuery.isFetching}
            >
              <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Refresh
            </Button>
          }
        />

        {chartQuery.isLoading && (
          <Card className="p-6" padded={false}>
            <SkeletonText lines={6} />
          </Card>
        )}

        {chartQuery.isError && (
          <Card className="p-6" padded={false}>
            <ErrorState
              error={chartQuery.error}
              fallback="Unable to load the organization chart. Try again in a moment."
              onRetry={() => chartQuery.refetch()}
            />
          </Card>
        )}

        {chartQuery.data && chartQuery.data.length === 0 && (
          <Card className="p-6" padded={false}>
            <EmptyState
              title="No reporting lines yet"
              description="Assign a reporting manager to employees and the chart will build itself."
            />
          </Card>
        )}

        {chartQuery.data && chartQuery.data.length > 0 && (
          <Card className="overflow-x-auto p-6" padded={false}>
            <ul className="min-w-max space-y-6">
              {chartQuery.data.map((node) => (
                <ChartBranch
                  key={node.employeeId}
                  node={node}
                  collapsed={collapsed}
                  onToggle={toggle}
                />
              ))}
            </ul>
          </Card>
        )}
      </div>
    </RequirePermission>
  )
}

function ChartBranch({
  node,
  collapsed,
  onToggle,
}: {
  node: OrgChartNode
  collapsed: Record<string, boolean>
  onToggle: (employeeId: string) => void
}) {
  const isCollapsed = collapsed[node.employeeId] ?? false
  const hasChildren = node.children.length > 0

  return (
    <li className="relative">
      <div className="flex items-center gap-1">
        {hasChildren ? (
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={!isCollapsed}
            aria-label={
              isCollapsed
                ? `Expand reports of ${node.fullName}`
                : `Collapse reports of ${node.fullName}`
            }
            onClick={() => onToggle(node.employeeId)}
            className="shrink-0"
          >
            {isCollapsed ? (
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        ) : (
          <span className="inline-block w-9" aria-hidden="true" />
        )}

        <div className="w-64 rounded-xl border border-border-default bg-surface-primary p-3 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-text-primary">
                {node.fullName}
              </p>
              <p className="truncate text-xs text-text-muted">{node.employeeCode}</p>
            </div>
            <Badge
              tone={
                node.employmentStatus === 'ACTIVE'
                  ? 'success'
                  : node.employmentStatus === 'ON_NOTICE'
                    ? 'warning'
                    : 'neutral'
              }
            >
              {node.employmentStatus.replaceAll('_', ' ')}
            </Badge>
          </div>
          <p className="mt-2 truncate text-xs text-text-secondary">
            {node.designationName ?? 'No designation'}
          </p>
          <p className="truncate text-xs text-text-muted">{node.departmentName ?? 'No department'}</p>
        </div>
      </div>

      {hasChildren && !isCollapsed && (
        <ul className="ml-12 mt-3 space-y-3 border-l border-border-default pl-5">
          {node.children.map((child) => (
            <ChartBranch
              key={child.employeeId}
              node={child}
              collapsed={collapsed}
              onToggle={onToggle}
            />
          ))}
        </ul>
      )}
    </li>
  )
}
