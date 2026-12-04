import type { WorkflowNode } from "../types/workflow";

export type TriggerKind = "manual" | "webhook" | "schedule";

export interface TriggerExecutionContext {
  triggerType?: string;
  triggerPayload?: Record<string, unknown>;
  now?: Date;
}

export interface TriggerExecutionOutput extends Record<string, unknown> {
  triggeredBy: TriggerKind;
  triggerType: "manual" | "webhook" | "scheduled";
  triggeredAt: string;
  nodeId: string;
  data: Record<string, unknown>;
  payload: Record<string, unknown>;
}

/**
 * Resolves the specific trigger variant (manual, webhook, or schedule) from a trigger node.
 */
export function resolveTriggerKind(
  node: Pick<WorkflowNode, "label" | "config">,
  explicitTriggerType?: string
): TriggerKind {
  const hint = `${explicitTriggerType ?? ""} ${node.label}`.toLowerCase();
  const config = node.config ?? {};

  if (hint.includes("webhook") || typeof config.path === "string") {
    return "webhook";
  }
  if (
    hint.includes("schedule") ||
    hint.includes("cron") ||
    typeof config.cron === "string" ||
    typeof config.interval === "string"
  ) {
    return "schedule";
  }
  return "manual";
}

function matchesCronField(field: string, value: number): boolean {
  if (field === "*") return true;

  for (const part of field.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith("*/")) {
      const step = Number(trimmed.slice(2));
      if (Number.isInteger(step) && step > 0 && value % step === 0) return true;
      continue;
    }

    if (trimmed.includes("-")) {
      const [startStr, endStr] = trimmed.split("-");
      const start = Number(startStr);
      const end = Number(endStr);
      if (Number.isInteger(start) && Number.isInteger(end) && value >= start && value <= end) {
        return true;
      }
      continue;
    }

    const exact = Number(trimmed);
    if (Number.isInteger(exact) && value === exact) return true;
  }

  return false;
}

/**
 * Checks whether a standard 5-field cron expression is syntactically valid.
 */
export function isValidCronExpression(cron: string): boolean {
  const fields = cron.trim().split(/\s+/);
  if (fields.length !== 5) return false;
  return fields.every((part) => /^(\*|\*\/\d+|\d+(-\d+)?(,\d+(-\d+)?)*)$/.test(part));
}

/**
 * Evaluates whether a standard 5-field cron expression matches a target Date (UTC).
 */
export function matchesCronExpression(cron: string, date: Date = new Date()): boolean {
  if (!isValidCronExpression(cron)) return false;
  const [minute, hour, dayOfMonth, month, dayOfWeek] = cron.trim().split(/\s+/);
  return (
    matchesCronField(minute, date.getUTCMinutes()) &&
    matchesCronField(hour, date.getUTCHours()) &&
    matchesCronField(dayOfMonth, date.getUTCDate()) &&
    matchesCronField(month, date.getUTCMonth() + 1) &&
    matchesCronField(dayOfWeek, date.getUTCDay())
  );
}

const WEEKDAY_NAMES: Record<string, string> = {
  "0": "Sunday",
  "1": "Monday",
  "2": "Tuesday",
  "3": "Wednesday",
  "4": "Thursday",
  "5": "Friday",
  "6": "Saturday",
};

/**
 * Returns a human-readable summary for common 5-field cron expressions.
 */
export function describeCronExpression(cron: string): string {
  const trimmed = cron.trim();
  if (!isValidCronExpression(trimmed)) return "Invalid cron expression";
  const [min, hour, dom, month, dow] = trimmed.split(/\s+/);

  if (min === "*" && hour === "*" && dom === "*" && month === "*" && dow === "*") {
    return "Every minute";
  }
  if (min.startsWith("*/") && hour === "*" && dom === "*" && month === "*" && dow === "*") {
    return `Every ${min.slice(2)} minutes`;
  }
  if (/^\d+$/.test(min) && hour === "*" && dom === "*" && month === "*" && dow === "*") {
    return `Every hour at minute ${min.padStart(2, "0")}`;
  }
  if (/^\d+$/.test(min) && /^\d+$/.test(hour) && dom === "*" && month === "*") {
    const timeLabel = `${hour.padStart(2, "0")}:${min.padStart(2, "0")}`;
    if (dow === "*") return `Every day at ${timeLabel}`;
    if (dow === "1-5") return `Every weekday at ${timeLabel}`;
    if (WEEKDAY_NAMES[dow]) return `Every ${WEEKDAY_NAMES[dow]} at ${timeLabel}`;
  }
  return `Cron: ${trimmed}`;
}

/**
 * Computes upcoming UTC run timestamps matching a valid 5-field cron expression.
 */
export function getNextCronRuns(
  cron: string,
  count = 5,
  fromDate: Date = new Date()
): string[] {
  if (!isValidCronExpression(cron) || count <= 0) return [];
  const runs: string[] = [];
  const cursor = new Date(fromDate.getTime());
  cursor.setUTCSeconds(0, 0);
  cursor.setUTCMinutes(cursor.getUTCMinutes() + 1);

  const maxMinutesToScan = 60 * 24 * 60;
  for (let i = 0; i < maxMinutesToScan && runs.length < count; i += 1) {
    if (matchesCronExpression(cron, cursor)) {
      runs.push(cursor.toISOString());
    }
    cursor.setUTCMinutes(cursor.getUTCMinutes() + 1);
  }
  return runs;
}

/**
 * Executes a trigger node (`manual`, `webhook`, or `schedule`) and emits normalized trigger output
 * including `trigger.data` (A4) and `triggerType: "scheduled"` (A3).
 */
export async function executeTriggerNode(
  node: WorkflowNode,
  context: TriggerExecutionContext = {}
): Promise<TriggerExecutionOutput> {
  const now = context.now ?? new Date();
  const kind = resolveTriggerKind(node, context.triggerType);
  const config = node.config ?? {};
  const payload =
    context.triggerPayload && typeof context.triggerPayload === "object"
      ? context.triggerPayload
      : typeof config.payload === "object" && config.payload !== null
        ? (config.payload as Record<string, unknown>)
        : {};

  if (kind === "webhook") {
    return {
      triggeredBy: "webhook",
      triggerType: "webhook",
      triggeredAt: now.toISOString(),
      nodeId: node.id,
      path: typeof config.path === "string" ? config.path : "/incoming",
      method: typeof config.method === "string" ? config.method : "POST",
      data: payload,
      payload,
      ...payload,
    };
  }

  if (kind === "schedule") {
    const cron = typeof config.cron === "string" ? config.cron : "0 9 * * 1-5";
    const timezone = typeof config.timezone === "string" ? config.timezone : "UTC";
    return {
      triggeredBy: "schedule",
      triggerType: "scheduled",
      triggeredAt: now.toISOString(),
      nodeId: node.id,
      interval: typeof config.interval === "string" ? config.interval : "Every weekday",
      cron,
      timezone,
      cronValid: isValidCronExpression(cron),
      nextRuns: getNextCronRuns(cron, 3, now),
      data: payload,
      payload,
      ...payload,
    };
  }

  return {
    triggeredBy: "manual",
    triggerType: "manual",
    triggeredAt: now.toISOString(),
    nodeId: node.id,
    data: payload,
    payload,
    ...payload,
  };
}
