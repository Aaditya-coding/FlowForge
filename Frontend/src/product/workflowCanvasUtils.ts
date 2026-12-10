import type {
  ConditionRuleGroup,
  ConditionRuleNode,
  Edge as ApiEdge,
  Node as ApiNode,
  NodeType,
  Position,
  SwitchCaseRoute,
} from "../api/types";

export const CANVAS_GRID_SIZE = 20;

export interface ConnectionLike {
  source: string | null;
  target: string | null;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

export interface EdgeEndpointLike {
  id?: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

function normalizeCoord(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

/**
 * Snaps a canvas position to the active grid spacing when snap-to-grid is enabled.
 */
export function snapPositionToGrid(
  position: Position,
  snapToGrid = true,
  gridSize = CANVAS_GRID_SIZE,
): Position {
  const step = gridSize > 0 ? gridSize : 1;
  if (!snapToGrid) {
    return {
      x: normalizeCoord(Math.round(position.x)),
      y: normalizeCoord(Math.round(position.y)),
    };
  }

  return {
    x: normalizeCoord(Math.round(position.x / step) * step),
    y: normalizeCoord(Math.round(position.y / step) * step),
  };
}

/**
 * Computes a non-overlapping canvas position when clicking to add a node from the palette.
 */
export function getNextNodePosition(
  existingNodes: readonly { position: Position }[],
  snapToGrid = true,
): Position {
  if (existingNodes.length === 0) {
    return snapPositionToGrid({ x: 140, y: 180 }, snapToGrid);
  }

  const col = existingNodes.length % 4;
  const row = Math.floor(existingNodes.length / 4);
  let candidate: Position = {
    x: 140 + col * 260,
    y: 180 + row * 180,
  };

  for (let attempt = 0; attempt < 12; attempt += 1) {
    const overlaps = existingNodes.some(
      (node) =>
        Math.abs(node.position.x - candidate.x) < 220 &&
        Math.abs(node.position.y - candidate.y) < 110,
    );
    if (!overlaps) break;
    candidate = { x: candidate.x + 260, y: candidate.y + (attempt % 2 === 1 ? 140 : 0) };
  }

  return snapPositionToGrid(candidate, snapToGrid);
}

export type BranchHandleSpec = {
  id: string;
  label: string;
};

/**
 * Extracts labeled output handles for Switch/Case and Boolean Condition nodes (A2).
 */
export function getSwitchBranchHandles(
  config?: Record<string, unknown>,
): BranchHandleSpec[] {
  if (config && (config.mode === "switch" || Array.isArray(config.cases))) {
    const rawCases = Array.isArray(config.cases) ? (config.cases as SwitchCaseRoute[]) : [];
    const branchSpecs: BranchHandleSpec[] = rawCases.map((item, index) => ({
      id: item.handle || item.id || `case_${index + 1}`,
      label: item.label || `Case ${index + 1}`,
    }));
    const defaultHandle = String(config.defaultHandle ?? "default").trim() || "default";
    branchSpecs.push({ id: defaultHandle, label: "Default" });
    return branchSpecs;
  }

  return [
    { id: "true", label: "True" },
    { id: "false", label: "False" },
  ];
}

/**
 * Type guard narrowing nested AND/OR rule groups vs leaf rules.
 */
export function isConditionRuleGroup(
  item: ConditionRuleNode | ConditionRuleGroup,
): item is ConditionRuleGroup {
  return "combinator" in item && Array.isArray(item.rules);
}

/**
 * Summarizes a nested AND/OR rule group into concise human-readable text.
 */
export function buildConditionGroupSummary(group?: ConditionRuleGroup): string {
  if (!group || !Array.isArray(group.rules) || group.rules.length === 0) {
    return "Configure condition rules";
  }
  const joiner = group.combinator === "or" ? " OR " : " AND ";
  const parts = group.rules.map((entry) => {
    if (isConditionRuleGroup(entry)) {
      return `(${buildConditionGroupSummary(entry)})`;
    }
    const field = entry.field || "field";
    const op = entry.operator || "equals";
    const val = entry.operator === "exists" ? "" : ` ${String(entry.value ?? "")}`;
    return `${field} ${op}${val}`.trim();
  });
  return parts.join(joiner);
}

/**
 * Formats a handle ID (e.g. "true", "false", or Switch case handles) into an edge label.
 */
export function formatEdgeConditionLabel(
  sourceHandle?: string | null,
  sourceConfig?: Record<string, unknown>,
): string | undefined {
  if (!sourceHandle) return undefined;
  if (sourceConfig && (sourceConfig.mode === "switch" || Array.isArray(sourceConfig.cases))) {
    const match = getSwitchBranchHandles(sourceConfig).find((h) => h.id === sourceHandle);
    if (match) return match.label;
  }
  return sourceHandle.charAt(0).toUpperCase() + sourceHandle.slice(1);
}

/**
 * Resolves the sourceHandle when hydrating saved API edges onto the React Flow canvas.
 * Falls back to inferring "true"/"false" for legacy Condition node edges that only saved condition text.
 */
export function resolveApiEdgeSourceHandle(
  edge: ApiEdge,
  sourceNode?: Pick<ApiNode, "type" | "label" | "config">,
): string | undefined {
  if (edge.sourceHandle) return edge.sourceHandle;
  if (!edge.condition || sourceNode?.type !== "condition") return undefined;

  const descriptor = `${sourceNode.label} ${JSON.stringify(sourceNode.config ?? {})}`.toLowerCase();
  if (descriptor.includes("filter") || descriptor.includes("merge")) return undefined;

  const normalized = edge.condition.trim().toLowerCase();
  if (normalized === "true" || normalized === "yes") return "true";
  if (normalized === "false" || normalized === "no") return "false";
  return undefined;
}

/**
 * Validates candidate edge connections and reconnections before mutating canvas state.
 * Rejects incomplete endpoints, self-loops, and duplicate identical handle-to-handle edges.
 */
export function isValidGraphConnection(
  connection: ConnectionLike,
  existingEdges: readonly EdgeEndpointLike[],
  ignoreEdgeId?: string,
): boolean {
  if (!connection.source || !connection.target) return false;
  if (connection.source === connection.target) return false;

  const nextSourceHandle = connection.sourceHandle ?? null;
  const nextTargetHandle = connection.targetHandle ?? null;

  return !existingEdges.some((edge) => {
    if (ignoreEdgeId && edge.id === ignoreEdgeId) return false;
    return (
      edge.source === connection.source &&
      edge.target === connection.target &&
      (edge.sourceHandle ?? null) === nextSourceHandle &&
      (edge.targetHandle ?? null) === nextTargetHandle
    );
  });
}

/**
 * Checks whether a reconnected edge actually changed source, target, or handle attachments.
 */
export function didEdgeConnectionChange(
  oldEdge: EdgeEndpointLike,
  newConnection: ConnectionLike,
): boolean {
  return (
    oldEdge.source !== newConnection.source ||
    oldEdge.target !== newConnection.target ||
    (oldEdge.sourceHandle ?? null) !== (newConnection.sourceHandle ?? null) ||
    (oldEdge.targetHandle ?? null) !== (newConnection.targetHandle ?? null)
  );
}

export type ConditionOperatorOption = {
  value:
    | "equals"
    | "not_equals"
    | "greater_than"
    | "greater_or_equal"
    | "less_than"
    | "less_or_equal"
    | "contains"
    | "not_contains"
    | "exists";
  label: string;
};

export const CONDITION_OPERATORS: ConditionOperatorOption[] = [
  { value: "equals", label: "Equals (=)" },
  { value: "not_equals", label: "Not equals (!=)" },
  { value: "greater_than", label: "Greater than (>)" },
  { value: "greater_or_equal", label: "Greater or equal (>=)" },
  { value: "less_than", label: "Less than (<)" },
  { value: "less_or_equal", label: "Less or equal (<=)" },
  { value: "contains", label: "Contains" },
  { value: "not_contains", label: "Does not contain" },
  { value: "exists", label: "Exists (non-empty)" },
];

function formatJsonataLiteral(raw: string, preferNumber = false): string {
  const trimmed = raw.trim();
  if (preferNumber && trimmed !== "" && !Number.isNaN(Number(trimmed))) {
    return trimmed;
  }
  if (/^-?\d+(\.\d+)?$/.test(trimmed) && preferNumber) {
    return trimmed;
  }
  const escaped = trimmed.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `'${escaped}'`;
}

/**
 * Generates a valid JSONata expression string from structured B5 Condition builder fields.
 */
export function buildJsonataExpression(
  field: string,
  operator: ConditionOperatorOption["value"],
  value: string,
): string {
  const path = field.trim() || "payload.status";
  switch (operator) {
    case "exists":
      return `$exists(${path})`;
    case "equals":
      return `${path} = ${formatJsonataLiteral(value, /^-?\d+(\.\d+)?$/.test(value.trim()))}`;
    case "not_equals":
      return `${path} != ${formatJsonataLiteral(value, /^-?\d+(\.\d+)?$/.test(value.trim()))}`;
    case "greater_than":
      return `${path} > ${formatJsonataLiteral(value, true)}`;
    case "greater_or_equal":
      return `${path} >= ${formatJsonataLiteral(value, true)}`;
    case "less_than":
      return `${path} < ${formatJsonataLiteral(value, true)}`;
    case "less_or_equal":
      return `${path} <= ${formatJsonataLiteral(value, true)}`;
    case "contains":
      return `$contains($string(${path}), ${formatJsonataLiteral(value, false)})`;
    case "not_contains":
      return `$not($contains($string(${path}), ${formatJsonataLiteral(value, false)}))`;
  }
}

export type VariableOption = {
  path: string;
  label: string;
};

/**
 * Walks upstream edges from a node to suggest output variables for the B5 Condition UI.
 */
export function getUpstreamVariableOptions(
  nodeId: string,
  nodes: ReadonlyArray<{ id: string; type: NodeType; label: string }>,
  edges: ReadonlyArray<{ source: string; target: string }>,
): VariableOption[] {
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const ancestors: { id: string; type: NodeType; label: string }[] = [];
  const visited = new Set<string>([nodeId]);
  const queue = edges.filter((e) => e.target === nodeId).map((e) => e.source);

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const found = nodeMap.get(id);
    if (found) ancestors.push(found);
    for (const edge of edges) {
      if (edge.target === id && !visited.has(edge.source)) {
        queue.push(edge.source);
      }
    }
  }

  const options: VariableOption[] = [
    { path: "trigger.data.event", label: "Webhook · event (trigger.data)" },
    { path: "trigger.data.userId", label: "Webhook · userId (trigger.data)" },
    { path: "payload.status", label: "Trigger payload · status" },
    { path: "payload.amount", label: "Trigger payload · amount" },
    { path: "payload.priority", label: "Trigger payload · priority" },
    { path: "trigger.triggeredBy", label: "Trigger · type" },
  ];

  for (const ancestor of ancestors) {
    if (ancestor.type === "api") {
      options.push({
        path: `steps.${ancestor.id}.status`,
        label: `${ancestor.label} · HTTP status`,
      });
      options.push({
        path: `steps.${ancestor.id}.data`,
        label: `${ancestor.label} · response data`,
      });
    } else if (ancestor.type === "trigger") {
      options.push({
        path: `steps.${ancestor.id}.triggeredBy`,
        label: `${ancestor.label} · triggeredBy`,
      });
    } else {
      options.push({
        path: `steps.${ancestor.id}`,
        label: `${ancestor.label} · output`,
      });
    }
  }

  return options;
}

/**
 * Normalizes arbitrary workflow canvas node coordinates into a 1000x210 mini-canvas viewport.
 */
export function computeMiniCanvasPositions(
  nodes: ReadonlyArray<{ id: string; position: { x: number; y: number } }>,
): Map<string, { x: number; y: number }> {
  if (nodes.length === 0) return new Map();

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const node of nodes) {
    if (node.position.x < minX) minX = node.position.x;
    if (node.position.x > maxX) maxX = node.position.x;
    if (node.position.y < minY) minY = node.position.y;
    if (node.position.y > maxY) maxY = node.position.y;
  }

  const spanX = maxX - minX;
  const spanY = maxY - minY;

  return new Map(
    nodes.map((node) => {
      const x = spanX > 0 ? 110 + ((node.position.x - minX) / spanX) * 780 : 500;
      const y = spanY > 0 ? 44 + ((node.position.y - minY) / spanY) * 122 : 105;
      return [node.id, { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }];
    }),
  );
}
