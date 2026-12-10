import type { WorkflowNode } from "../types/workflow";

export type RecoveryStrategy = "none" | "ask_ai" | "fallback_node" | "skip";

export type RecoveryActionType =
  | "modify_input"
  | "alternative_api"
  | "skip"
  | "fallback_branch"
  | "fail";

export interface ErrorRecoveryContext {
  executionId: string;
  workflowId: string;
  ownerId: string;
  node: WorkflowNode;
  input: Record<string, unknown>;
  errorMessage: string;
}

export interface RecoveryInstruction {
  action: RecoveryActionType;
  diagnosis: string;
  patchedInput?: Record<string, unknown>;
  patchedConfig?: Record<string, unknown>;
  alternativeNode?: Partial<WorkflowNode>;
  reason?: string;
}

export type ErrorRecoveryProvider = (
  ctx: ErrorRecoveryContext
) => Promise<RecoveryInstruction>;

export function resolveRecoveryStrategy(node: WorkflowNode): RecoveryStrategy {
  const raw = String(node.config?.recoveryStrategy ?? "none").trim().toLowerCase();
  if (raw === "ask_ai" || raw.includes("ai")) return "ask_ai";
  if (raw === "fallback_node" || raw.includes("fallback")) return "fallback_node";
  if (raw === "skip") return "skip";
  return "none";
}

export interface RecoveryClientOptions {
  backendUrl?: string;
  internalSecret?: string;
  fetchImpl?: typeof fetch;
  recoveryProvider?: ErrorRecoveryProvider;
}

/**
 * Resolves an intelligent error recovery instruction after retries exhaust (M5):
 * checks custom provider first, then local fallback/skip strategies or backend AI diagnosis endpoint.
 */
export async function resolveErrorRecoveryInstruction(
  ctx: ErrorRecoveryContext,
  options: RecoveryClientOptions = {}
): Promise<RecoveryInstruction> {
  const strategy = resolveRecoveryStrategy(ctx.node);
  if (strategy === "none") {
    return { action: "fail", diagnosis: ctx.errorMessage };
  }

  if (options.recoveryProvider) {
    return options.recoveryProvider(ctx);
  }

  if (strategy === "skip") {
    return {
      action: "skip",
      diagnosis: `Skipped failed node '${ctx.node.label}' per recoveryStrategy='skip': ${ctx.errorMessage}`,
      reason: ctx.errorMessage,
    };
  }

  if (strategy === "fallback_node") {
    const config = ctx.node.config ?? {};
    const fallbackNode =
      (config.fallbackNode as Partial<WorkflowNode> | undefined) ??
      (config.alternativeNode as Partial<WorkflowNode> | undefined);

    if (fallbackNode && typeof fallbackNode === "object") {
      return {
        action: "alternative_api",
        diagnosis: `Switched to configured fallback node after failure: ${ctx.errorMessage}`,
        alternativeNode: fallbackNode,
      };
    }

    return {
      action: "fallback_branch",
      diagnosis: `Routed to outgoing fallback branch after failure: ${ctx.errorMessage}`,
      reason: ctx.errorMessage,
    };
  }

  const backendUrl = options.backendUrl ?? process.env.BACKEND_URL;
  if (!backendUrl) {
    return {
      action: "fail",
      diagnosis: `No AI recovery backend available for '${ctx.node.label}': ${ctx.errorMessage}`,
    };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const internalSecret =
    options.internalSecret ?? process.env.ENGINE_INTERNAL_SECRET ?? "flowforge_dev_internal_secret";

  try {
    const response = await fetchImpl(
      `${backendUrl.replace(/\/+$/, "")}/internal/executions/${encodeURIComponent(ctx.executionId)}/recover`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-engine-secret": internalSecret,
        },
        body: JSON.stringify({
          executionId: ctx.executionId,
          workflowId: ctx.workflowId,
          nodeId: ctx.node.id,
          nodeLabel: ctx.node.label,
          nodeType: ctx.node.type,
          nodeConfig: ctx.node.config ?? {},
          inputData: ctx.input,
          errorMessage: ctx.errorMessage,
        }),
        signal: AbortSignal.timeout(15_000),
      }
    );

    if (!response.ok) {
      return {
        action: "fail",
        diagnosis: `AI recovery service returned HTTP ${response.status} for '${ctx.node.label}'.`,
      };
    }

    const body = (await response.json()) as Partial<RecoveryInstruction>;
    return {
      action: body.action ?? "fail",
      diagnosis: body.diagnosis ?? ctx.errorMessage,
      ...(body.patchedInput ? { patchedInput: body.patchedInput } : {}),
      ...(body.patchedConfig ? { patchedConfig: body.patchedConfig } : {}),
      ...(body.alternativeNode ? { alternativeNode: body.alternativeNode } : {}),
      ...(body.reason ? { reason: body.reason } : {}),
    };
  } catch (err) {
    return {
      action: "fail",
      diagnosis:
        err instanceof Error
          ? `AI recovery request failed: ${err.message}`
          : "AI recovery request failed.",
    };
  }
}
