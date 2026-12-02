import {
  getActiveUserId,
  mockDelay,
  mockFailure,
  readUserStorage,
  writeUserStorage,
} from "./client";
import { executionStore, workflowStore } from "./mock-data";
import type { Execution, Workflow } from "./types";

function loadWorkflows(): Workflow[] {
  return readUserStorage<Workflow[]>("workflows", () =>
    getActiveUserId() === "usr_demo" ? structuredClone(workflowStore) : [],
  );
}

function saveWorkflowList(workflows: Workflow[]) {
  writeUserStorage("workflows", workflows);
  window.dispatchEvent(new Event("flowforge:workflows-changed"));
}

function loadExecutions(): Execution[] {
  return readUserStorage<Execution[]>("executions", () =>
    getActiveUserId() === "usr_demo" ? structuredClone(executionStore) : [],
  );
}

export async function getWorkflows(): Promise<Workflow[]> {
  return mockDelay(structuredClone(loadWorkflows()));
}

export async function getWorkflow(id: string): Promise<Workflow> {
  const workflow = loadWorkflows().find((item) => item.id === id);
  return workflow ? mockDelay(structuredClone(workflow)) : mockFailure("Workflow not found.");
}

export async function saveWorkflow(input: Workflow, isNew = false): Promise<Workflow> {
  const workflows = loadWorkflows();
  const workflow = {
    ...structuredClone(input),
    id: input.id || `wf_${Date.now()}`,
    updatedAt: new Date().toISOString(),
  };
  const index = isNew ? -1 : workflows.findIndex((item) => item.id === workflow.id);
  if (index >= 0) workflows[index] = workflow;
  else workflows.unshift(workflow);
  saveWorkflowList(workflows);
  return mockDelay(structuredClone(workflow));
}

export async function deleteWorkflow(id: string): Promise<void> {
  const workflows = loadWorkflows();
  const index = workflows.findIndex((item) => item.id === id);
  if (index < 0) return mockFailure("Workflow not found.");
  workflows.splice(index, 1);
  saveWorkflowList(workflows);
  return mockDelay(undefined);
}

export async function runWorkflow(id: string): Promise<Execution> {
  const workflow = loadWorkflows().find((item) => item.id === id);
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
  const executions = loadExecutions();
  executions.unshift(execution);
  writeUserStorage("executions", executions);
  return mockDelay(structuredClone(execution), 480);
}
