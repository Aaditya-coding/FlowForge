import type { ExecutionEventEmitter } from "../events/executionEvents";
import type { WorkflowNode } from "../types/workflow";

export interface DecisionConstraintRuleObject {
  type: "block_tool" | "block_method" | "block_pattern" | "prefer_tool";
  target: string;
  alternative?: string;
  reason?: string;
}

export type DecisionConstraintRule = string | DecisionConstraintRuleObject;

export interface AgentToolSpec {
  name: string;
  type: "api" | "action" | "email" | "slack" | "database" | "delay";
  label?: string;
  description?: string;
  defaultConfig?: Record<string, unknown>;
}

export interface AgentConversationMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  toolName?: string;
  timestamp: string;
}

export interface AgentStepDecision {
  thought: string;
  action: "tool_call" | "delegate" | "final_answer";
  toolName?: string;
  toolArgs?: Record<string, unknown>;
  targetAgentId?: string;
  task?: string;
  contextSlice?: Record<string, unknown>;
  finalOutput?: unknown;
  reasoning: string;
  alternatives?: string[];
}

export interface AgentDecisionLog {
  executionId?: string;
  nodeId: string;
  agentId: string;
  iteration: number;
  action: AgentStepDecision["action"];
  toolChosen?: string;
  reasoning: string;
  alternatives: string[];
  allowed: boolean;
  blockedByConstraint?: string;
  timestamp: string;
}

export interface AgentMessageRecord {
  executionId?: string;
  senderAgentId: string;
  receiverAgentId: string;
  task: string;
  payload: Record<string, unknown>;
  response?: unknown;
  status: "completed" | "failed" | "deadlock";
  error?: string;
  timestamp: string;
}

export interface AgentDecisionInput {
  agentId: string;
  agentNode: WorkflowNode;
  instructions: string;
  constraints: DecisionConstraintRule[];
  availableTools: AgentToolSpec[];
  context: Record<string, unknown>;
  upstreamOutputs: Record<string, unknown>;
  history: AgentConversationMessage[];
  iteration: number;
}

export type AgentDecisionProvider = (
  input: AgentDecisionInput
) => Promise<AgentStepDecision>;

export type AgentToolRunner = (
  node: WorkflowNode,
  context: Record<string, unknown>
) => Promise<Record<string, unknown>>;

export interface AgentExecutorOptions {
  executionId?: string;
  workflowId?: string;
  ownerId?: string;
  backendUrl?: string;
  internalSecret?: string;
  fetchImpl?: typeof fetch;
  useBackendAi?: boolean;
  decisionProvider?: AgentDecisionProvider;
  toolRunner?: AgentToolRunner;
  agentsById?: Record<string, WorkflowNode>;
  resolveAgent?: (agentId: string) => Promise<WorkflowNode | null>;
  eventEmitter?: ExecutionEventEmitter;
  onDecision?: (log: AgentDecisionLog) => void | Promise<void>;
  onAgentMessage?: (message: AgentMessageRecord) => void | Promise<void>;
  delegationStack?: string[];
  maxSteps?: number;
  maxDelegationDepth?: number;
}

export interface ConstraintCheckResult {
  allowed: boolean;
  violatedRule?: string;
}

function normalizeTools(rawTools: unknown): AgentToolSpec[] {
  if (!Array.isArray(rawTools)) return [];
  const specs: AgentToolSpec[] = [];
  for (const entry of rawTools) {
    if (typeof entry === "string" && entry.trim()) {
      const normalized = entry.trim();
      const lower = normalized.toLowerCase();
      const type: AgentToolSpec["type"] = lower.includes("email")
        ? "email"
        : lower.includes("slack")
          ? "slack"
          : lower.includes("db") || lower.includes("database") || lower.includes("sheet")
            ? "database"
            : lower.includes("delay")
              ? "delay"
              : "api";
      specs.push({ name: normalized, type, label: normalized });
      continue;
    }
    if (entry && typeof entry === "object") {
      const obj = entry as Partial<AgentToolSpec> & { id?: string };
      const name = String(obj.name ?? obj.id ?? obj.type ?? "").trim();
      if (!name) continue;
      specs.push({
        name,
        type: obj.type ?? "api",
        label: obj.label ?? name,
        description: obj.description,
        defaultConfig: obj.defaultConfig,
      });
    }
  }
  return specs;
}

function normalizeConstraints(rawConstraints: unknown): DecisionConstraintRule[] {
  if (!Array.isArray(rawConstraints)) {
    if (typeof rawConstraints === "string" && rawConstraints.trim()) {
      return rawConstraints
        .split(/\r?\n|;/)
        .map((line) => line.trim())
        .filter(Boolean);
    }
    return [];
  }
  return rawConstraints.filter(
    (entry): entry is DecisionConstraintRule =>
      (typeof entry === "string" && entry.trim().length > 0) ||
      Boolean(entry && typeof entry === "object" && "type" in entry && "target" in entry)
  );
}

/**
 * Evaluates whether a proposed agent tool call satisfies all user-defined decision guardrails (M3).
 */
export function checkDecisionConstraints(
  decision: AgentStepDecision,
  constraints: DecisionConstraintRule[],
  availableTools: AgentToolSpec[] = []
): ConstraintCheckResult {
  if (decision.action !== "tool_call") {
    return { allowed: true };
  }

  const toolName = String(decision.toolName ?? "").trim();
  const toolLower = toolName.toLowerCase();
  const args = decision.toolArgs ?? {};
  const method = String(args.method ?? "").trim().toUpperCase();
  const serializedArgs = JSON.stringify(args).toLowerCase();

  for (const rule of constraints) {
    if (typeof rule === "string") {
      const ruleLower = rule.trim().toLowerCase();
      if (!ruleLower) continue;

      const preferMatch = ruleLower.match(/^prefer\s+([a-z0-9_ -]+?)\s+over\s+([a-z0-9_ -]+)$/);
      if (preferMatch) {
        const preferred = preferMatch[1].trim();
        const avoided = preferMatch[2].trim();
        const hasPreferred = availableTools.some(
          (t) => t.name.toLowerCase().includes(preferred) || t.type.toLowerCase().includes(preferred)
        );
        if (hasPreferred && toolLower.includes(avoided) && !toolLower.includes(preferred)) {
          return { allowed: false, violatedRule: rule };
        }
        continue;
      }

      if (
        (ruleLower.includes("never") || ruleLower.includes("block") || ruleLower.includes("no ")) &&
        ruleLower.includes("delete")
      ) {
        if (method === "DELETE" || toolLower.includes("delete") || serializedArgs.includes('"/delete')) {
          return { allowed: false, violatedRule: rule };
        }
        continue;
      }

      const forbidMatch = ruleLower.match(/(?:never call|never use|block|forbid|disallow)\s+(?:the\s+)?([a-z0-9_.-]+)/);
      if (forbidMatch && forbidMatch[1]) {
        const keyword = forbidMatch[1].replace(/s$/, "");
        if (
          toolLower.includes(keyword) ||
          method.toLowerCase() === keyword ||
          serializedArgs.includes(keyword)
        ) {
          return { allowed: false, violatedRule: rule };
        }
      }
      continue;
    }

    const targetLower = String(rule.target ?? "").trim().toLowerCase();
    if (!targetLower) continue;

    if (rule.type === "block_method" && method === targetLower.toUpperCase()) {
      return { allowed: false, violatedRule: rule.reason ?? `HTTP method '${rule.target}' is blocked` };
    }

    if (rule.type === "block_tool" && (toolLower === targetLower || toolLower.includes(targetLower))) {
      return { allowed: false, violatedRule: rule.reason ?? `Tool '${rule.target}' is blocked` };
    }

    if (rule.type === "block_pattern" && (toolLower.includes(targetLower) || serializedArgs.includes(targetLower))) {
      return {
        allowed: false,
        violatedRule: rule.reason ?? `Action matched blocked pattern '${rule.target}'`,
      };
    }

    if (rule.type === "prefer_tool" && toolLower.includes(targetLower)) {
      const preferred = String(rule.alternative ?? "").trim();
      const hasPreferred =
        !preferred ||
        availableTools.some(
          (t) =>
            t.name.toLowerCase().includes(preferred.toLowerCase()) ||
            t.type.toLowerCase().includes(preferred.toLowerCase())
        );
      if (hasPreferred) {
        return {
          allowed: false,
          violatedRule:
            rule.reason ?? `Prefer '${preferred || "alternative"}' over '${rule.target}'`,
        };
      }
    }
  }

  return { allowed: true };
}

function buildToolNode(
  toolName: string,
  toolArgs: Record<string, unknown>,
  availableTools: AgentToolSpec[],
  fallbackNodeId: string
): WorkflowNode {
  const matchedSpec = availableTools.find(
    (item) => item.name.toLowerCase() === toolName.toLowerCase()
  );
  const resolvedType = matchedSpec?.type;
  const lower = toolName.toLowerCase();

  let nodeType: WorkflowNode["type"] = "action";
  let label = matchedSpec?.label ?? toolName;

  if (resolvedType === "api" || lower.includes("http") || lower.includes("api") || typeof toolArgs.url === "string") {
    nodeType = "api";
  } else if (resolvedType === "email" || lower.includes("email")) {
    label = matchedSpec?.label ?? "Send Email";
  } else if (resolvedType === "slack" || lower.includes("slack")) {
    label = matchedSpec?.label ?? "Slack Message";
  } else if (resolvedType === "database" || lower.includes("database") || lower.includes("sheet")) {
    label = matchedSpec?.label ?? "Write to Database";
  } else if (resolvedType === "delay" || lower.includes("delay")) {
    label = matchedSpec?.label ?? "Delay";
  }

  return {
    id: `${fallbackNodeId}:tool:${toolName}`,
    type: nodeType,
    label,
    position: { x: 0, y: 0 },
    config: {
      ...(matchedSpec?.defaultConfig ?? {}),
      ...toolArgs,
    },
  };
}

async function postInternalTelemetry(
  backendUrl: string | undefined,
  internalSecret: string,
  fetchImpl: typeof fetch,
  path: string,
  body: unknown
): Promise<void> {
  if (!backendUrl) return;
  try {
    await fetchImpl(`${backendUrl.replace(/\/+$/, "")}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-engine-secret": internalSecret,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // Internal telemetry must never abort agent execution when backend routes are offline/unbuilt.
  }
}

function createDefaultDecisionProvider(
  fetchImpl: typeof fetch,
  backendUrl?: string,
  internalSecret = "flowforge_dev_internal_secret",
  useBackendAi = true
): AgentDecisionProvider {
  return async (input) => {
    const config = input.agentNode.config ?? {};

    if (useBackendAi && (typeof config.aiAgentUrl === "string" || backendUrl)) {
      const targetUrl =
        typeof config.aiAgentUrl === "string" && config.aiAgentUrl.trim()
          ? config.aiAgentUrl.trim()
          : `${backendUrl!.replace(/\/+$/, "")}/internal/ai/agent-step`;
      try {
        const response = await fetchImpl(targetUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-engine-secret": internalSecret,
          },
          body: JSON.stringify({
            agentId: input.agentId,
            instructions: input.instructions,
            constraints: input.constraints,
            availableTools: input.availableTools,
            context: input.context,
            upstreamOutputs: input.upstreamOutputs,
            history: input.history,
            iteration: input.iteration,
          }),
          signal: AbortSignal.timeout(15_000),
        });
        if (response.ok) {
          const decision = (await response.json()) as AgentStepDecision;
          if (decision && decision.action) return decision;
        }
      } catch {
        // Fallback smoothly when external AI bridge is unavailable in offline/Wave-1 runs.
      }
    }

    const plannedSteps = Array.isArray(config.toolPlan)
      ? (config.toolPlan as Array<Partial<AgentStepDecision>>)
      : [];
    if (input.iteration - 1 < plannedSteps.length) {
      const step = plannedSteps[input.iteration - 1];
      return {
        thought: step.thought ?? `Executing planned step ${input.iteration}`,
        action: step.action ?? (step.toolName ? "tool_call" : "final_answer"),
        toolName: step.toolName,
        toolArgs: step.toolArgs,
        targetAgentId: step.targetAgentId,
        task: step.task,
        contextSlice: step.contextSlice,
        finalOutput: step.finalOutput,
        reasoning: step.reasoning ?? "Configured agent tool plan",
        alternatives: step.alternatives ?? [],
      };
    }

    const lastToolEntry = [...input.history].reverse().find((item) => item.role === "tool");
    return {
      thought: "All required information is available to produce the final agent response.",
      action: "final_answer",
      reasoning: input.instructions
        ? `Synthesized agent result using instructions: ${input.instructions.slice(0, 120)}`
        : "Completed agent step",
      alternatives: [],
      finalOutput: {
        summary: lastToolEntry
          ? `Agent '${input.agentNode.label}' completed after tool execution.`
          : `Agent '${input.agentNode.label}' processed upstream context.`,
        lastObservation: lastToolEntry ? JSON.parse(lastToolEntry.content) : null,
        input: input.context.input ?? null,
      },
    };
  };
}

/**
 * Executes an AI Agent node via a bounded ReAct (Reason + Act) loop (M2),
 * enforcing runtime decision guardrails with full upstream context injection (M3)
 * and hierarchical multi-agent delegation with cycle deadlock detection (M4).
 */
export async function executeAgentNode(
  node: WorkflowNode,
  context: Record<string, unknown>,
  options: AgentExecutorOptions = {}
): Promise<Record<string, unknown>> {
  const config = node.config ?? {};
  const agentId = String(config.agentId ?? node.id).trim() || node.id;
  const instructions = String(
    config.instructions ?? config.goal ?? config.prompt ?? `Complete task for '${node.label}'`
  ).trim();
  const availableTools = normalizeTools(config.tools);
  const constraints = normalizeConstraints(config.constraints);
  const upstreamOutputs =
    context.steps && typeof context.steps === "object"
      ? (context.steps as Record<string, unknown>)
      : {};

  const delegationStack = options.delegationStack ?? [agentId];
  const maxDelegationDepth = options.maxDelegationDepth ?? 5;
  const maxSteps = Math.min(20, Math.max(1, Number(options.maxSteps ?? config.maxSteps ?? 8)));
  const fetchImpl = options.fetchImpl ?? fetch;
  const backendUrl = options.backendUrl ?? process.env.BACKEND_URL;
  const internalSecret =
    options.internalSecret ?? process.env.ENGINE_INTERNAL_SECRET ?? "flowforge_dev_internal_secret";
  const decisionProvider =
    options.decisionProvider ??
    createDefaultDecisionProvider(
      fetchImpl,
      backendUrl,
      internalSecret,
      options.useBackendAi !== false
    );

  const history: AgentConversationMessage[] = [
    {
      role: "system",
      content: `${instructions}${constraints.length ? ` | Guardrails: ${JSON.stringify(constraints)}` : ""}`,
      timestamp: new Date().toISOString(),
    },
    {
      role: "user",
      content: JSON.stringify({
        task: context.delegatedTask ?? instructions,
        input: context.input ?? null,
        upstreamOutputs,
      }),
      timestamp: new Date().toISOString(),
    },
  ];

  const decisions: AgentDecisionLog[] = [];
  const agentMessages: AgentMessageRecord[] = [];
  let blockedAttempts = 0;

  for (let iteration = 1; iteration <= maxSteps; iteration += 1) {
    const decision = await decisionProvider({
      agentId,
      agentNode: node,
      instructions,
      constraints,
      availableTools,
      context,
      upstreamOutputs,
      history,
      iteration,
    });

    history.push({
      role: "assistant",
      content: JSON.stringify(decision),
      toolName: decision.toolName,
      timestamp: new Date().toISOString(),
    });

    if (decision.action === "final_answer") {
      const logEntry: AgentDecisionLog = {
        ...(options.executionId ? { executionId: options.executionId } : {}),
        nodeId: node.id,
        agentId,
        iteration,
        action: "final_answer",
        reasoning: decision.reasoning || decision.thought,
        alternatives: decision.alternatives ?? [],
        allowed: true,
        timestamp: new Date().toISOString(),
      };
      decisions.push(logEntry);
      await options.onDecision?.(logEntry);
      if (options.executionId && options.workflowId && options.ownerId) {
        await options.eventEmitter?.emit({
          event: "agent:decision",
          executionId: options.executionId,
          workflowId: options.workflowId,
          ownerId: options.ownerId,
          nodeId: node.id,
          reasoning: logEntry.reasoning,
          timestamp: logEntry.timestamp,
        });
      }

      return {
        agentId,
        status: "completed",
        stepsTaken: iteration,
        result: decision.finalOutput ?? { summary: decision.thought },
        decisions,
        agentMessages,
        history,
      };
    }

    if (decision.action === "tool_call") {
      const toolName = String(decision.toolName ?? "").trim();
      if (!toolName) {
        throw new Error(`Agent '${node.label}' emitted a tool_call without toolName.`);
      }

      const constraintResult = checkDecisionConstraints(decision, constraints, availableTools);
      const logEntry: AgentDecisionLog = {
        ...(options.executionId ? { executionId: options.executionId } : {}),
        nodeId: node.id,
        agentId,
        iteration,
        action: "tool_call",
        toolChosen: toolName,
        reasoning: decision.reasoning || decision.thought,
        alternatives: decision.alternatives ?? [],
        allowed: constraintResult.allowed,
        ...(constraintResult.violatedRule
          ? { blockedByConstraint: constraintResult.violatedRule }
          : {}),
        timestamp: new Date().toISOString(),
      };
      decisions.push(logEntry);
      await options.onDecision?.(logEntry);

      if (options.executionId) {
        await postInternalTelemetry(
          backendUrl,
          internalSecret,
          fetchImpl,
          `/internal/executions/${encodeURIComponent(options.executionId)}/decisions`,
          logEntry
        );
      }
      if (options.executionId && options.workflowId && options.ownerId) {
        await options.eventEmitter?.emit({
          event: "agent:decision",
          executionId: options.executionId,
          workflowId: options.workflowId,
          ownerId: options.ownerId,
          nodeId: node.id,
          toolChosen: toolName,
          reasoning: logEntry.reasoning,
          ...(logEntry.blockedByConstraint
            ? { blockedByConstraint: logEntry.blockedByConstraint }
            : {}),
          timestamp: logEntry.timestamp,
        });
      }

      if (!constraintResult.allowed) {
        blockedAttempts += 1;
        history.push({
          role: "tool",
          toolName,
          content: JSON.stringify({
            blocked: true,
            constraint: constraintResult.violatedRule,
            instruction: "Tool call violated user guardrails. Choose a compliant alternative tool or return final_answer.",
          }),
          timestamp: new Date().toISOString(),
        });
        if (blockedAttempts >= 3 && iteration === maxSteps) {
          throw new Error(
            `Decision guardrail blocked tool '${toolName}': ${constraintResult.violatedRule}`
          );
        }
        continue;
      }

      if (!options.toolRunner) {
        throw new Error(`Agent '${node.label}' attempted tool '${toolName}' without an action toolRunner.`);
      }

      const toolNode = buildToolNode(toolName, decision.toolArgs ?? {}, availableTools, node.id);
      let observation: Record<string, unknown>;
      try {
        observation = await options.toolRunner(toolNode, context);
      } catch (toolError) {
        observation = {
          error: toolError instanceof Error ? toolError.message : "Tool execution failed",
        };
      }

      history.push({
        role: "tool",
        toolName,
        content: JSON.stringify(observation),
        timestamp: new Date().toISOString(),
      });
      continue;
    }

    if (decision.action === "delegate") {
      const targetAgentId = String(decision.targetAgentId ?? "").trim();
      const task = String(decision.task ?? `Subtask from ${agentId}`).trim();
      const payload = decision.contextSlice ?? { parentInput: context.input ?? null };

      if (!targetAgentId) {
        throw new Error(`Agent '${node.label}' attempted delegation without a targetAgentId.`);
      }

      if (delegationStack.includes(targetAgentId)) {
        const cycleMessage = `Deadlock detected: cyclic agent delegation '${delegationStack.join(" -> ")} -> ${targetAgentId}'.`;
        const deadlockRecord: AgentMessageRecord = {
          ...(options.executionId ? { executionId: options.executionId } : {}),
          senderAgentId: agentId,
          receiverAgentId: targetAgentId,
          task,
          payload,
          status: "deadlock",
          error: cycleMessage,
          timestamp: new Date().toISOString(),
        };
        agentMessages.push(deadlockRecord);
        await options.onAgentMessage?.(deadlockRecord);
        if (options.executionId) {
          await postInternalTelemetry(
            backendUrl,
            internalSecret,
            fetchImpl,
            `/internal/executions/${encodeURIComponent(options.executionId)}/agent-messages`,
            deadlockRecord
          );
        }
        if (options.executionId && options.workflowId && options.ownerId) {
          await options.eventEmitter?.emit({
            event: "agent:deadlock",
            executionId: options.executionId,
            workflowId: options.workflowId,
            ownerId: options.ownerId,
            nodeId: node.id,
            senderAgentId: agentId,
            receiverAgentId: targetAgentId,
            task,
            error: cycleMessage,
            timestamp: deadlockRecord.timestamp,
          });
        }
        throw new Error(cycleMessage);
      }

      if (delegationStack.length >= maxDelegationDepth) {
        throw new Error(
          `Maximum multi-agent delegation depth (${maxDelegationDepth}) exceeded at '${agentId} -> ${targetAgentId}'.`
        );
      }

      let subordinateNode = options.agentsById?.[targetAgentId] ?? null;
      if (!subordinateNode && options.resolveAgent) {
        subordinateNode = await options.resolveAgent(targetAgentId);
      }
      if (!subordinateNode) {
        throw new Error(
          `Delegated target agent '${targetAgentId}' could not be found in workflow or registry.`
        );
      }

      const subContext: Record<string, unknown> = {
        ...context,
        input: payload,
        delegatedTask: task,
        delegatedFrom: agentId,
      };

      const subResult = await executeAgentNode(subordinateNode, subContext, {
        ...options,
        delegationStack: [...delegationStack, targetAgentId],
      });

      const subMessages = Array.isArray(subResult.agentMessages)
        ? (subResult.agentMessages as AgentMessageRecord[])
        : [];
      const subDecisions = Array.isArray(subResult.decisions)
        ? (subResult.decisions as AgentDecisionLog[])
        : [];
      decisions.push(...subDecisions);

      const messageRecord: AgentMessageRecord = {
        ...(options.executionId ? { executionId: options.executionId } : {}),
        senderAgentId: agentId,
        receiverAgentId: targetAgentId,
        task,
        payload,
        response: subResult.result ?? subResult,
        status: "completed",
        timestamp: new Date().toISOString(),
      };
      agentMessages.push(messageRecord, ...subMessages);
      await options.onAgentMessage?.(messageRecord);
      if (options.executionId) {
        await postInternalTelemetry(
          backendUrl,
          internalSecret,
          fetchImpl,
          `/internal/executions/${encodeURIComponent(options.executionId)}/agent-messages`,
          messageRecord
        );
      }
      if (options.executionId && options.workflowId && options.ownerId) {
        await options.eventEmitter?.emit({
          event: "agent:message",
          executionId: options.executionId,
          workflowId: options.workflowId,
          ownerId: options.ownerId,
          nodeId: node.id,
          senderAgentId: agentId,
          receiverAgentId: targetAgentId,
          task,
          output: messageRecord.response,
          timestamp: messageRecord.timestamp,
        });
      }

      history.push({
        role: "tool",
        toolName: `delegate:${targetAgentId}`,
        content: JSON.stringify({
          delegatedTo: targetAgentId,
          task,
          response: subResult.result ?? subResult,
        }),
        timestamp: new Date().toISOString(),
      });
    }
  }

  if (blockedAttempts > 0) {
    throw new Error(
      `Agent '${node.label}' reached max steps (${maxSteps}) after guardrail refusals.`
    );
  }

  throw new Error(`Agent '${node.label}' exceeded maximum ReAct steps (${maxSteps}) without finishing.`);
}
