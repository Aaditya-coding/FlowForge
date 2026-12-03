import jsonata from "jsonata";
import type { WorkflowNode } from "../types/workflow";

export type ConditionOperator =
  | "equals"
  | "not_equals"
  | "greater_than"
  | "greater_or_equal"
  | "less_than"
  | "less_or_equal"
  | "contains"
  | "not_contains"
  | "exists";

export interface ConditionEvaluationResult {
  matched: boolean;
  branch: "true" | "false";
  evaluatedValue: unknown;
  expression?: string;
  field?: string;
  operator?: ConditionOperator;
}

function resolveFieldPath(context: Record<string, unknown>, field: string): unknown {
  const normalized = field.trim();
  if (!normalized) return undefined;

  const lookupIn = (root: unknown): unknown =>
    normalized.split(".").reduce<unknown>((current, segment) => {
      if (current && typeof current === "object" && segment in (current as Record<string, unknown>)) {
        return (current as Record<string, unknown>)[segment];
      }
      return undefined;
    }, root);

  const direct = lookupIn(context);
  if (direct !== undefined) return direct;

  for (const fallbackKey of ["payload", "input", "trigger", "steps"]) {
    const nested = lookupIn(context[fallbackKey]);
    if (nested !== undefined) return nested;
  }

  return undefined;
}

function coerceExpectedValue(rawExpected: unknown, actual: unknown): unknown {
  if (typeof actual === "number" && typeof rawExpected === "string" && rawExpected.trim() !== "") {
    const asNumber = Number(rawExpected);
    if (!Number.isNaN(asNumber)) return asNumber;
  }
  if (typeof actual === "boolean" && typeof rawExpected === "string") {
    const lower = rawExpected.trim().toLowerCase();
    if (lower === "true") return true;
    if (lower === "false") return false;
  }
  return rawExpected;
}

function evaluateStructuredRule(
  fieldValue: unknown,
  operator: ConditionOperator,
  rawExpected: unknown
): boolean {
  if (operator === "exists") {
    return fieldValue !== undefined && fieldValue !== null && fieldValue !== "";
  }

  const expected = coerceExpectedValue(rawExpected, fieldValue);

  switch (operator) {
    case "equals":
      return fieldValue === expected || String(fieldValue ?? "") === String(expected ?? "");
    case "not_equals":
      return !(fieldValue === expected || String(fieldValue ?? "") === String(expected ?? ""));
    case "greater_than":
      return Number(fieldValue) > Number(expected);
    case "greater_or_equal":
      return Number(fieldValue) >= Number(expected);
    case "less_than":
      return Number(fieldValue) < Number(expected);
    case "less_or_equal":
      return Number(fieldValue) <= Number(expected);
    case "contains": {
      if (Array.isArray(fieldValue)) {
        return fieldValue.includes(expected) || fieldValue.map(String).includes(String(expected));
      }
      return String(fieldValue ?? "").toLowerCase().includes(String(expected ?? "").toLowerCase());
    }
    case "not_contains": {
      if (Array.isArray(fieldValue)) {
        return !fieldValue.includes(expected) && !fieldValue.map(String).includes(String(expected));
      }
      return !String(fieldValue ?? "").toLowerCase().includes(String(expected ?? "").toLowerCase());
    }
    default:
      throw new Error(`Unsupported condition operator '${String(operator)}'.`);
  }
}

/**
 * Evaluates a B5 Condition node safely using JSONata expressions or structured rule fields.
 */
export async function evaluateConditionNode(
  node: WorkflowNode,
  context: Record<string, unknown>
): Promise<ConditionEvaluationResult> {
  const config = node.config ?? {};

  // Merge node acts as a logical pass-through join node
  if (typeof config.strategy === "string") {
    return {
      matched: true,
      branch: "true",
      evaluatedValue: context.input ?? null,
    };
  }

  const expression = typeof config.expression === "string" ? config.expression.trim() : "";
  const field = typeof config.field === "string" ? config.field.trim() : "";
  const operator =
    typeof config.operator === "string" ? (config.operator as ConditionOperator) : undefined;

  if (field && operator) {
    const fieldValue = resolveFieldPath(context, field);
    const matched = evaluateStructuredRule(fieldValue, operator, config.value);
    return {
      matched,
      branch: matched ? "true" : "false",
      evaluatedValue: fieldValue,
      field,
      operator,
      ...(expression ? { expression } : {}),
    };
  }

  if (expression) {
    const compiled = jsonata(expression);
    const evaluatedValue: unknown = await compiled.evaluate(context);
    const matched = Boolean(evaluatedValue);
    return {
      matched,
      branch: matched ? "true" : "false",
      evaluatedValue,
      expression,
    };
  }

  if (field) {
    const fieldValue = resolveFieldPath(context, field);
    const matched = Boolean(fieldValue);
    return {
      matched,
      branch: matched ? "true" : "false",
      evaluatedValue: fieldValue,
      field,
    };
  }

  throw new Error(`Condition node '${node.label}' has no valid rule or expression configured.`);
}
