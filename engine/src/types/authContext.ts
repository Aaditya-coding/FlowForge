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
}