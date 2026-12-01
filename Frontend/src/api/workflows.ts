import { mockDelay, mockFailure } from "./client";
import { executionStore, workflowStore } from "./mock-data";
import type { Execution, Workflow } from "./types";

export async function getWorkflows(): Promise<Workflow[]> {
  return mockDelay(structuredClone(workflowStore));
}

export async function getWorkflow(id: string): Promise<Workflow> {
  const workflow = workflowStore.find((item) => item.id === id);
  return workflow ? mockDelay(structuredClone(workflow)) : mockFailure("Workflow not found.");
}

export async function saveWorkflow(input: Workflow): Promise<Workflow> {
  const workflow = { ...structuredClone(input), updatedAt: new Date().toISOString() };
  const index = workflowStore.findIndex((item) => item.id === workflow.id);
  if (index >= 0) workflowStore[index] = workflow;
  else workflowStore.unshift(workflow);
  return mockDelay(structuredClone(workflow));
}

export async function deleteWorkflow(id: string): Promise<void> {
  const index = workflowStore.findIndex((item) => item.id === id);
  if (index < 0) return mockFailure("Workflow not found.");
  workflowStore.splice(index, 1);
  return mockDelay(undefined);
}

export async function runWorkflow(id: string): Promise<Execution> {
  const workflow = workflowStore.find((item) => item.id === id);
  if (!workflow) return mockFailure("Workflow not found.");
  const execution: Execution = {
    id: `run_${Date.now()}`,
    workflowId: id,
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
  executionStore.unshift(execution);
  return mockDelay(structuredClone(execution), 480);
}
