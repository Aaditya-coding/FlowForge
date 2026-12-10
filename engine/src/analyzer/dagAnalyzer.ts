import type { WorkflowEdge, WorkflowNode } from "../types/workflow";
import { assertValidWorkflowGraph, type WorkflowGraphInput } from "../validators/workflowValidator";

export interface ParallelBranchOpportunity {
  nodes: string[];
  estimatedSavingsMs: number;
  reason: string;
}

export interface NodeBottleneckMetric {
  nodeId: string;
  label: string;
  type: WorkflowNode["type"];
  estimatedDurationMs: number;
  shareOfCriticalPath: number;
}

export interface DagAnalysisResult {
  executionOrder: string[];
  criticalPath: string[];
  criticalPathDurationMs: number;
  parallelGroups: string[][];
  parallelizableOpportunities: ParallelBranchOpportunity[];
  bottlenecks: NodeBottleneckMetric[];
  slackByNodeId: Record<string, number>;
}

const DEFAULT_DURATION_MS: Record<WorkflowNode["type"], number> = {
  trigger: 15,
  condition: 20,
  action: 200,
  api: 350,
  agent: 650,
};

const STEP_REF_REGEX = /\{\{\s*steps\.([a-zA-Z0-9_-]+)/g;
const INPUT_REF_REGEX = /\{\{\s*input(?:\.|}}|\s)/;

function estimateNodeDurationMs(
  node: WorkflowNode,
  durations?: Record<string, number>
): number {
  const override = durations?.[node.id];
  if (typeof override === "number" && Number.isFinite(override) && override >= 0) {
    return override;
  }
  return DEFAULT_DURATION_MS[node.type] ?? 100;
}

function extractReferencedStepIds(node: WorkflowNode): {
  stepIds: Set<string>;
  usesImmediateInput: boolean;
} {
  const serialized = JSON.stringify(node.config ?? {});
  const stepIds = new Set<string>();
  for (const match of serialized.matchAll(STEP_REF_REGEX)) {
    if (match[1]) stepIds.add(match[1]);
  }
  return {
    stepIds,
    usesImmediateInput: INPUT_REF_REGEX.test(serialized),
  };
}

/**
 * Analyzes a workflow DAG for critical path timing, parallel execution waves,
 * sequential nodes lacking data dependencies, and runtime bottlenecks (M6).
 */
export function analyzeWorkflowDag(
  graph: WorkflowGraphInput,
  historicalNodeDurationsMs?: Record<string, number>
): DagAnalysisResult {
  const executionOrder = assertValidWorkflowGraph(graph);
  const nodes = graph.nodes ?? [];
  const edges = graph.edges ?? [];

  const nodeMap = new Map<string, WorkflowNode>(nodes.map((node) => [node.id, node]));
  const incoming = new Map<string, string[]>();
  const outgoing = new Map<string, string[]>();

  for (const node of nodes) {
    incoming.set(node.id, []);
    outgoing.set(node.id, []);
  }
  for (const edge of edges) {
    incoming.get(edge.target)?.push(edge.source);
    outgoing.get(edge.source)?.push(edge.target);
  }

  const durationByNode = new Map<string, number>();
  for (const id of executionOrder) {
    durationByNode.set(id, estimateNodeDurationMs(nodeMap.get(id)!, historicalNodeDurationsMs));
  }

  // Topological level waves (nodes in same wave >= 2 have no ancestor/descendant dependency)
  const levelByNode = new Map<string, number>();
  for (const id of executionOrder) {
    const parents = incoming.get(id) ?? [];
    const maxParentLevel = parents.reduce(
      (max, parentId) => Math.max(max, levelByNode.get(parentId) ?? 0),
      -1
    );
    levelByNode.set(id, maxParentLevel + 1);
  }

  const levelBuckets = new Map<number, string[]>();
  for (const id of executionOrder) {
    const lvl = levelByNode.get(id) ?? 0;
    const list = levelBuckets.get(lvl) ?? [];
    list.push(id);
    levelBuckets.set(lvl, list);
  }
  const parallelGroups = Array.from(levelBuckets.values()).filter((group) => group.length > 1);

  // Critical path method (forward & backward longest-duration passes)
  const earliestStart = new Map<string, number>();
  const earliestFinish = new Map<string, number>();
  for (const id of executionOrder) {
    const es = (incoming.get(id) ?? []).reduce(
      (max, parentId) => Math.max(max, earliestFinish.get(parentId) ?? 0),
      0
    );
    const ef = es + (durationByNode.get(id) ?? 0);
    earliestStart.set(id, es);
    earliestFinish.set(id, ef);
  }

  const criticalPathDurationMs = Array.from(earliestFinish.values()).reduce(
    (max, finish) => Math.max(max, finish),
    0
  );

  const latestStart = new Map<string, number>();
  const latestFinish = new Map<string, number>();
  for (let idx = executionOrder.length - 1; idx >= 0; idx -= 1) {
    const id = executionOrder[idx];
    const children = outgoing.get(id) ?? [];
    const lf =
      children.length === 0
        ? criticalPathDurationMs
        : children.reduce(
            (min, childId) => Math.min(min, latestStart.get(childId) ?? criticalPathDurationMs),
            criticalPathDurationMs
          );
    latestFinish.set(id, lf);
    latestStart.set(id, lf - (durationByNode.get(id) ?? 0));
  }

  const slackByNodeId: Record<string, number> = {};
  const criticalPath: string[] = [];
  for (const id of executionOrder) {
    const slack = Math.max(0, (latestStart.get(id) ?? 0) - (earliestStart.get(id) ?? 0));
    slackByNodeId[id] = slack;
    if (slack === 0) {
      criticalPath.push(id);
    }
  }

  // Detect sequential A -> B pairs with no data dependency between them
  const parallelizableOpportunities: ParallelBranchOpportunity[] = parallelGroups.map((group) => {
    const durations = group.map((id) => durationByNode.get(id) ?? 0);
    const sum = durations.reduce((a, b) => a + b, 0);
    const max = Math.max(...durations);
    return {
      nodes: group,
      estimatedSavingsMs: Math.max(0, sum - max),
      reason: `Independent branches (${group.map((id) => nodeMap.get(id)?.label ?? id).join(", ")}) already have zero shared dependency and run concurrently.`,
    };
  });

  const existingEdgeSet = new Set(edges.map((e: WorkflowEdge) => `${e.source}->${e.target}`));
  for (const edge of edges) {
    const sourceNode = nodeMap.get(edge.source);
    const targetNode = nodeMap.get(edge.target);
    if (!sourceNode || !targetNode) continue;
    if (sourceNode.type === "trigger" || sourceNode.type === "condition" || targetNode.type === "condition") {
      continue;
    }
    const outgoingCount = (outgoing.get(sourceNode.id) ?? []).length;
    const incomingCount = (incoming.get(targetNode.id) ?? []).length;
    if (outgoingCount !== 1 || incomingCount !== 1) continue;

    const refs = extractReferencedStepIds(targetNode);
    const dependsOnSource = refs.usesImmediateInput || refs.stepIds.has(sourceNode.id);
    if (!dependsOnSource && existingEdgeSet.has(`${sourceNode.id}->${targetNode.id}`)) {
      const savings = Math.min(
        durationByNode.get(sourceNode.id) ?? 0,
        durationByNode.get(targetNode.id) ?? 0
      );
      if (savings > 0) {
        parallelizableOpportunities.push({
          nodes: [sourceNode.id, targetNode.id],
          estimatedSavingsMs: savings,
          reason: `Sequential steps '${sourceNode.label}' and '${targetNode.label}' have no data dependency and can run in parallel (~${savings}ms saved).`,
        });
      }
    }
  }

  const bottlenecks: NodeBottleneckMetric[] = executionOrder
    .filter((id) => nodeMap.get(id)?.type !== "trigger")
    .map((id) => {
      const node = nodeMap.get(id)!;
      const dur = durationByNode.get(id) ?? 0;
      return {
        nodeId: id,
        label: node.label,
        type: node.type,
        estimatedDurationMs: dur,
        shareOfCriticalPath:
          criticalPathDurationMs > 0
            ? Number((dur / criticalPathDurationMs).toFixed(3))
            : 0,
      };
    })
    .sort((a, b) => b.estimatedDurationMs - a.estimatedDurationMs);

  return {
    executionOrder,
    criticalPath,
    criticalPathDurationMs,
    parallelGroups,
    parallelizableOpportunities,
    bottlenecks,
    slackByNodeId,
  };
}
