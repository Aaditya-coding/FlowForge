import { getActiveUserId, mockDelay, mockFailure, readUserStorage } from "./client";
import { executionStore } from "./mock-data";
import type { Execution } from "./types";

function loadExecutions(): Execution[] {
  return readUserStorage<Execution[]>("executions", () =>
    getActiveUserId() === "usr_demo" ? structuredClone(executionStore) : [],
  );
}

export async function getExecutions(): Promise<Execution[]> {
  return mockDelay(structuredClone(loadExecutions()));
}

export async function getExecution(id: string): Promise<Execution> {
  const execution = loadExecutions().find((item) => item.id === id);
  return execution ? mockDelay(structuredClone(execution)) : mockFailure("Execution not found.");
}
