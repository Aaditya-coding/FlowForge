import type { WorkflowNode } from "../types/workflow";

export interface ActionExecutorOptions {
  fetchImpl?: typeof fetch;
  emailWebhookUrl?: string;
  maxDelayMs?: number;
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

function parseJsonConfigObject(
  value: unknown,
  context: Record<string, unknown>
): Record<string, string> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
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
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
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

async function executeHttpApiNode(
  node: WorkflowNode,
  context: Record<string, unknown>,
  fetchImpl: typeof fetch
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
  const headers = parseJsonConfigObject(config.headers, context);
  const timeoutMs =
    typeof config.timeoutMs === "number" && config.timeoutMs > 0 ? config.timeoutMs : 10_000;

  let body: string | undefined;
  if (!["GET", "HEAD"].includes(method) && config.body !== undefined) {
    if (typeof config.body === "string") {
      const interpolated = interpolateTemplate(config.body, context);
      if (interpolated.trim()) {
        body = interpolated;
        if (!headers["Content-Type"] && !headers["content-type"]) {
          headers["Content-Type"] = "application/json";
        }
      }
    } else if (typeof config.body === "object") {
      body = JSON.stringify(config.body);
      if (!headers["Content-Type"] && !headers["content-type"]) {
        headers["Content-Type"] = "application/json";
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
 * Executes a B4 action node (`api`, `email`, `slack`, `database`, or `delay`).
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
    return executeHttpApiNode(node, context, fetchImpl);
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
    const destination = String(config.destination ?? "").trim();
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

  return {
    completed: true,
    note: "AI node pass-through in Basic phase",
    input: context.input ?? null,
  };
}
