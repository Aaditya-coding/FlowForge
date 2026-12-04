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

export interface ConditionRuleNode {
  id?: string;
  field?: string;
  operator?: ConditionOperator;
  value?: unknown;
  expression?: string;
}

export interface ConditionRuleGroup {
  combinator: "and" | "or";
  rules: Array<ConditionRuleNode | ConditionRuleGroup>;
}

export interface SwitchCaseDefinition {
  id: string;
  label: string;
  handle?: string;
  combinator?: "and" | "or";
  ruleGroup?: ConditionRuleGroup;
  rules?: Array<ConditionRuleNode | ConditionRuleGroup>;
  field?: string;
  operator?: ConditionOperator;
  value?: unknown;
  expression?: string;
}

export interface ConditionEvaluationResult {
  matched: boolean;
  branch: string;
  matchedHandles: string[];
  mode?: "simple" | "group" | "switch" | "merge";
  evaluatedValue: unknown;
  expression?: string;
  field?: string;
  operator?: ConditionOperator;
}

function isRuleGroup(candidate: unknown): candidate is ConditionRuleGroup {
  return (
    Boolean(candidate) &&
    typeof candidate === "object" &&
    "combinator" in (candidate as Record<string, unknown>) &&
    Array.isArray((candidate as ConditionRuleGroup).rules)
  );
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

async function evaluateSingleRule(
  rule: ConditionRuleNode,
  context: Record<string, unknown>
): Promise<boolean> {
  const field = typeof rule.field === "string" ? rule.field.trim() : "";
  const operator = typeof rule.operator === "string" ? rule.operator : undefined;
  const expression = typeof rule.expression === "string" ? rule.expression.trim() : "";

  if (field && operator) {
    return evaluateStructuredRule(resolveFieldPath(context, field), operator, rule.value);
  }
  if (expression) {
    const compiled = jsonata(expression);
    return Boolean(await compiled.evaluate(context));
  }
  if (field) {
    return Boolean(resolveFieldPath(context, field));
  }
  return false;
}

/**
 * Evaluates arbitrarily nested AND/OR rule groups (A2 Conditional Branching).
 */
export async function evaluateConditionRuleGroup(
  group: ConditionRuleGroup,
  context: Record<string, unknown>
): Promise<boolean> {
  if (!Array.isArray(group.rules) || group.rules.length === 0) return false;
  const isOr = group.combinator === "or";

  for (const item of group.rules) {
    const passed = isRuleGroup(item)
      ? await evaluateConditionRuleGroup(item, context)
      : await evaluateSingleRule(item, context);

    if (isOr && passed) return true;
    if (!isOr && !passed) return false;
  }

  return !isOr;
}

async function evaluateSwitchCase(
  entry: SwitchCaseDefinition,
  context: Record<string, unknown>
): Promise<boolean> {
  if (entry.ruleGroup) {
    return evaluateConditionRuleGroup(entry.ruleGroup, context);
  }
  if (Array.isArray(entry.rules) && entry.rules.length > 0) {
    return evaluateConditionRuleGroup(
      { combinator: entry.combinator === "or" ? "or" : "and", rules: entry.rules },
      context
    );
  }
  return evaluateSingleRule(
    {
      field: entry.field,
      operator: entry.operator,
      value: entry.value,
      expression: entry.expression,
    },
    context
  );
}

/**
 * Evaluates B5 boolean conditions as well as A2 nested AND/OR rules and Switch/Case branches.
 */
export async function evaluateConditionNode(
  node: WorkflowNode,
  context: Record<string, unknown>
): Promise<ConditionEvaluationResult> {
  const config = node.config ?? {};

  // Merge node acts as a fan-in join node
  if (typeof config.strategy === "string") {
    return {
      matched: true,
      branch: "true",
      matchedHandles: ["true"],
      mode: "merge",
      evaluatedValue: context.input ?? null,
    };
  }

  // Switch / Case (or parallel multi-condition) evaluation
  if (config.mode === "switch" || Array.isArray(config.cases)) {
    const cases = Array.isArray(config.cases) ? (config.cases as SwitchCaseDefinition[]) : [];
    const allowMultiple = config.allowMultipleTrue === true || config.matchMode === "all";
    const matchedHandles: string[] = [];

    for (const candidate of cases) {
      const ok = await evaluateSwitchCase(candidate, context);
      if (ok) {
        const handle = String(candidate.handle || candidate.id || candidate.label).trim();
        if (handle) matchedHandles.push(handle);
        if (!allowMultiple) break;
      }
    }

    const matched = matchedHandles.length > 0;
    const defaultHandle = String(config.defaultHandle || "default").trim() || "default";
    const resolvedHandles = matched ? matchedHandles : [defaultHandle];

    return {
      matched,
      branch: resolvedHandles[0],
      matchedHandles: resolvedHandles,
      mode: "switch",
      evaluatedValue: matchedHandles,
    };
  }

  // Nested AND/OR rule group evaluation
  if (isRuleGroup(config.ruleGroup)) {
    const matched = await evaluateConditionRuleGroup(config.ruleGroup, context);
    const branch = matched ? "true" : "false";
    return {
      matched,
      branch,
      matchedHandles: [branch],
      mode: "group",
      evaluatedValue: matched,
      ...(typeof config.expression === "string" && config.expression.trim()
        ? { expression: config.expression.trim() }
        : {}),
    };
  }

  const expression = typeof config.expression === "string" ? config.expression.trim() : "";
  const field = typeof config.field === "string" ? config.field.trim() : "";
  const operator =
    typeof config.operator === "string" ? (config.operator as ConditionOperator) : undefined;

  if (field && operator) {
    const fieldValue = resolveFieldPath(context, field);
    const matched = evaluateStructuredRule(fieldValue, operator, config.value);
    const branch = matched ? "true" : "false";
    return {
      matched,
      branch,
      matchedHandles: [branch],
      mode: "simple",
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
    const branch = matched ? "true" : "false";
    return {
      matched,
      branch,
      matchedHandles: [branch],
      mode: "simple",
      evaluatedValue,
      expression,
    };
  }

  if (field) {
    const fieldValue = resolveFieldPath(context, field);
    const matched = Boolean(fieldValue);
    const branch = matched ? "true" : "false";
    return {
      matched,
      branch,
      matchedHandles: [branch],
      mode: "simple",
      evaluatedValue: fieldValue,
      field,
    };
  }

  throw new Error(`Condition node '${node.label}' has no valid rule or expression configured.`);
}
