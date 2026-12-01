import { OwnershipGuard } from "../guards/ownershipGuard";
import { ExecutionAuthContext } from "../types/authContext";

export interface ExecutionResult {
  status: "authorized";
  workflowId: string;
  ownerId: string;
  triggerPayload: Record<string, unknown>;
}

export class WorkflowExecutionEngine {
  constructor(private readonly ownershipGuard: OwnershipGuard) {}

  async execute(
    authContext: ExecutionAuthContext | null | undefined,
    triggerPayload: Record<string, unknown> = {}
  ): Promise<ExecutionResult> {
    const workflow = await this.ownershipGuard.validate(authContext);

    return {
      status: "authorized",
      workflowId: workflow.id,
      ownerId: workflow.ownerId,
      triggerPayload,
    };
  }
}