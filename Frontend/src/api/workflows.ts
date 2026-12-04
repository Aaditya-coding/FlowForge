import { ApiRequestError, apiRequest, BASE_URL } from "./client";
import type {
  ApiConnectionTestResult,
  Execution,
  HttpAuthConfig,
  HttpKeyValueRow,
  WebhookEventRecord,
  Workflow,
  WorkflowStatus,
} from "./types";

function notifyWorkflowsChanged() {
  window.dispatchEvent(new Event("flowforge:workflows-changed"));
}

function isEndpointUnavailable(reason: unknown): boolean {
  return reason instanceof ApiRequestError && (reason.status === 404 || reason.status === 501);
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

export async function updateWorkflowStatus(
  id: string,
  status: WorkflowStatus,
  fallbackWorkflow?: Workflow,
): Promise<Workflow> {
  try {
    const updated = await apiRequest<Workflow>(`/workflows/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    notifyWorkflowsChanged();
    return updated;
  } catch (reason) {
    if (!isEndpointUnavailable(reason)) throw reason;
    const base = fallbackWorkflow ?? (await getWorkflow(id));
    return saveWorkflow({ ...base, status });
  }
}

export async function duplicateWorkflow(
  id: string,
  fallbackWorkflow?: Workflow,
): Promise<Workflow> {
  try {
    const copy = await apiRequest<Workflow>(`/workflows/${encodeURIComponent(id)}/duplicate`, {
      method: "POST",
    });
    notifyWorkflowsChanged();
    return copy;
  } catch (reason) {
    if (!isEndpointUnavailable(reason)) throw reason;
    const source = fallbackWorkflow ?? (await getWorkflow(id));
    return saveWorkflow(
      {
        ...source,
        id: `wf_${Date.now()}`,
        name: `${source.name} copy`,
        status: "draft",
        updatedAt: new Date().toISOString(),
      },
      true,
    );
  }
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

export async function testApiConnection(input: {
  method: string;
  url: string;
  headers?: HttpKeyValueRow[] | Record<string, string>;
  body?: string;
  bodyType?: "json" | "form-data";
  formData?: HttpKeyValueRow[];
  auth?: HttpAuthConfig;
  timeoutMs?: number;
}): Promise<ApiConnectionTestResult> {
  const start = performance.now();
  try {
    return await apiRequest<ApiConnectionTestResult>("/api-connector/test", {
      method: "POST",
      body: JSON.stringify(input),
    });
  } catch (reason) {
    if (!isEndpointUnavailable(reason)) {
      return {
        ok: false,
        status: reason instanceof ApiRequestError ? reason.status : 0,
        durationMs: Math.round(performance.now() - start),
        data: null,
        error: reason instanceof Error ? reason.message : "Test connection failed.",
      };
    }

    // Fallback browser-direct preview while Backend HTTP connector endpoint is pending
    const headers: Record<string, string> = {};
    if (Array.isArray(input.headers)) {
      for (const row of input.headers) {
        if (row.enabled !== false && row.key.trim()) headers[row.key.trim()] = row.value;
      }
    } else if (input.headers) {
      Object.assign(headers, input.headers);
    }

    const urlObj = new URL(input.url);
    if (input.auth?.type === "bearer" && input.auth.token) {
      headers.Authorization = `Bearer ${input.auth.token}`;
    } else if (input.auth?.type === "api_key" && input.auth.token) {
      if (input.auth.apiKeyLocation === "query") {
        urlObj.searchParams.set(input.auth.queryParamName || "api_key", input.auth.token);
      } else {
        headers[input.auth.headerName || "x-api-key"] = input.auth.token;
      }
    } else if (input.auth?.type === "basic" && (input.auth.username || input.auth.password)) {
      headers.Authorization = `Basic ${btoa(`${input.auth.username ?? ""}:${input.auth.password ?? ""}`)}`;
    }

    const method = (input.method || "GET").toUpperCase();
    let body: string | undefined;
    if (!["GET", "HEAD"].includes(method)) {
      if (input.bodyType === "form-data" && Array.isArray(input.formData)) {
        const params = new URLSearchParams();
        for (const row of input.formData) {
          if (row.enabled !== false && row.key.trim()) params.append(row.key.trim(), row.value);
        }
        body = params.toString();
        if (!headers["Content-Type"]) headers["Content-Type"] = "application/x-www-form-urlencoded";
      } else if (input.body?.trim()) {
        body = input.body;
        if (!headers["Content-Type"]) headers["Content-Type"] = "application/json";
      }
    }

    try {
      const response = await fetch(urlObj.toString(), {
        method,
        headers,
        ...(body !== undefined ? { body } : {}),
        signal: AbortSignal.timeout(input.timeoutMs ?? 8000),
      });
      const text = await response.text();
      let parsed: unknown = text;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        // Non-JSON text payload preserved
      }
      return {
        ok: response.ok,
        status: response.status,
        durationMs: Math.round(performance.now() - start),
        viaConnector: false,
        data: parsed,
        ...(response.ok ? {} : { error: `HTTP ${response.status}` }),
      };
    } catch (fetchErr) {
      return {
        ok: false,
        status: 0,
        durationMs: Math.round(performance.now() - start),
        data: null,
        error: fetchErr instanceof Error ? fetchErr.message : "Network/CORS error testing URL.",
      };
    }
  }
}

export async function getWebhookEvents(workflowId: string): Promise<WebhookEventRecord[]> {
  try {
    return await apiRequest<WebhookEventRecord[]>(
      `/workflows/${encodeURIComponent(workflowId)}/webhooks/events`,
    );
  } catch (reason) {
    if (isEndpointUnavailable(reason)) return [];
    throw reason;
  }
}

export async function sendWebhookTest(
  workflowId: string,
  options?: { secret?: string; payload?: Record<string, unknown> },
): Promise<{ statusCode: number; executionId?: string; response: unknown }> {
  const response = await fetch(`${BASE_URL}/webhooks/${encodeURIComponent(workflowId)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(options?.secret ? { "x-webhook-secret": options.secret } : {}),
    },
    body: JSON.stringify(options?.payload ?? { event: "webhook.test", sample: true, timestamp: new Date().toISOString() }),
  });

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const msg =
      body && typeof body === "object" && "message" in body
        ? String((body as { message: unknown }).message)
        : `Webhook test returned HTTP ${response.status}`;
    throw new ApiRequestError(msg, response.status);
  }

  return {
    statusCode: response.status,
    executionId:
      body && typeof body === "object" && "executionId" in body
        ? String((body as { executionId: unknown }).executionId)
        : undefined,
    response: body,
  };
}
