import { useMemo, useState } from 'react'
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
import { SearchInput } from '../../components/ui/SearchInput'
import { SkeletonText } from '../../components/ui/Skeleton'

function countNodes(nodes: OrgChartNode[]): number {
  return nodes.reduce((total, node) => total + 1 + countNodes(node.children), 0)
}

function parentIds(nodes: OrgChartNode[], acc: Record<string, boolean> = {}) {
  for (const node of nodes) {
    if (node.children.length > 0) {
      acc[node.employeeId] = true
      parentIds(node.children, acc)
    }
  }
  return acc
}

/**
 * Keeps every node that matches the name/code query plus its ancestors, so the
 * reporting line to a match stays visible. A matched node keeps its full
 * subtree.
 */
function filterTree(nodes: OrgChartNode[], query: string): OrgChartNode[] {
  const needle = query.trim().toLowerCase()
  if (!needle) {
    return nodes
  }
  const walk = (node: OrgChartNode): OrgChartNode | null => {
    const selfMatch =
      node.fullName.toLowerCase().includes(needle) ||
      node.employeeCode.toLowerCase().includes(needle)
    if (selfMatch) {
      return node
    }
    const children = node.children
      .map(walk)
      .filter((child): child is OrgChartNode => child !== null)
    return children.length > 0 ? { ...node, children } : null
  }
  return nodes.map(walk).filter((node): node is OrgChartNode => node !== null)
}

export function OrgChartPage() {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [search, setSearch] = useState('')

  const chartQuery = useQuery({
    queryKey: ['org-chart'],
    queryFn: async () => {
      const response = await api.get<OrgChartNode[]>('/org/chart')
      return response.data
    },
  })

  const filtered = useMemo(
    () => filterTree(chartQuery.data ?? [], search),
    [chartQuery.data, search],
  )
  const searching = search.trim().length > 0
  const visibleCount = useMemo(() => countNodes(filtered), [filtered])
  const totalCount = useMemo(() => countNodes(chartQuery.data ?? []), [chartQuery.data])

  const toggle = (employeeId: string) => {
    setCollapsed((current) => ({ ...current, [employeeId]: !current[employeeId] }))
  }

  const expandAll = () => setCollapsed({})
  const collapseAll = () => setCollapsed(parentIds(chartQuery.data ?? []))

  return (
    <RequirePermission permission="ORG_CHART_READ">
      <div className="space-y-4">
        <PageHeader
          title="Organization Chart"
          description="Reporting hierarchy across the whole tenant, refreshed whenever reporting lines change."
          meta={chartQuery.data ? `${totalCount} employees in the chart` : undefined}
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
          <>
            <Card className="p-4" padded={false}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="w-full sm:max-w-xs">
                  <SearchInput
                    label="Search the organization chart"
                    placeholder="Search name or employee code"
                    value={search}
                    onChange={setSearch}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={expandAll}>
                    Expand all
                  </Button>
                  <Button variant="secondary" size="sm" onClick={collapseAll}>
                    Collapse all
                  </Button>
                </div>
              </div>
              <p className="mt-3 text-xs text-text-muted" aria-live="polite">
                {searching
                  ? `Showing ${visibleCount} of ${totalCount} employees, including the reporting line to each match.`
                  : 'Use the chevrons to expand or collapse a reporting line.'}
              </p>
            </Card>

            {filtered.length === 0 ? (
              <Card className="p-6" padded={false}>
                <EmptyState
                  title="No matching employees"
                  description={`Nobody in the chart matches “${search.trim()}”. Try a different name or employee code.`}
                />
              </Card>
            ) : (
              <Card className="overflow-x-auto p-6" padded={false}>
                <ul className="min-w-max space-y-6">
                  {filtered.map((node) => (
                    <ChartBranch
                      key={node.employeeId}
                      node={node}
                      collapsed={collapsed}
                      forceExpanded={searching}
                      onToggle={toggle}
                    />
                  ))}
                </ul>
              </Card>
            )}
          </>
        )}
      </div>
    </RequirePermission>
  )
}

function ChartBranch({
  node,
  collapsed,
  forceExpanded,
  onToggle,
  nested = false,
}: {
  node: OrgChartNode
  collapsed: Record<string, boolean>
  forceExpanded: boolean
  onToggle: (employeeId: string) => void
  nested?: boolean
}) {
  const isCollapsed = forceExpanded ? false : (collapsed[node.employeeId] ?? false)
  const hasChildren = node.children.length > 0

  return (
    <li className="relative">
      <div
        className={`relative flex items-center gap-1 ${
          nested
            ? 'before:absolute before:-left-5 before:top-1/2 before:h-px before:w-5 before:bg-border-default'
            : ''
        }`}
      >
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
              forceExpanded={forceExpanded}
              onToggle={onToggle}
              nested
            />
          ))}
        </ul>
      )}
    </li>
  )
}
