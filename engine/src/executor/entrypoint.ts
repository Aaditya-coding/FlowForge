import { OwnershipGuard } from "../guards/ownershipGuard";
import { ExecutionAuthContext, type WorkflowRecord } from "../types/authContext";
import { assertValidWorkflowGraph } from "../validators/workflowValidator";

export interface ExecutionResult {
  status: "authorized";
  workflowId: string;
  ownerId: string;
  triggerPayload: Record<string, unknown>;
  executionOrder?: string[];
}

export class WorkflowExecutionEngine {
  constructor(private readonly ownershipGuard: OwnershipGuard) {}

  async validateWorkflow(
    authContext: ExecutionAuthContext | null | undefined
  ): Promise<{ workflow: WorkflowRecord; executionOrder?: string[] }> {
    const workflow = await this.ownershipGuard.validate(authContext);

    // B1 in-memory records may omit nodes/edges; validate graph whenever B2 graph fields exist.
    if (workflow.nodes === undefined && workflow.edges === undefined) {
      return { workflow };
    }

    const executionOrder = assertValidWorkflowGraph({
      nodes: workflow.nodes ?? [],
      edges: workflow.edges ?? [],
    });

    return { workflow, executionOrder };
  }

  async execute(
    authContext: ExecutionAuthContext | null | undefined,
    triggerPayload: Record<string, unknown> = {}
  ): Promise<ExecutionResult> {
    const { workflow, executionOrder } = await this.validateWorkflow(authContext);

    return {
      status: "authorized",
      workflowId: workflow.id,
      ownerId: workflow.ownerId,
      triggerPayload,
      ...(executionOrder ? { executionOrder } : {}),
    };
  }
}
