import {
  type ExecutionEventEmitter,
  type ExecutionMonitorEventName,
} from "../events/executionEvents";
import { executeActionNode, type ActionExecutorOptions } from "../executors/actionExecutor";
import type { AgentExecutorOptions } from "../executors/agentExecutor";
import { evaluateConditionNode } from "../executors/conditionExecutor";
import {
  resolveErrorRecoveryInstruction,
  resolveRecoveryStrategy,
  type RecoveryClientOptions,
} from "../executors/errorRecovery";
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
  recoveryAttempted?: boolean;
  recoveryAction?: string;
  diagnosis?: string;
}

export interface ExecutionTelemetry {
  startedAt: string;
  completedAt: string;
  durationMs: number;
  memoryUsageBytes: number;
  peakMemoryRssBytes: number;
  nodeCount: number;
  edgeCount: number;
  executedNodeCount: number;
  skippedNodeCount: number;
  retryCount: number;
  errorCount: number;
}

export interface DagExecutionSummary {
  executionId: string;
  workflowId: string;
  status: "success" | "failed";
  triggerType?: string;
  startedAt?: string;
  durationMs: number;
  nodeCount?: number;
  edgeCount?: number;
  retryCount?: number;
  errorCount?: number;
  memoryUsageBytes?: number;
  metrics?: ExecutionTelemetry;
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
  agentsById?: Record<string, WorkflowNode>;
}

export interface RunDagOptions {
  reporter?: ExecutionReporter;
  eventEmitter?: ExecutionEventEmitter;
  actionOptions?: ActionExecutorOptions;
  agentOptions?: AgentExecutorOptions;
  recoveryOptions?: RecoveryClientOptions;
  agentsById?: Record<string, WorkflowNode>;
  allowDisabledWorkflow?: boolean;
  sleepFn?: (ms: number) => Promise<void>;
}

type BackoffStrategy = "exponential" | "fixed" | "none";

interface ResolvedRetryPolicy {
  maxAttempts: number;
  strategy: BackoffStrategy;
  baseDelayMs: number;
  errorPatterns: string[];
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

function normalizeEdgeBranchTag(edge: WorkflowEdge): string | null {
  const raw = (edge.sourceHandle ?? edge.condition ?? "").trim().toLowerCase();
  if (!raw) return null;
  if (raw === "yes") return "true";
  if (raw === "no") return "false";
  return raw;
}

function buildNodeInput(
  incomingEdges: WorkflowEdge[],
  edgeOutcomes: Map<string, "active" | "skipped">,
  nodeOutputs: Map<string, Record<string, unknown>>,
  triggerPayload: Record<string, unknown>
): Record<string, unknown> {
  if (incomingEdges.length === 0) {
    return { ...triggerPayload };
  }

  const activeSources = incomingEdges.filter((edge) => edgeOutcomes.get(edge.id) === "active");
  if (activeSources.length === 1) {
    return { ...(nodeOutputs.get(activeSources[0].source) ?? {}) };
  }

  const merged: Record<string, unknown> = {};
  const branches: Record<string, unknown> = {};
  for (const edge of activeSources) {
    const parentOut = nodeOutputs.get(edge.source) ?? {};
    Object.assign(merged, parentOut);
    branches[edge.source] = parentOut;
  }
  if (activeSources.length > 1) {
    merged.branches = branches;
  }
  return merged;
}

export function resolveNodeRetryPolicy(node: WorkflowNode): ResolvedRetryPolicy {
  const config = node.config ?? {};
  const retryEnabled = config.retryOnFailure !== false;
  const rawBackoff = String(config.backoffStrategy ?? config.backoff ?? "exponential").toLowerCase();
  const strategy: BackoffStrategy = rawBackoff.includes("fixed")
    ? "fixed"
    : rawBackoff.includes("none")
      ? "none"
      : "exponential";
  const rawDelay = Number(config.retryDelayMs ?? config.delayMs ?? 250);
  const baseDelayMs = Number.isFinite(rawDelay) && rawDelay >= 0 ? Math.min(rawDelay, 30_000) : 250;

  let errorPatterns: string[] = [];
  if (Array.isArray(config.retryOnErrors)) {
    errorPatterns = config.retryOnErrors.map((v) => String(v).trim()).filter(Boolean);
  } else if (typeof config.retryOnErrors === "string") {
    errorPatterns = config.retryOnErrors
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
  }

  let maxAttempts = 1;
  if (retryEnabled && node.type !== "trigger" && node.type !== "condition") {
    if (typeof config.maxRetries === "number" && Number.isFinite(config.maxRetries)) {
      maxAttempts = 1 + Math.min(10, Math.max(0, Math.trunc(config.maxRetries)));
    } else if (typeof config.maxAttempts === "number" && Number.isFinite(config.maxAttempts)) {
      maxAttempts = Math.min(10, Math.max(1, Math.trunc(config.maxAttempts)));
    }
  }

  return { maxAttempts, strategy, baseDelayMs, errorPatterns };
}

export function computeBackoffDelayMs(
  strategy: BackoffStrategy,
  baseDelayMs: number,
  failedAttemptNumber: number
): number {
  if (strategy === "none" || baseDelayMs <= 0) return 0;
  if (strategy === "fixed") return Math.round(baseDelayMs);
  return Math.min(30_000, Math.round(baseDelayMs * 2 ** Math.max(0, failedAttemptNumber - 1)));
}

function shouldRetryForError(errorMessage: string, patterns: string[]): boolean {
  if (patterns.length === 0) return true;
  const lower = errorMessage.toLowerCase();
  return patterns.some((pattern) => lower.includes(pattern.toLowerCase()));
}

const defaultSleep = (ms: number) =>
  ms > 0 ? new Promise<void>((resolve) => setTimeout(resolve, ms)) : Promise.resolve();

function buildAgentsIndex(
  nodes: WorkflowNode[],
  extraAgents?: Record<string, WorkflowNode>,
  jobAgents?: Record<string, WorkflowNode>
): Record<string, WorkflowNode> {
  const index: Record<string, WorkflowNode> = {};
  for (const node of nodes) {
    if (node.type === "agent") {
      index[node.id] = node;
      const customId = typeof node.config?.agentId === "string" ? node.config.agentId.trim() : "";
      if (customId) index[customId] = node;
    }
  }
  if (extraAgents) Object.assign(index, extraAgents);
  if (jobAgents) Object.assign(index, jobAgents);
  return index;
}

function buildExecutionMetrics(params: {
  startedAt: string;
  completedAt: string;
  durationMs: number;
  nodesCount: number;
  edgesCount: number;
  steps: DagStepRecord[];
  errorCount: number;
}): ExecutionTelemetry {
  const mem = process.memoryUsage();
  let executedNodeCount = 0;
  let skippedNodeCount = 0;
  let retryCount = 0;

  for (const step of params.steps) {
    retryCount += step.retryCount;
    if (step.status === "skipped") skippedNodeCount += 1;
    else executedNodeCount += 1;
  }

  return {
    startedAt: params.startedAt,
    completedAt: params.completedAt,
    durationMs: params.durationMs,
    memoryUsageBytes: mem.heapUsed,
    peakMemoryRssBytes: mem.rss,
    nodeCount: params.nodesCount,
    edgeCount: params.edgesCount,
    executedNodeCount,
    skippedNodeCount,
    retryCount,
    errorCount: params.errorCount,
  };
}

/**
 * Executes a validated workflow DAG with parallel branch execution, branch merging (A2),
 * real-time step/event emission (A5), retries (A6), ReAct & multi-agent orchestration (M2-M4),
 * intelligent error recovery (M5), and execution analytics telemetry (M7).
 */
export async function runWorkflowDag(
  job: WorkflowExecutionJob,
  options: RunDagOptions = {}
): Promise<DagExecutionSummary> {
  const runStartMs = Date.now();
  const runStartedAt = new Date(runStartMs).toISOString();
  const { workflow, executionId } = job;
  const reporter = options.reporter;
  const eventEmitter = options.eventEmitter;
  const sleepFn = options.sleepFn ?? defaultSleep;

  const emitEvent = async (
    event: ExecutionMonitorEventName,
    extra: Partial<Omit<Parameters<ExecutionEventEmitter["emit"]>[0], "event" | "executionId" | "workflowId" | "ownerId" | "timestamp">> = {}
  ) => {
    await eventEmitter?.emit({
      event,
      executionId,
      workflowId: workflow.id,
      ownerId: job.ownerId,
      timestamp: new Date().toISOString(),
      ...extra,
    });
  };

  if (workflow.status === "paused" && !options.allowDisabledWorkflow) {
    const disabledError = `Workflow '${workflow.name}' is disabled (paused) and cannot execute.`;
    const completedAt = new Date().toISOString();
    const durationMs = Date.now() - runStartMs;
    const metrics = buildExecutionMetrics({
      startedAt: runStartedAt,
      completedAt,
      durationMs,
      nodesCount: Array.isArray(workflow.nodes) ? workflow.nodes.length : 0,
      edgesCount: Array.isArray(workflow.edges) ? workflow.edges.length : 0,
      steps: [],
      errorCount: 1,
    });
    const summary: DagExecutionSummary = {
      executionId,
      workflowId: workflow.id,
      status: "failed",
      triggerType: job.triggerType,
      startedAt: runStartedAt,
      durationMs,
      nodeCount: metrics.nodeCount,
      edgeCount: metrics.edgeCount,
      retryCount: 0,
      errorCount: 1,
      memoryUsageBytes: metrics.memoryUsageBytes,
      metrics,
      output: {},
      error: disabledError,
      completedAt,
      steps: [],
    };
    await reporter?.reportCompletion(executionId, summary);
    await emitEvent("execution:completed", {
      status: "failed",
      durationMs: summary.durationMs,
      error: disabledError,
    });
    return summary;
  }

  const nodes = Array.isArray(workflow.nodes) ? workflow.nodes : [];
  const edges = Array.isArray(workflow.edges) ? workflow.edges : [];
  const triggerPayload = job.triggerPayload ?? {};
  const continueOnError = workflow.errorHandling === "Continue next step";

  const agentsIndex = buildAgentsIndex(nodes, options.agentsById, job.agentsById);
  const resolvedActionOptions: ActionExecutorOptions = {
    ...(options.actionOptions ?? {}),
    agentOptions: {
      ...(options.actionOptions?.agentOptions ?? {}),
      ...(options.agentOptions ?? {}),
      executionId,
      workflowId: workflow.id,
      ownerId: job.ownerId,
      ...(eventEmitter ? { eventEmitter } : {}),
      agentsById: {
        ...(options.actionOptions?.agentOptions?.agentsById ?? {}),
        ...(options.agentOptions?.agentsById ?? {}),
        ...agentsIndex,
      },
    },
  };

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

  const edgeOutcomes = new Map<string, "active" | "skipped">();
  const nodeOutputs = new Map<string, Record<string, unknown>>();
  const stepRecords: DagStepRecord[] = [];
  let triggerSnapshot: Record<string, unknown> = { ...triggerPayload };
  let resolvedTriggerType = job.triggerType;
  let haltedError: string | undefined;
  let anyStepFailed = false;
  let errorCount = 0;

  const isNodeReady = (nodeId: string): boolean => {
    const incoming = incomingByNode.get(nodeId) ?? [];
    if (incoming.length === 0) return true;

    const node = nodeMap.get(nodeId)!;
    const isFirstBranchJoin =
      node.type === "condition" && node.config?.strategy === "Continue first completed branch";

    if (isFirstBranchJoin) {
      return (
        incoming.some((edge) => edgeOutcomes.get(edge.id) === "active") ||
        incoming.every((edge) => edgeOutcomes.has(edge.id))
      );
    }

    return incoming.every((edge) => edgeOutcomes.has(edge.id));
  };

  const executeSingleNode = async (nodeId: string): Promise<void> => {
    const node = nodeMap.get(nodeId)!;
    const incoming = incomingByNode.get(nodeId) ?? [];
    const outgoing = outgoingByNode.get(nodeId) ?? [];
    const hasActiveIncoming =
      incoming.length === 0 || incoming.some((edge) => edgeOutcomes.get(edge.id) === "active");

    if (haltedError || !hasActiveIncoming) {
      for (const edge of outgoing) {
        edgeOutcomes.set(edge.id, "skipped");
      }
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
      await Promise.all([
        reporter?.reportStep(executionId, skippedStep),
        emitEvent("node:skipped", {
          nodeId: node.id,
          status: "skipped",
          output: skippedStep.output,
        }),
      ]);
      return;
    }

    const nodeInput = buildNodeInput(incoming, edgeOutcomes, nodeOutputs, triggerPayload);
    const context: Record<string, unknown> = {
      trigger: triggerSnapshot,
      payload: triggerPayload,
      input: nodeInput,
      steps: Object.fromEntries(nodeOutputs.entries()),
    };

    const stepStartMs = Date.now();
    const stepStartedAt = new Date(stepStartMs).toISOString();

    await Promise.all([
      reporter?.reportStep(executionId, {
        nodeId: node.id,
        status: "running",
        input: nodeInput,
        output: null,
        duration: 0,
        retryCount: 0,
        startedAt: stepStartedAt,
      }),
      emitEvent("node:started", {
        nodeId: node.id,
        status: "running",
        input: nodeInput,
      }),
    ]);

    const retryPolicy = resolveNodeRetryPolicy(node);
    let attempt = 0;
    let lastError: string | undefined;
    let output: Record<string, unknown> | undefined;
    let matchedHandles: string[] = [];

    while (attempt < retryPolicy.maxAttempts) {
      attempt += 1;
      try {
        if (node.type === "trigger") {
          const triggerOut = await executeTriggerNode(node, {
            triggerType: job.triggerType,
            triggerPayload,
          });
          triggerSnapshot = triggerOut;
          if (!resolvedTriggerType) {
            resolvedTriggerType = triggerOut.triggerType;
          }
          output = triggerOut;
        } else if (node.type === "condition") {
          const evalResult = await evaluateConditionNode(node, context);
          matchedHandles = evalResult.matchedHandles;
          output = {
            matched: evalResult.matched,
            branch: evalResult.branch,
            matchedHandles: evalResult.matchedHandles,
            ...(evalResult.mode ? { mode: evalResult.mode } : {}),
            evaluatedValue: evalResult.evaluatedValue,
            ...(evalResult.expression ? { expression: evalResult.expression } : {}),
            ...(evalResult.field ? { field: evalResult.field, operator: evalResult.operator } : {}),
          };
        } else {
          output = await executeActionNode(node, context, resolvedActionOptions);
        }
        lastError = undefined;
        break;
      } catch (err) {
        errorCount += 1;
        lastError = err instanceof Error ? err.message : "Node execution failed";
        const canRetry =
          attempt < retryPolicy.maxAttempts &&
          shouldRetryForError(lastError, retryPolicy.errorPatterns);
        if (!canRetry) break;

        const nextDelayMs = computeBackoffDelayMs(
          retryPolicy.strategy,
          retryPolicy.baseDelayMs,
          attempt
        );

        await Promise.all([
          reporter?.reportStep(executionId, {
            nodeId: node.id,
            status: "retrying",
            input: nodeInput,
            output: null,
            error: lastError,
            duration: Date.now() - stepStartMs,
            retryCount: attempt,
            startedAt: stepStartedAt,
          }),
          emitEvent("node:retrying", {
            nodeId: node.id,
            status: "retrying",
            attempt,
            maxAttempts: retryPolicy.maxAttempts,
            nextDelayMs,
            input: nodeInput,
            error: lastError,
          }),
        ]);

        await sleepFn(nextDelayMs);
      }
    }

    let recoveryMeta: { recoveryAttempted?: boolean; recoveryAction?: string; diagnosis?: string } = {};
    let recoveredViaSkip = false;
    let recoveredViaFallbackBranch = false;

    if (lastError !== undefined && node.type !== "trigger" && resolveRecoveryStrategy(node) !== "none") {
      await emitEvent("node:recovering", {
        nodeId: node.id,
        status: "running",
        error: lastError,
      });

      const instruction = await resolveErrorRecoveryInstruction(
        {
          executionId,
          workflowId: workflow.id,
          ownerId: job.ownerId,
          node,
          input: nodeInput,
          errorMessage: lastError,
        },
        {
          ...(options.recoveryOptions ?? {}),
          ...(options.actionOptions?.fetchImpl ? { fetchImpl: options.actionOptions.fetchImpl } : {}),
        }
      );

      recoveryMeta = {
        recoveryAttempted: true,
        recoveryAction: instruction.action,
        diagnosis: instruction.diagnosis,
      };

      if (instruction.action === "skip") {
        recoveredViaSkip = true;
        output = {
          skipped: true,
          recovered: true,
          recoveryAction: "skip",
          diagnosis: instruction.diagnosis,
          reason: instruction.reason ?? lastError,
        };
        lastError = undefined;
        await emitEvent("node:recovered", {
          nodeId: node.id,
          status: "skipped",
          recoveryAction: "skip",
          diagnosis: instruction.diagnosis,
          output,
        });
      } else if (instruction.action === "fallback_branch") {
        recoveredViaFallbackBranch = true;
        output = {
          recovered: true,
          recoveryAction: "fallback_branch",
          diagnosis: instruction.diagnosis,
          originalError: lastError,
        };
        lastError = undefined;
        await emitEvent("node:recovered", {
          nodeId: node.id,
          status: "success",
          recoveryAction: "fallback_branch",
          diagnosis: instruction.diagnosis,
          output,
        });
      } else if (instruction.action === "modify_input" || instruction.action === "alternative_api") {
        try {
          const recoveredNode: WorkflowNode = {
            ...node,
            ...(instruction.alternativeNode ?? {}),
            config: {
              ...(node.config ?? {}),
              ...(instruction.alternativeNode?.config ?? {}),
              ...(instruction.patchedConfig ?? {}),
            },
          };
          const patchedInput = {
            ...nodeInput,
            ...(instruction.patchedInput ?? {}),
          };
          const patchedContext: Record<string, unknown> = {
            ...context,
            input: patchedInput,
          };

          if (recoveredNode.type === "condition") {
            const evalResult = await evaluateConditionNode(recoveredNode, patchedContext);
            matchedHandles = evalResult.matchedHandles;
            output = {
              matched: evalResult.matched,
              branch: evalResult.branch,
              matchedHandles: evalResult.matchedHandles,
              recovered: true,
              recoveryAction: instruction.action,
              diagnosis: instruction.diagnosis,
            };
          } else {
            const recoveredOutput = await executeActionNode(
              recoveredNode,
              patchedContext,
              resolvedActionOptions
            );
            output = {
              ...recoveredOutput,
              recovered: true,
              recoveryAction: instruction.action,
              diagnosis: instruction.diagnosis,
            };
          }

          lastError = undefined;
          await emitEvent("node:recovered", {
            nodeId: node.id,
            status: "success",
            recoveryAction: instruction.action,
            diagnosis: instruction.diagnosis,
            output,
          });
        } catch (recoveryErr) {
          errorCount += 1;
          lastError =
            recoveryErr instanceof Error
              ? `${lastError} (Recovery failed: ${recoveryErr.message})`
              : `${lastError} (Recovery failed)`;
        }
      }
    }

    const duration = Date.now() - stepStartMs;
    const completedAt = new Date().toISOString();

    if (lastError !== undefined) {
      anyStepFailed = true;
      for (const edge of outgoing) {
        edgeOutcomes.set(edge.id, "skipped");
      }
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
        ...recoveryMeta,
      };
      stepRecords.push(failedStep);
      await Promise.all([
        reporter?.reportStep(executionId, failedStep),
        emitEvent("node:failed", {
          nodeId: node.id,
          status: "failed",
          attempt,
          maxAttempts: retryPolicy.maxAttempts,
          durationMs: duration,
          input: nodeInput,
          error: lastError,
          ...(recoveryMeta.recoveryAction ? { recoveryAction: recoveryMeta.recoveryAction } : {}),
          ...(recoveryMeta.diagnosis ? { diagnosis: recoveryMeta.diagnosis } : {}),
        }),
      ]);
      if (!continueOnError) {
        haltedError = lastError;
      }
      return;
    }

    const finalOutput = output ?? {};
    nodeOutputs.set(node.id, finalOutput);

    if (recoveredViaFallbackBranch) {
      const hasFallbackEdges = outgoing.some(
        (edge) => normalizeEdgeBranchTag(edge) === "fallback"
      );
      for (const edge of outgoing) {
        const tag = normalizeEdgeBranchTag(edge);
        edgeOutcomes.set(
          edge.id,
          hasFallbackEdges ? (tag === "fallback" ? "active" : "skipped") : "active"
        );
      }
    } else if (node.type === "condition" && matchedHandles.length > 0) {
      const normalizedMatched = new Set(matchedHandles.map((h) => h.toLowerCase()));
      for (const edge of outgoing) {
        const tag = normalizeEdgeBranchTag(edge);
        if (tag === null || normalizedMatched.has(tag)) {
          edgeOutcomes.set(edge.id, "active");
        } else {
          edgeOutcomes.set(edge.id, "skipped");
        }
      }
    } else {
      for (const edge of outgoing) {
        edgeOutcomes.set(edge.id, "active");
      }
    }

    const stepStatus: StepExecutionStatus = recoveredViaSkip ? "skipped" : "success";
    const completedStep: DagStepRecord = {
      nodeId: node.id,
      status: stepStatus,
      input: nodeInput,
      output: finalOutput,
      duration,
      retryCount: Math.max(0, attempt - 1),
      startedAt: stepStartedAt,
      completedAt,
      ...recoveryMeta,
    };
    stepRecords.push(completedStep);
    await Promise.all([
      reporter?.reportStep(executionId, completedStep),
      emitEvent(recoveredViaSkip ? "node:skipped" : "node:completed", {
        nodeId: node.id,
        status: stepStatus,
        attempt,
        maxAttempts: retryPolicy.maxAttempts,
        durationMs: duration,
        input: nodeInput,
        output: finalOutput,
        ...(recoveryMeta.recoveryAction ? { recoveryAction: recoveryMeta.recoveryAction } : {}),
        ...(recoveryMeta.diagnosis ? { diagnosis: recoveryMeta.diagnosis } : {}),
      }),
    ]);
  };

  const pendingNodes = new Set<string>(executionOrder);
  const inFlight = new Map<string, Promise<void>>();

  const launchReadyNodes = () => {
    for (const nodeId of executionOrder) {
      if (!pendingNodes.has(nodeId) || inFlight.has(nodeId)) continue;
      if (!isNodeReady(nodeId)) continue;
      pendingNodes.delete(nodeId);
      const task = executeSingleNode(nodeId).finally(() => {
        inFlight.delete(nodeId);
      });
      inFlight.set(nodeId, task);
    }
  };

  launchReadyNodes();
  while (inFlight.size > 0) {
    await Promise.race(inFlight.values());
    launchReadyNodes();
  }

  const finalStatus: "success" | "failed" = anyStepFailed ? "failed" : "success";
  const completedAt = new Date().toISOString();
  const durationMs = Date.now() - runStartMs;
  const metrics = buildExecutionMetrics({
    startedAt: runStartedAt,
    completedAt,
    durationMs,
    nodesCount: nodes.length,
    edgesCount: edges.length,
    steps: stepRecords,
    errorCount,
  });

  const summary: DagExecutionSummary = {
    executionId,
    workflowId: workflow.id,
    status: finalStatus,
    ...(resolvedTriggerType ? { triggerType: resolvedTriggerType } : {}),
    startedAt: runStartedAt,
    durationMs,
    nodeCount: metrics.nodeCount,
    edgeCount: metrics.edgeCount,
    retryCount: metrics.retryCount,
    errorCount: metrics.errorCount,
    memoryUsageBytes: metrics.memoryUsageBytes,
    metrics,
    output: Object.fromEntries(nodeOutputs.entries()),
    ...(anyStepFailed ? { error: haltedError || "One or more workflow steps failed." } : {}),
    completedAt,
    steps: stepRecords,
  };

  await Promise.all([
    reporter?.reportCompletion(executionId, summary),
    emitEvent("execution:completed", {
      status: finalStatus,
      durationMs: summary.durationMs,
      output: summary.output,
      ...(summary.error ? { error: summary.error } : {}),
    }),
  ]);
  return summary;
}
