import { InvalidWorkflowGraphError } from "../types/authContext";
import type {
  WorkflowEdge,
  WorkflowNode,
  WorkflowNodeType,
  WorkflowValidationIssue,
  WorkflowValidationResult,
} from "../types/workflow";

export interface WorkflowGraphInput {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

const VALID_NODE_TYPES = new Set<WorkflowNodeType>([
  "trigger",
  "action",
  "condition",
  "api",
  "agent",
]);

function collectValidNodes(
  nodes: WorkflowNode[],
  issues: WorkflowValidationIssue[]
): Map<string, WorkflowNode> {
  const nodeMap = new Map<string, WorkflowNode>();

  for (const node of nodes) {
    const id = typeof node.id === "string" ? node.id.trim() : "";
    const label = typeof node.label === "string" ? node.label.trim() : "";

    if (!id || !label || !VALID_NODE_TYPES.has(node.type)) {
      issues.push({
        code: "INVALID_NODE",
        nodeId: id || undefined,
        message: `Node '${id || "unknown"}' has invalid id, label, or type.`,
      });
      continue;
    }

    if (nodeMap.has(id)) {
      issues.push({
        code: "DUPLICATE_NODE_ID",
        nodeId: id,
        message: `Duplicate node id '${id}' found in workflow.`,
      });
      continue;
    }

    nodeMap.set(id, node);
  }

  return nodeMap;
}

function validateNodeConfigs(
  nodes: WorkflowNode[],
  issues: WorkflowValidationIssue[],
  strict = false
): void {
  for (const node of nodes) {
    const config = node.config ?? {};

    if (node.type === "api") {
      const url = typeof config.url === "string" ? config.url.trim() : "";
      if (!url) {
        issues.push({
          code: "MISSING_NODE_CONFIG",
          nodeId: node.id,
          message: `API node '${node.label}' is missing a required URL.`,
        });
      }
    }

    if (node.type === "condition" && typeof config.strategy !== "string") {
      const hasRuleGroup =
        Boolean(config.ruleGroup) &&
        typeof config.ruleGroup === "object" &&
        Array.isArray((config.ruleGroup as { rules?: unknown[] }).rules) &&
        ((config.ruleGroup as { rules?: unknown[] }).rules?.length ?? 0) > 0;
      const hasSwitchCases =
        (config.mode === "switch" || Array.isArray(config.cases)) &&
        Array.isArray(config.cases) &&
        config.cases.length > 0;
      const expr = String(config.expression ?? config.field ?? "").trim();

      if (!expr && !hasRuleGroup && !hasSwitchCases) {
        issues.push({
          code: "MISSING_NODE_CONFIG",
          nodeId: node.id,
          message: `Condition node '${node.label}' is missing an evaluation expression, rule group, or switch cases.`,
        });
      }
    }

    if (strict && node.type === "agent") {
      const hasPrompt =
        Boolean(String(config.instructions ?? config.prompt ?? config.goal ?? "").trim()) ||
        Boolean(String(config.agentId ?? "").trim());
      if (!hasPrompt) {
        issues.push({
          code: "MISSING_NODE_CONFIG",
          nodeId: node.id,
          message: `Agent node '${node.label}' requires instructions, a goal prompt, or an agentId.`,
        });
      }
    }

    if (strict && node.type === "action") {
      const label = node.label.toLowerCase();
      if (label.includes("email")) {
        if (!String(config.to ?? "").trim() || !String(config.subject ?? "").trim()) {
          issues.push({
            code: "MISSING_NODE_CONFIG",
            nodeId: node.id,
            message: `Email node '${node.label}' requires 'to' and 'subject' fields.`,
          });
        }
      } else if (label.includes("slack")) {
        if (!String(config.channel ?? "").trim() && !String(config.webhookUrl ?? "").trim()) {
          issues.push({
            code: "MISSING_NODE_CONFIG",
            nodeId: node.id,
            message: `Slack node '${node.label}' requires 'channel' or 'webhookUrl'.`,
          });
        }
      } else if (label.includes("database") || label.includes("sheet")) {
        if (!String(config.destination ?? "").trim()) {
          issues.push({
            code: "MISSING_NODE_CONFIG",
            nodeId: node.id,
            message: `Database node '${node.label}' requires a 'destination' field.`,
          });
        }
      }
    }
  }
}

interface GraphTopology {
  adjacency: Map<string, string[]>;
  inDegree: Map<string, number>;
  connectedIds: Set<string>;
}

function buildTopology(
  nodeMap: Map<string, WorkflowNode>,
  edges: WorkflowEdge[],
  issues: WorkflowValidationIssue[]
): GraphTopology {
  const adjacency = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  const connectedIds = new Set<string>();

  for (const id of nodeMap.keys()) {
    adjacency.set(id, []);
    inDegree.set(id, 0);
  }

  for (const edge of edges) {
    const source = typeof edge.source === "string" ? edge.source.trim() : "";
    const target = typeof edge.target === "string" ? edge.target.trim() : "";

    if (!nodeMap.has(source) || !nodeMap.has(target)) {
      issues.push({
        code: "INVALID_EDGE_ENDPOINT",
        edgeId: edge.id,
        message: `Edge '${edge.id}' references a missing source ('${source}') or target ('${target}') node.`,
      });
      continue;
    }

    if (source === target) {
      issues.push({
        code: "SELF_LOOP",
        nodeId: source,
        edgeId: edge.id,
        message: `Edge '${edge.id}' forms a self-loop on node '${source}'.`,
      });
      continue;
    }

    adjacency.get(source)!.push(target);
    inDegree.set(target, (inDegree.get(target) ?? 0) + 1);
    connectedIds.add(source);
    connectedIds.add(target);
  }

  return { adjacency, inDegree, connectedIds };
}

function topologicalSort(
  nodeMap: Map<string, WorkflowNode>,
  topology: GraphTopology
): { executionOrder: string[]; hasCycle: boolean } {
  const inDegree = new Map(topology.inDegree);
  const queue: string[] = [];

  for (const [id, node] of nodeMap.entries()) {
    if ((inDegree.get(id) ?? 0) === 0 && node.type === "trigger") {
      queue.push(id);
    }
  }

  for (const [id, node] of nodeMap.entries()) {
    if ((inDegree.get(id) ?? 0) === 0 && node.type !== "trigger") {
      queue.push(id);
    }
  }

  const executionOrder: string[] = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    executionOrder.push(current);

    for (const neighbor of topology.adjacency.get(current) ?? []) {
      const nextDegree = (inDegree.get(neighbor) ?? 0) - 1;
      inDegree.set(neighbor, nextDegree);
      if (nextDegree === 0) {
        queue.push(neighbor);
      }
    }
  }

  return {
    executionOrder,
    hasCycle: executionOrder.length < nodeMap.size,
  };
}

export interface ValidateWorkflowOptions {
  strict?: boolean;
}

/**
 * Validates a FlowForge workflow graph for trigger presence, valid endpoints,
 * connectivity, required node configuration, and acyclic execution order.
 */
export function validateWorkflowGraph(
  graph: WorkflowGraphInput,
  options: ValidateWorkflowOptions = {}
): WorkflowValidationResult {
  const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
  const edges = Array.isArray(graph.edges) ? graph.edges : [];
  const issues: WorkflowValidationIssue[] = [];

  const nodeMap = collectValidNodes(nodes, issues);
  const uniqueNodes = Array.from(nodeMap.values());

  if (!uniqueNodes.some((node) => node.type === "trigger")) {
    issues.push({
      code: "MISSING_TRIGGER",
      message: "Workflow must include at least one trigger node.",
    });
  }

  validateNodeConfigs(uniqueNodes, issues, Boolean(options.strict));
  const topology = buildTopology(nodeMap, edges, issues);

  if (uniqueNodes.length > 1) {
    for (const node of uniqueNodes) {
      if (!topology.connectedIds.has(node.id)) {
        issues.push({
          code: "ORPHAN_NODE",
          nodeId: node.id,
          message: `Node '${node.label}' has no connections.`,
        });
      }
    }
  }

  const { executionOrder, hasCycle } = topologicalSort(nodeMap, topology);
  if (hasCycle) {
    issues.push({
      code: "CYCLE_DETECTED",
      message: "Workflow graph contains a cycle and cannot be executed as a DAG.",
    });
  }

  return {
    valid: issues.length === 0,
    issues,
    executionOrder: issues.length === 0 ? executionOrder : [],
  };
}

/**
 * M1 public validator entry point supporting raw graph `{ nodes, edges }` or `{ workflow: ... }`.
 */
export function validateWorkflow(
  workflowOrGraph: WorkflowGraphInput | { workflow: WorkflowGraphInput },
  options: ValidateWorkflowOptions = { strict: true }
): WorkflowValidationResult {
  const graph =
    "workflow" in workflowOrGraph && workflowOrGraph.workflow
      ? workflowOrGraph.workflow
      : (workflowOrGraph as WorkflowGraphInput);
  return validateWorkflowGraph(graph, options);
}

/**
 * Validates a workflow graph and returns its topological node ID order,
 * throwing InvalidWorkflowGraphError if any validation issue is found.
 */
export function assertValidWorkflowGraph(graph: WorkflowGraphInput): string[] {
  const result = validateWorkflowGraph(graph);
  if (!result.valid) {
    throw new InvalidWorkflowGraphError(result.issues);
  }
  return result.executionOrder;
}
