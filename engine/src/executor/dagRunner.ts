import { executeActionNode, type ActionExecutorOptions } from "../executors/actionExecutor";
import { evaluateConditionNode } from "../executors/conditionExecutor";
import { executeTriggerNode } from "../executors/triggerExecutor";
import type { WorkflowDefinition, WorkflowEdge, WorkflowNode } from "../types/workflow";
import { assertValidWorkflowGraph } from "../validators/workflowValidator";

export type StepExecutionStatus = "running" | "success" | "failed" | "retrying" | "skipped";

export interface DagStepRecord {
  nodeId: string;
  status: StepExecutionStatus;
  input: unknown;
  output: unknown;
  error?: string;
  duration: number;
  retryCount: number;
  startedAt: string;
  completedAt?: string;
}

export interface DagExecutionSummary {
  executionId: string;
  workflowId: string;
  status: "success" | "failed";
  durationMs: number;
  output: Record<string, unknown>;
  error?: string;
  completedAt: string;
  steps: DagStepRecord[];
}

export interface ExecutionReporter {
  reportStep(executionId: string, step: DagStepRecord): Promise<void>;
  reportCompletion(executionId: string, summary: DagExecutionSummary): Promise<void>;
}

export interface WorkflowExecutionJob {
  executionId: string;
  workflowId: string;
  ownerId: string;
  triggerType?: string;
  triggerPayload?: Record<string, unknown>;
  workflow: WorkflowDefinition;
}

export interface RunDagOptions {
  reporter?: ExecutionReporter;
  actionOptions?: ActionExecutorOptions;
}

/**
 * Posts real-time step logs and final execution results back to the FlowForge Backend API.
 */
export class HttpBackendReporter implements ExecutionReporter {
  private readonly backendUrl: string;
  private readonly internalSecret: string;
  private readonly fetchImpl: typeof fetch;

  constructor(
    backendUrl = process.env.BACKEND_URL || "http://localhost:5000",
    internalSecret = process.env.ENGINE_INTERNAL_SECRET || "flowforge_dev_internal_secret",
    fetchImpl: typeof fetch = fetch
  ) {
    this.backendUrl = backendUrl.replace(/\/+$/, "");
    this.internalSecret = internalSecret;
    this.fetchImpl = fetchImpl;
  }

  async reportStep(executionId: string, step: DagStepRecord): Promise<void> {
    const response = await this.fetchImpl(
      `${this.backendUrl}/internal/executions/${encodeURIComponent(executionId)}/steps`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-engine-secret": this.internalSecret,
        },
        body: JSON.stringify(step),
      }
    );

    if (!response.ok) {
      throw new Error(`Failed to report step '${step.nodeId}': HTTP ${response.status}`);
    }
  }

  async reportCompletion(executionId: string, summary: DagExecutionSummary): Promise<void> {
    const response = await this.fetchImpl(
      `${this.backendUrl}/internal/executions/${encodeURIComponent(executionId)}/complete`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-engine-secret": this.internalSecret,
        },
        body: JSON.stringify(summary),
      }
    );

    if (!response.ok) {
      throw new Error(`Failed to report execution completion: HTTP ${response.status}`);
    }
  }
}

function getEdgeBranchTag(edge: WorkflowEdge): "true" | "false" | null {
  const raw = (edge.sourceHandle ?? edge.condition ?? "").trim().toLowerCase();
  if (raw === "true" || raw === "yes") return "true";
  if (raw === "false" || raw === "no") return "false";
  return null;
}

function buildNodeInput(
  incomingEdges: WorkflowEdge[],
  activeEdgeIds: Set<string>,
  nodeOutputs: Map<string, Record<string, unknown>>,
  triggerPayload: Record<string, unknown>
): Record<string, unknown> {
  if (incomingEdges.length === 0) {
    return { ...triggerPayload };
  }

  const activeSources = incomingEdges.filter((edge) => activeEdgeIds.has(edge.id));
  if (activeSources.length === 1) {
    return { ...(nodeOutputs.get(activeSources[0].source) ?? {}) };
  }

  const merged: Record<string, unknown> = {};
  for (const edge of activeSources) {
    const parentOut = nodeOutputs.get(edge.source) ?? {};
    Object.assign(merged, parentOut);
  }
  return merged;
}

function resolveMaxAttempts(node: WorkflowNode): number {
  const configured = Number(node.config?.maxAttempts ?? 1);
  if (!Number.isInteger(configured) || configured < 1) return 1;
  return Math.min(configured, 5);
}

/**
 * Traverses a validated workflow DAG top-to-bottom, evaluates B4 triggers/actions
 * and B5 conditions, logs step telemetry, and returns final execution summary.
 */
export async function runWorkflowDag(
  job: WorkflowExecutionJob,
  options: RunDagOptions = {}
): Promise<DagExecutionSummary> {
  const runStartMs = Date.now();
  const { workflow, executionId } = job;
  const nodes = Array.isArray(workflow.nodes) ? workflow.nodes : [];
  const edges = Array.isArray(workflow.edges) ? workflow.edges : [];
  const reporter = options.reporter;
  const triggerPayload = job.triggerPayload ?? {};
  const continueOnError = workflow.errorHandling === "Continue next step";

  const executionOrder = assertValidWorkflowGraph({ nodes, edges });
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const incomingByNode = new Map<string, WorkflowEdge[]>();
  const outgoingByNode = new Map<string, WorkflowEdge[]>();

  for (const node of nodes) {
    incomingByNode.set(node.id, []);
    outgoingByNode.set(node.id, []);
  }
  for (const edge of edges) {
    incomingByNode.get(edge.target)?.push(edge);
    outgoingByNode.get(edge.source)?.push(edge);
  }

  const activeEdgeIds = new Set<string>();
  const nodeOutputs = new Map<string, Record<string, unknown>>();
  const stepRecords: DagStepRecord[] = [];
  let triggerSnapshot: Record<string, unknown> = { ...triggerPayload };
  let haltedError: string | undefined;
  let anyStepFailed = false;

  for (const nodeId of executionOrder) {
    const node = nodeMap.get(nodeId)!;
    const incoming = incomingByNode.get(nodeId) ?? [];
    const outgoing = outgoingByNode.get(nodeId) ?? [];
    const hasActiveIncoming =
      incoming.length === 0 || incoming.some((edge) => activeEdgeIds.has(edge.id));

    if (haltedError || !hasActiveIncoming) {
      const skippedStep: DagStepRecord = {
        nodeId: node.id,
        status: "skipped",
        input: null,
        output: {
          skipped: true,
          reason: haltedError
            ? "Halted after upstream node failure"
            : "Branch condition selected alternate path",
        },
        duration: 0,
        retryCount: 0,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
      };
      stepRecords.push(skippedStep);
      await reporter?.reportStep(executionId, skippedStep);
      continue;
    }

    const nodeInput = buildNodeInput(incoming, activeEdgeIds, nodeOutputs, triggerPayload);
    const context: Record<string, unknown> = {
      trigger: triggerSnapshot,
      payload: triggerPayload,
      input: nodeInput,
      steps: Object.fromEntries(nodeOutputs.entries()),
    };

    const stepStartMs = Date.now();
    const stepStartedAt = new Date(stepStartMs).toISOString();

    await reporter?.reportStep(executionId, {
      nodeId: node.id,
      status: "running",
      input: nodeInput,
      output: null,
      duration: 0,
      retryCount: 0,
      startedAt: stepStartedAt,
    });

    const maxAttempts = node.type === "trigger" || node.type === "condition" ? 1 : resolveMaxAttempts(node);
    let attempt = 0;
    let lastError: string | undefined;
    let output: Record<string, unknown> | undefined;
    let activeBranch: "true" | "false" | null = null;

    while (attempt < maxAttempts) {
      attempt += 1;
      try {
        if (node.type === "trigger") {
          const triggerOut = await executeTriggerNode(node, {
            triggerType: job.triggerType,
            triggerPayload,
          });
          triggerSnapshot = triggerOut;
          output = triggerOut;
        } else if (node.type === "condition") {
          const evalResult = await evaluateConditionNode(node, context);
          activeBranch = evalResult.branch;
          output = {
            matched: evalResult.matched,
            branch: evalResult.branch,
            evaluatedValue: evalResult.evaluatedValue,
            ...(evalResult.expression ? { expression: evalResult.expression } : {}),
            ...(evalResult.field ? { field: evalResult.field, operator: evalResult.operator } : {}),
          };
        } else {
          output = await executeActionNode(node, context, options.actionOptions);
        }
        lastError = undefined;
        break;
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Node execution failed";
        if (attempt < maxAttempts) {
          await reporter?.reportStep(executionId, {
            nodeId: node.id,
            status: "retrying",
            input: nodeInput,
            output: null,
            error: lastError,
            duration: Date.now() - stepStartMs,
            retryCount: attempt,
            startedAt: stepStartedAt,
          });
        }
      }
    }

    const duration = Date.now() - stepStartMs;
    const completedAt = new Date().toISOString();

    if (lastError !== undefined) {
      anyStepFailed = true;
      const failedStep: DagStepRecord = {
        nodeId: node.id,
        status: "failed",
        input: nodeInput,
        output: null,
        error: lastError,
        duration,
        retryCount: Math.max(0, attempt - 1),
        startedAt: stepStartedAt,
        completedAt,
      };
      stepRecords.push(failedStep);
      await reporter?.reportStep(executionId, failedStep);
      if (!continueOnError) {
        haltedError = lastError;
      }
      continue;
    }

    const finalOutput = output ?? {};
    nodeOutputs.set(node.id, finalOutput);

    for (const edge of outgoing) {
      if (node.type === "condition" && activeBranch) {
        const tag = getEdgeBranchTag(edge);
        if (tag === null || tag === activeBranch) {
          activeEdgeIds.add(edge.id);
        }
      } else {
        activeEdgeIds.add(edge.id);
      }
    }

    const successStep: DagStepRecord = {
      nodeId: node.id,
      status: "success",
      input: nodeInput,
      output: finalOutput,
      duration,
      retryCount: Math.max(0, attempt - 1),
      startedAt: stepStartedAt,
      completedAt,
    };
    stepRecords.push(successStep);
    await reporter?.reportStep(executionId, successStep);
  }

  const finalStatus: "success" | "failed" = anyStepFailed ? "failed" : "success";
  const summary: DagExecutionSummary = {
    executionId,
    workflowId: workflow.id,
    status: finalStatus,
    durationMs: Date.now() - runStartMs,
    output: Object.fromEntries(nodeOutputs.entries()),
    ...(anyStepFailed ? { error: haltedError || "One or more workflow steps failed." } : {}),
    completedAt: new Date().toISOString(),
    steps: stepRecords,
  };

  await reporter?.reportCompletion(executionId, summary);
  return summary;
}
