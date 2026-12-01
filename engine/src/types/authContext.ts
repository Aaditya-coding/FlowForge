import type {
  WorkflowEdge,
  WorkflowNode,
  WorkflowStatus,
  WorkflowValidationIssue,
} from "./workflow";

export class ExecutionAuthError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 403) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class MissingAuthContextError extends ExecutionAuthError {
  constructor(message = "Execution rejected: missing authentication context.") {
    super(message, 401);
  }
}

export class UnauthorizedExecutionError extends ExecutionAuthError {
  constructor(message = "Execution rejected: user does not own this workflow.") {
    super(message, 403);
  }
}

export class WorkflowNotFoundError extends ExecutionAuthError {
  constructor(message = "Workflow not found.") {
    super(message, 404);
  }
}

export class InvalidWorkflowGraphError extends ExecutionAuthError {
  public readonly issues: WorkflowValidationIssue[];

  constructor(
    issues: WorkflowValidationIssue[],
    message = "Workflow graph validation failed."
  ) {
    const details = issues.map((issue) => issue.message).join("; ");
    super(details ? `${message} ${details}` : message, 400);
    this.issues = issues;
  }
}

export interface ExecutionAuthContext {
  userId: string;
  workflowId: string;
  email?: string;
  role?: string;
}

export interface WorkflowRecord {
  id: string;
  ownerId: string;
  name?: string;
  description?: string;
  status?: WorkflowStatus;
  trigger?: string;
  schedule?: string;
  errorHandling?: string;
  nodes?: WorkflowNode[];
  edges?: WorkflowEdge[];
  updatedAt?: string;
}
