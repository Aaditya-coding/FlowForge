import {
  apiRequest,
  getActiveUserId,
  mockDelay,
  readUserStorage,
  writeUserStorage,
} from "./client";
import { executionStore } from "./mock-data";
import type { Execution, Workflow } from "./types";

function notifyWorkflowsChanged() {
  window.dispatchEvent(new Event("flowforge:workflows-changed"));
}

function loadExecutions(): Execution[] {
  return readUserStorage<Execution[]>("executions", () =>
    getActiveUserId() === "usr_demo" ? structuredClone(executionStore) : [],
  );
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

export async function runWorkflow(id: string): Promise<Execution> {
  const workflow = await getWorkflow(id);
  const execution: Execution = {
    id: `run_${Date.now()}`,
    workflowId: workflow.id,
    status: "running",
    startedAt: new Date().toISOString(),
    durationMs: 0,
    steps: workflow.nodes.slice(0, 1).map((node) => ({
      nodeId: node.id,
      status: "running",
      startedAt: new Date().toISOString(),
      durationMs: 0,
      input: { sample: true },
      output: null,
      retryCount: 0,
    })),
  };
  const executions = loadExecutions();
  executions.unshift(execution);
  writeUserStorage("executions", executions);
  return mockDelay(structuredClone(execution), 480);
}
