import { apiRequest, BASE_URL, getAuthToken } from "./client";
import type { Execution, ExecutionStep, LiveExecutionEvent } from "./types";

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

/**
 * Subscribes to Backend SSE stream (`/executions/:id/stream`) for real-time A5 monitoring.
 * Returns an unsubscribe cleanup callback; falls back silently when SSE endpoint is absent.
 */
export function subscribeToExecutionEvents(
  executionId: string,
  onEvent: (event: LiveExecutionEvent) => void,
): () => void {
  if (typeof EventSource === "undefined") {
    return () => {};
  }

  let closed = false;
  const token = getAuthToken();
  const streamUrl = new URL(
    `${BASE_URL}/executions/${encodeURIComponent(executionId)}/stream`,
    window.location.origin,
  );
  if (token) {
    streamUrl.searchParams.set("token", token);
  }
  const source = new EventSource(streamUrl.toString());

  const handlePayload = (raw: MessageEvent<string>) => {
    if (closed) return;
    try {
      const parsed = JSON.parse(raw.data) as LiveExecutionEvent;
      if (parsed && parsed.executionId) {
        onEvent(parsed);
      }
    } catch {
      // Ignore malformed keepalive or comment frames
    }
  };

  for (const eventName of [
    "node:started",
    "node:completed",
    "node:failed",
    "node:retrying",
    "node:skipped",
    "execution:completed",
  ]) {
    source.addEventListener(eventName, handlePayload as EventListener);
  }
  source.onmessage = handlePayload;
  source.onerror = () => {
    // Close SSE connection cleanly if stream route returns 404/unavailable; polling continues.
    if (!closed) {
      closed = true;
      source.close();
    }
  };

  return () => {
    closed = true;
    source.close();
  };
}
