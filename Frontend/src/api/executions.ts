import { apiRequest } from "./client";
import type { Execution, ExecutionStep } from "./types";

export async function getExecutions(workflowId?: string): Promise<Execution[]> {
  if (workflowId && workflowId !== "all") {
    return apiRequest<Execution[]>(
      `/workflows/${encodeURIComponent(workflowId)}/executions`,
    );
  }
  return apiRequest<Execution[]>("/executions");
}

export async function getExecution(id: string): Promise<Execution> {
  return apiRequest<Execution>(`/executions/${encodeURIComponent(id)}`);
}

export async function getExecutionSteps(id: string): Promise<ExecutionStep[]> {
  return apiRequest<ExecutionStep[]>(`/executions/${encodeURIComponent(id)}/steps`);
}
