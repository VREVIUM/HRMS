import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { Card, CardHeader } from '../../components/ui/Card'
import { SkeletonPage } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/toastContext'
import { useAuth } from '../../auth/AuthContext'
import { apiErrorMessage } from '../../auth/apiErrorMessage'
import { fieldClasses } from '../../components/ui/fieldStyles'
import { fetchLeaveWorkflow, updateLeaveWorkflow } from './api'
import {
  LEAVE_APPROVER_TYPES,
  type LeaveApproverType,
  type LeaveWorkflowStage,
  type LeaveWorkflowStageRequest,
} from './types'

interface EditableStage {
  key: string
  stageOrder: number
  stageName: string
  approverType: LeaveApproverType
  isMandatory: boolean
  escalationHours: string
  autoApproveOnEscalation: boolean
}

function toEditable(stages: LeaveWorkflowStage[]): EditableStage[] {
  return stages.map((stage) => ({
    key: stage.stageId,
    stageOrder: stage.stageOrder,
    stageName: stage.stageName,
    approverType: stage.approverType,
    isMandatory: stage.isMandatory,
    escalationHours:
      stage.escalationHours === null ? '' : String(stage.escalationHours),
    autoApproveOnEscalation: stage.autoApproveOnEscalation,
  }))
}

function WorkflowEditor({
  leavePolicyId,
  initialStages,
  canWrite,
}: {
  leavePolicyId: string
  initialStages: LeaveWorkflowStage[]
  canWrite: boolean
}) {
  const { push } = useToast()
  const queryClient = useQueryClient()
  const [stages, setStages] = useState<EditableStage[]>(() =>
    toEditable(initialStages),
  )

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload: LeaveWorkflowStageRequest[] = stages.map((stage) => ({
        stageOrder: stage.stageOrder,
        stageName: stage.stageName.trim(),
        approverType: stage.approverType,
        approverConfig: {},
        isMandatory: stage.isMandatory,
        escalationHours: stage.escalationHours
          ? Number(stage.escalationHours)
          : null,
        autoApproveOnEscalation: stage.autoApproveOnEscalation,
      }))
      return updateLeaveWorkflow(leavePolicyId, { stages: payload })
    },
    onSuccess: () => {
      push({ tone: 'success', title: 'Approval workflow saved.' })
      queryClient.invalidateQueries({
        queryKey: ['leave-workflow', leavePolicyId],
      })
    },
    onError: (error) =>
      push({
        tone: 'error',
        title: 'Unable to save the workflow.',
        description: apiErrorMessage(error, 'Check the stage names and order.'),
      }),
  })

  const updateStage = (index: number, patch: Partial<EditableStage>) => {
    setStages((current) =>
      current.map((stage, position) =>
        position === index ? { ...stage, ...patch } : stage,
      ),
    )
  }

  const move = (index: number, direction: -1 | 1) => {
    setStages((current) => {
      const target = index + direction
      if (target < 0 || target >= current.length) {
        return current
      }
      const next = [...current]
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return next.map((stage, position) => ({
        ...stage,
        stageOrder: position + 1,
      }))
    })
  }

  const addStage = () => {
    setStages((current) => [
      ...current,
      {
        key: `new-${Date.now()}`,
        stageOrder: current.length + 1,
        stageName: '',
        approverType: 'MANAGER',
        isMandatory: true,
        escalationHours: '48',
        autoApproveOnEscalation: false,
      },
    ])
  }

  return (
    <Card>
      <CardHeader
        title="Approval stages"
        description="Stages with the same order run in parallel; every mandatory stage must approve before the next order begins."
        action={
          canWrite ? (
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-lg border border-border-default px-3 py-2 text-sm"
              onClick={addStage}
            >
              <Plus className="h-4 w-4" aria-hidden /> Add stage
            </button>
          ) : undefined
        }
      />

      <div className="mt-4 space-y-3">
        {stages.length === 0 && (
          <p className="text-sm text-text-muted">No stages configured yet.</p>
        )}
        {stages.map((stage, index) => (
          <div
            key={stage.key}
            className="rounded-lg border border-border-default p-4"
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <label className="text-sm font-medium text-text-secondary">
                Order
                <input
                  type="number"
                  min={1}
                  max={20}
                  className={fieldClasses()}
                  value={stage.stageOrder}
                  disabled={!canWrite}
                  onChange={(event) =>
                    updateStage(index, {
                      stageOrder: Number(event.target.value),
                    })
                  }
                />
              </label>
              <label className="text-sm font-medium text-text-secondary sm:col-span-2">
                Stage name
                <input
                  className={fieldClasses()}
                  value={stage.stageName}
                  disabled={!canWrite}
                  onChange={(event) =>
                    updateStage(index, { stageName: event.target.value })
                  }
                />
              </label>
              <label className="text-sm font-medium text-text-secondary">
                Approver
                <select
                  className={fieldClasses()}
                  value={stage.approverType}
                  disabled={!canWrite}
                  onChange={(event) =>
                    updateStage(index, {
                      approverType: event.target.value as LeaveApproverType,
                    })
                  }
                >
                  {LEAVE_APPROVER_TYPES.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-medium text-text-secondary">
                Escalate after (hours)
                <input
                  type="number"
                  min={1}
                  max={720}
                  className={fieldClasses()}
                  value={stage.escalationHours}
                  disabled={!canWrite}
                  onChange={(event) =>
                    updateStage(index, {
                      escalationHours: event.target.value,
                    })
                  }
                />
              </label>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-text-secondary">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={stage.isMandatory}
                  disabled={!canWrite}
                  onChange={(event) =>
                    updateStage(index, {
                      isMandatory: event.target.checked,
                    })
                  }
                />
                Mandatory
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={stage.autoApproveOnEscalation}
                  disabled={!canWrite}
                  onChange={(event) =>
                    updateStage(index, {
                      autoApproveOnEscalation: event.target.checked,
                    })
                  }
                />
                Auto-approve after escalation
              </label>
              {canWrite && (
                <span className="ml-auto flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Move stage up"
                    className="rounded p-1 hover:bg-surface-muted disabled:opacity-40"
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move stage down"
                    className="rounded p-1 hover:bg-surface-muted disabled:opacity-40"
                    disabled={index === stages.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Remove stage"
                    className="rounded p-1 text-red-600 hover:bg-red-50"
                    onClick={() =>
                      setStages((current) =>
                        current
                          .filter((_, position) => position !== index)
                          .map((item, position) => ({
                            ...item,
                            stageOrder: position + 1,
                          })),
                      )
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {canWrite && (
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            className="rounded-lg bg-brand-blue px-4 py-2 text-sm font-medium text-white hover:bg-brand-blue/90 disabled:opacity-60"
            disabled={saveMutation.isPending || stages.length === 0}
            onClick={() => saveMutation.mutate()}
          >
            Save workflow
          </button>
        </div>
      )}
    </Card>
  )
}

export function LeaveWorkflowPage() {
  const { leavePolicyId = '' } = useParams<{ leavePolicyId: string }>()
  const { user } = useAuth()
  const canWrite = user?.permissions.includes('LEAVE_POLICY_WRITE') ?? false

  const workflowQuery = useQuery({
    queryKey: ['leave-workflow', leavePolicyId],
    queryFn: () => fetchLeaveWorkflow(leavePolicyId),
    enabled: Boolean(leavePolicyId),
  })

  if (workflowQuery.isLoading) {
    return <SkeletonPage />
  }

  if (workflowQuery.isError || !workflowQuery.data) {
    return (
      <Card>
        <p className="text-sm text-red-700">
          {apiErrorMessage(workflowQuery.error, 'Unable to load the workflow.')}
        </p>
        <Link
          to="/dashboard/leave/policies"
          className="mt-3 inline-block text-sm text-brand-blue hover:underline"
        >
          Back to leave policies
        </Link>
      </Card>
    )
  }

  const workflow = workflowQuery.data

  return (
    <div className="space-y-4">
      <PageHeader
        title="Leave approval workflow"
        description={
          workflow.workflowTemplateCode
            ? `Template ${workflow.workflowTemplateCode} · version ${workflow.version}`
            : 'Define the approval stages for this leave policy.'
        }
        actions={
          <Link
            to="/dashboard/leave/policies"
            className="rounded-lg border border-border-default px-4 py-2 text-sm"
          >
            Back to policies
          </Link>
        }
      />

      <WorkflowEditor
        key={`${workflow.workflowId}-${workflow.version}`}
        leavePolicyId={workflow.leavePolicyId}
        initialStages={workflow.stages}
        canWrite={canWrite}
      />
    </div>
  )
}
