import {
  ExecutionAuthContext,
  MissingAuthContextError,
  UnauthorizedExecutionError,
  WorkflowNotFoundError,
  WorkflowRecord,
} from "../types/authContext";

export interface WorkflowRepository {
  getWorkflowById(workflowId: string): Promise<WorkflowRecord | null>;
}

export class InMemoryWorkflowRepository implements WorkflowRepository {
  private readonly workflows: Map<string, WorkflowRecord>;

  constructor(initialWorkflows: WorkflowRecord[] = []) {
    this.workflows = new Map(initialWorkflows.map((wf) => [wf.id, wf]));
  }

  add(workflow: WorkflowRecord): void {
    this.workflows.set(workflow.id, workflow);
  }

  async getWorkflowById(workflowId: string): Promise<WorkflowRecord | null> {
    return this.workflows.get(workflowId) ?? null;
  }
}

export class OwnershipGuard {
  constructor(private readonly workflowRepo: WorkflowRepository) {}

  async validate(
    authContext: ExecutionAuthContext | null | undefined
  ): Promise<WorkflowRecord> {
    if (!authContext) {
      throw new MissingAuthContextError(
        "Execution rejected: missing authentication context."
      );
    }

    if (!authContext.userId || !authContext.userId.trim()) {
      throw new MissingAuthContextError(
        "Execution rejected: missing authenticated userId."
      );
    }

    if (!authContext.workflowId || !authContext.workflowId.trim()) {
      throw new MissingAuthContextError(
        "Execution rejected: missing workflowId."
      );
    }

    const workflow = await this.workflowRepo.getWorkflowById(
      authContext.workflowId
    );
    if (!workflow) {
      throw new WorkflowNotFoundError(
        `Workflow '${authContext.workflowId}' not found.`
      );
    }

    if (workflow.ownerId !== authContext.userId) {
      throw new UnauthorizedExecutionError(
        `User '${authContext.userId}' is not authorized to execute workflow '${workflow.id}'.`
      );
    }

    return workflow;
  }
}