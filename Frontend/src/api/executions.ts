import { mockDelay, mockFailure } from "./client";
import { executionStore } from "./mock-data";
import type { Execution } from "./types";

export async function getExecutions(): Promise<Execution[]> {
  return mockDelay(structuredClone(executionStore));
}

export async function getExecution(id: string): Promise<Execution> {
  const execution = executionStore.find((item) => item.id === id);
  return execution ? mockDelay(structuredClone(execution)) : mockFailure("Execution not found.");
}
