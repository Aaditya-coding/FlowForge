import { apiRequest } from "./client";
import type { Execution, Workflow } from "./types";

function notifyWorkflowsChanged() {
  window.dispatchEvent(new Event("flowforge:workflows-changed"));
}

export async function getWorkflows(): Promise<Workflow[]> {
  return apiRequest<Workflow[]>("/workflows");
}

export async function getWorkflow(id: string): Promise<Workflow> {
  return apiRequest<Workflow>(`/workflows/${encodeURIComponent(id)}`);
}

export async function saveWorkflow(input: Workflow, isNew = false): Promise<Workflow> {
  const payload = {
    name: input.name,
    description: input.description ?? "",
    status: input.status,
    trigger: input.trigger,
    schedule: input.schedule ?? "Trigger controlled",
    errorHandling: input.errorHandling ?? "Stop and notify",
    nodes: input.nodes,
    edges: input.edges,
  };

  const shouldCreate = isNew || !input.id || input.id.startsWith("wf_");
  const saved = shouldCreate
    ? await apiRequest<Workflow>("/workflows", {
        method: "POST",
        body: JSON.stringify(payload),
      })
    : await apiRequest<Workflow>(`/workflows/${encodeURIComponent(input.id)}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });

  notifyWorkflowsChanged();
  return saved;
}

export async function deleteWorkflow(id: string): Promise<void> {
  await apiRequest<{ message: string }>(`/workflows/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  notifyWorkflowsChanged();
}

export async function runWorkflow(
  id: string,
  options?: { triggerType?: string; payload?: Record<string, unknown> },
): Promise<Execution> {
  return apiRequest<Execution>(`/workflows/${encodeURIComponent(id)}/execute`, {
    method: "POST",
    body: JSON.stringify({
      ...(options?.triggerType ? { triggerType: options.triggerType } : {}),
      payload: options?.payload ?? {},
    }),
  });
}
