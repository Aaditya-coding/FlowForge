import type { WorkflowNode } from "../types/workflow";
import { executeAgentNode, type AgentExecutorOptions } from "./agentExecutor";

export interface HttpKeyValuePair {
  key: string;
  value: string;
  enabled?: boolean;
}

export interface HttpAuthConfig {
  type?: "none" | "bearer" | "api_key" | "basic";
  token?: string;
  headerName?: string;
  apiKeyLocation?: "header" | "query";
  queryParamName?: string;
  username?: string;
  password?: string;
  credentialId?: string;
}

export interface ActionExecutorOptions {
  fetchImpl?: typeof fetch;
  emailWebhookUrl?: string;
  maxDelayMs?: number;
  connectorUrl?: string;
  useBackendConnector?: boolean;
  internalSecret?: string;
  agentOptions?: AgentExecutorOptions;
}

export type ActionKind = "api" | "email" | "slack" | "database" | "delay" | "agent";

/**
 * Infers the runtime action executor kind from node type, label, and config fields.
 */
export function resolveActionKind(node: Pick<WorkflowNode, "type" | "label" | "config">): ActionKind {
  if (node.type === "api") return "api";
  if (node.type === "agent") return "agent";

  const hint = `${node.label} ${JSON.stringify(node.config ?? {})}`.toLowerCase();
  if (hint.includes("email") || (typeof node.config?.to === "string" && "subject" in (node.config ?? {}))) {
    return "email";
  }
  if (hint.includes("slack") || typeof node.config?.channel === "string") {
    return "slack";
  }
  if (
    hint.includes("database") ||
    hint.includes("sheet") ||
    typeof node.config?.destination === "string"
  ) {
    return "database";
  }
  return "delay";
}

function resolveDotPath(source: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((current, key) => {
    if (current && typeof current === "object" && key in (current as Record<string, unknown>)) {
      return (current as Record<string, unknown>)[key];
    }
    return undefined;
  }, source);
}

/**
 * Replaces `{{path}}` placeholders using the supplied runtime execution context.
 */
export function interpolateTemplate(
  template: string,
  context: Record<string, unknown>
): string {
  return template.replace(/\{\{\s*([^}]+)\s*\}\}/g, (_match, rawPath: string) => {
    const value = resolveDotPath(context, rawPath.trim());
    if (value === undefined || value === null) return "";
    return typeof value === "object" ? JSON.stringify(value) : String(value);
  });
}

function parseDurationMs(config: Record<string, unknown>, maxDelayMs: number): number {
  if (typeof config.durationMs === "number" && Number.isFinite(config.durationMs)) {
    return Math.min(maxDelayMs, Math.max(0, Math.round(config.durationMs)));
  }

  const raw = String(config.duration ?? "200ms").trim().toLowerCase();
  const match = raw.match(/^(\d+(?:\.\d+)?)\s*(ms|s|sec|second|seconds|m|min|minute|minutes)?$/);
  if (!match) return Math.min(maxDelayMs, 200);

  const amount = Number(match[1]);
  const unit = match[2] ?? "ms";
  const multiplier = unit.startsWith("m") && unit !== "ms" ? 60_000 : unit.startsWith("s") ? 1_000 : 1;
  return Math.min(maxDelayMs, Math.max(0, Math.round(amount * multiplier)));
}

function parseKeyValuePairs(
  value: unknown,
  context: Record<string, unknown>
): Record<string, string> {
  if (Array.isArray(value)) {
    const out: Record<string, string> = {};
    for (const item of value) {
      if (!item || typeof item !== "object") continue;
      const pair = item as Partial<HttpKeyValuePair>;
      if (pair.enabled === false) continue;
      const key = interpolateTemplate(String(pair.key ?? "").trim(), context);
      if (!key) continue;
      out[key] = interpolateTemplate(String(pair.value ?? ""), context);
    }
    return out;
  }

  if (value && typeof value === "object") {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = typeof v === "string" ? interpolateTemplate(v, context) : String(v);
    }
    return out;
  }

  if (typeof value === "string" && value.trim()) {
    const interpolated = interpolateTemplate(value, context);
    try {
      const parsed: unknown = JSON.parse(interpolated);
      if (Array.isArray(parsed)) {
        return parseKeyValuePairs(parsed, context);
      }
      if (parsed && typeof parsed === "object") {
        return Object.fromEntries(
          Object.entries(parsed as Record<string, unknown>).map(([k, v]) => [k, String(v)])
        );
      }
    } catch {
      return {};
    }
  }

  return {};
}

function applyHttpAuth(
  parsedUrl: URL,
  headers: Record<string, string>,
  rawAuth: unknown,
  context: Record<string, unknown>
): HttpAuthConfig | undefined {
  if (!rawAuth || typeof rawAuth !== "object") return undefined;
  const auth = rawAuth as HttpAuthConfig;
  const authType = auth.type ?? "none";
  if (authType === "none") return { type: "none" };

  if (authType === "bearer") {
    const token = interpolateTemplate(String(auth.token ?? "").trim(), context);
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return { type: "bearer", ...(auth.credentialId ? { credentialId: auth.credentialId } : {}) };
  }

  if (authType === "api_key") {
    const token = interpolateTemplate(String(auth.token ?? "").trim(), context);
    if (token) {
      if (auth.apiKeyLocation === "query") {
        const paramName = interpolateTemplate(String(auth.queryParamName ?? "api_key").trim(), context) || "api_key";
        parsedUrl.searchParams.set(paramName, token);
      } else {
        const headerName = interpolateTemplate(String(auth.headerName ?? "x-api-key").trim(), context) || "x-api-key";
        headers[headerName] = token;
      }
    }
    return {
      type: "api_key",
      apiKeyLocation: auth.apiKeyLocation ?? "header",
      ...(auth.credentialId ? { credentialId: auth.credentialId } : {}),
    };
  }

  if (authType === "basic") {
    const username = interpolateTemplate(String(auth.username ?? ""), context);
    const password = interpolateTemplate(String(auth.password ?? ""), context);
    if (username || password) {
      headers.Authorization = `Basic ${Buffer.from(`${username}:${password}`, "utf8").toString("base64")}`;
    }
    return { type: "basic", ...(auth.credentialId ? { credentialId: auth.credentialId } : {}) };
  }

  return undefined;
}

function resolveRequestBody(
  method: string,
  config: Record<string, unknown>,
  headers: Record<string, string>,
  context: Record<string, unknown>
): string | undefined {
  if (["GET", "HEAD"].includes(method)) return undefined;

  const bodyType = String(config.bodyType ?? "json").toLowerCase();
  if (bodyType === "form-data") {
    const fields = parseKeyValuePairs(config.formData ?? config.body, context);
    const entries = Object.entries(fields);
    if (entries.length === 0) return undefined;
    if (!headers["Content-Type"] && !headers["content-type"]) {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
    }
    return new URLSearchParams(fields).toString();
  }

  if (config.body === undefined) return undefined;
  if (typeof config.body === "string") {
    const interpolated = interpolateTemplate(config.body, context);
    if (interpolated.trim()) {
      if (!headers["Content-Type"] && !headers["content-type"]) {
        headers["Content-Type"] = "application/json";
      }
      return interpolated;
    }
    return undefined;
  }

  if (typeof config.body === "object" && config.body !== null) {
    const interpolatedJson = interpolateTemplate(JSON.stringify(config.body), context);
    if (!headers["Content-Type"] && !headers["content-type"]) {
      headers["Content-Type"] = "application/json";
    }
    return interpolatedJson;
  }

  return undefined;
}

function resolveConnectorUrl(options: ActionExecutorOptions): string | undefined {
  if (options.connectorUrl) return options.connectorUrl.replace(/\/+$/, "");
  if (process.env.BACKEND_HTTP_CONNECTOR_URL) {
    return process.env.BACKEND_HTTP_CONNECTOR_URL.replace(/\/+$/, "");
  }
  if (options.useBackendConnector && process.env.BACKEND_URL) {
    return `${process.env.BACKEND_URL.replace(/\/+$/, "")}/internal/http-connector/execute`;
  }
  return undefined;
}

async function executeHttpApiNode(
  node: WorkflowNode,
  context: Record<string, unknown>,
  fetchImpl: typeof fetch,
  options: ActionExecutorOptions
): Promise<Record<string, unknown>> {
  const config = node.config ?? {};
  const rawUrl = interpolateTemplate(String(config.url ?? "").trim(), context);
  if (!rawUrl) {
    throw new Error(`HTTP Request node '${node.label}' is missing a URL.`);
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new Error(`HTTP Request node '${node.label}' has an invalid URL '${rawUrl}'.`);
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new Error(`Unsupported URL protocol '${parsedUrl.protocol}' in node '${node.label}'.`);
  }

  const method = String(config.method ?? "GET").toUpperCase();
  const headers = parseKeyValuePairs(config.headersList ?? config.headers, context);
  const authSummary = applyHttpAuth(parsedUrl, headers, config.auth, context);
  const timeoutMs =
    typeof config.timeoutMs === "number" && config.timeoutMs > 0 ? config.timeoutMs : 10_000;
  const body = resolveRequestBody(method, config, headers, context);

  const connectorUrl = resolveConnectorUrl(options);
  if (connectorUrl) {
    try {
      const connectorRes = await fetchImpl(connectorUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-engine-secret":
            options.internalSecret ??
            process.env.ENGINE_INTERNAL_SECRET ??
            "flowforge_dev_internal_secret",
        },
        body: JSON.stringify({
          method,
          url: parsedUrl.toString(),
          headers,
          ...(body !== undefined ? { body } : {}),
          bodyType: String(config.bodyType ?? "json"),
          timeoutMs,
          ...(config.auth ? { auth: authSummary } : {}),
          ...(typeof config.credentialId === "string" ? { credentialId: config.credentialId } : {}),
        }),
        signal: AbortSignal.timeout(timeoutMs + 2_000),
      });

      // Fallback seamlessly to local execution while Backend HTTP connector route (A1) is not deployed yet
      if (connectorRes.status !== 404 && connectorRes.status !== 501) {
        const connectorText = await connectorRes.text();
        let parsedConnector: Record<string, unknown> = {};
        if (connectorText) {
          try {
            parsedConnector = JSON.parse(connectorText) as Record<string, unknown>;
          } catch {
            parsedConnector = { data: connectorText };
          }
        }
        if (!connectorRes.ok) {
          throw new Error(
            String(
              parsedConnector.message ??
                parsedConnector.error ??
                `HTTP connector returned HTTP ${connectorRes.status}`
            )
          );
        }
        return {
          method,
          url: parsedUrl.toString(),
          status: typeof parsedConnector.status === "number" ? parsedConnector.status : connectorRes.status,
          ok: typeof parsedConnector.ok === "boolean" ? parsedConnector.ok : connectorRes.ok,
          viaConnector: true,
          data: "data" in parsedConnector ? parsedConnector.data : parsedConnector,
        };
      }
    } catch (err) {
      if (
        !(err instanceof Error && (err.message.includes("404") || err.message.includes("501")))
      ) {
        throw err;
      }
    }
  }

  const response = await fetchImpl(parsedUrl.toString(), {
    method,
    headers,
    ...(body !== undefined ? { body } : {}),
    signal: AbortSignal.timeout(timeoutMs),
  });

  const text = await response.text();
  let data: unknown = text;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${method} ${parsedUrl.toString()}`);
  }

  return {
    method,
    url: parsedUrl.toString(),
    status: response.status,
    ok: response.ok,
    data,
  };
}

/**
 * Executes B4 & A1 action nodes (`api`, `email`, `slack`, `database`, or `delay`).
 */
export async function executeActionNode(
  node: WorkflowNode,
  context: Record<string, unknown>,
  options: ActionExecutorOptions = {}
): Promise<Record<string, unknown>> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const maxDelayMs = options.maxDelayMs ?? 5_000;
  const kind = resolveActionKind(node);
  const config = node.config ?? {};

  if (kind === "api") {
    return executeHttpApiNode(node, context, fetchImpl, options);
  }

  if (kind === "email") {
    const to = interpolateTemplate(String(config.to ?? "").trim(), context);
    const subject = interpolateTemplate(String(config.subject ?? "").trim(), context);
    const body = interpolateTemplate(String(config.body ?? "").trim(), context);

    if (!to || !to.includes("@")) {
      throw new Error(`Send Email node '${node.label}' requires a valid recipient email ('to').`);
    }
    if (!subject) {
      throw new Error(`Send Email node '${node.label}' requires an email subject.`);
    }

    const emailWebhookUrl = options.emailWebhookUrl ?? process.env.EMAIL_WEBHOOK_URL;
    if (emailWebhookUrl) {
      const response = await fetchImpl(emailWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to, subject, body }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        throw new Error(`Email delivery API returned HTTP ${response.status}`);
      }
      return {
        delivered: true,
        mode: "webhook-api",
        to,
        subject,
        status: response.status,
        sentAt: new Date().toISOString(),
      };
    }

    return {
      delivered: true,
      mode: "local-sandbox",
      messageId: `msg_${Date.now()}`,
      to,
      subject,
      preview: body.slice(0, 120),
      sentAt: new Date().toISOString(),
    };
  }

  if (kind === "slack") {
    const channel = interpolateTemplate(String(config.channel ?? "").trim(), context);
    const message = interpolateTemplate(
      String(config.message ?? `Workflow step '${node.label}' completed`).trim(),
      context
    );
    const webhookUrl = String(config.webhookUrl ?? "").trim();

    if (!channel && !webhookUrl) {
      throw new Error(`Slack node '${node.label}' requires a channel or webhookUrl.`);
    }

    if (webhookUrl.startsWith("http://") || webhookUrl.startsWith("https://")) {
      const response = await fetchImpl(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, text: message }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        throw new Error(`Slack webhook returned HTTP ${response.status}`);
      }
      return {
        delivered: true,
        mode: "slack-webhook",
        channel,
        message,
        sentAt: new Date().toISOString(),
      };
    }

    return {
      delivered: true,
      mode: "local-sandbox",
      channel: channel || "#general",
      message,
      sentAt: new Date().toISOString(),
    };
  }

  if (kind === "database") {
    const destination = interpolateTemplate(String(config.destination ?? "").trim(), context);
    if (!destination) {
      throw new Error(`Database node '${node.label}' requires a destination table or sheet.`);
    }
    return {
      written: true,
      destination,
      operation: String(config.operation ?? "insert"),
      record: context.input ?? context.payload ?? {},
      writtenAt: new Date().toISOString(),
    };
  }

  if (kind === "delay") {
    const delayMs = parseDurationMs(config, maxDelayMs);
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    return {
      delayedMs: delayMs,
      completedAt: new Date().toISOString(),
    };
  }

  return executeAgentNode(node, context, {
    ...options.agentOptions,
    fetchImpl,
    internalSecret: options.internalSecret ?? options.agentOptions?.internalSecret,
    toolRunner:
      options.agentOptions?.toolRunner ??
      ((toolNode, toolContext) => executeActionNode(toolNode, toolContext, options)),
  });
}
