import { describe, expect, it } from "vitest";
import { WorkflowExecutionEngine } from "../src/executor/entrypoint";
import {
  InMemoryWorkflowRepository,
  OwnershipGuard,
} from "../src/guards/ownershipGuard";
import { InvalidWorkflowGraphError } from "../src/types/authContext";
import type { WorkflowEdge, WorkflowNode } from "../src/types/workflow";
import {
  assertValidWorkflowGraph,
  validateWorkflowGraph,
} from "../src/validators/workflowValidator";

describe("B2 workflowValidator", () => {
  it("validates a branching DAG and computes topological execution order from trigger", () => {
    const nodes: WorkflowNode[] = [
      {
        id: "n1",
        type: "trigger",
        label: "Inbound webhook",
        position: { x: 0, y: 100 },
        config: { path: "/incoming" },
      },
      {
        id: "n2",
        type: "api",
        label: "Enrich request",
        position: { x: 220, y: 100 },
        config: { method: "GET", url: "https://api.example.com/enrich" },
      },
      {
        id: "n3",
        type: "condition",
        label: "Urgent?",
        position: { x: 440, y: 100 },
        config: { expression: "payload.priority === 'high'" },
      },
      {
        id: "n4",
        type: "action",
        label: "Alert Slack",
        position: { x: 660, y: 40 },
        config: { channel: "#urgent" },
      },
      {
        id: "n5",
        type: "action",
        label: "Archive",
        position: { x: 660, y: 160 },
        config: { destination: "sheet" },
      },
    ];
    const edges: WorkflowEdge[] = [
      { id: "e1", source: "n1", target: "n2" },
      { id: "e2", source: "n2", target: "n3" },
      { id: "e3", source: "n3", target: "n4", condition: "True" },
      { id: "e4", source: "n3", target: "n5", condition: "False" },
    ];

    const result = validateWorkflowGraph({ nodes, edges });
    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
    expect(result.executionOrder).toEqual(["n1", "n2", "n3", "n4", "n5"]);
  });

  it("supports condition nodes configured via field (template/sample format)", () => {
    const result = validateWorkflowGraph({
      nodes: [
        {
          id: "t1",
          type: "trigger",
          label: "Manual",
          position: { x: 0, y: 0 },
          config: {},
        },
        {
          id: "c1",
          type: "condition",
          label: "Urgent?",
          position: { x: 200, y: 0 },
          config: { field: "priority" },
        },
      ],
      edges: [{ id: "e1", source: "t1", target: "c1" }],
    });

    expect(result.valid).toBe(true);
  });

  it("rejects workflows without a trigger node", () => {
    const result = validateWorkflowGraph({
      nodes: [
        {
          id: "a1",
          type: "action",
          label: "Send email",
          position: { x: 0, y: 0 },
          config: {},
        },
      ],
      edges: [],
    });

    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.code === "MISSING_TRIGGER")).toBe(true);
    expect(result.executionOrder).toEqual([]);
  });

  it("rejects duplicate node IDs and invalid node entries", () => {
    const result = validateWorkflowGraph({
      nodes: [
        {
          id: "dup",
          type: "trigger",
          label: "Manual",
          position: { x: 0, y: 0 },
          config: {},
        },
        {
          id: "dup",
          type: "action",
          label: "Step 2",
          position: { x: 100, y: 0 },
          config: {},
        },
      ],
      edges: [],
    });

    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.code === "DUPLICATE_NODE_ID")).toBe(true);
  });

  it("rejects dangling edges and self-loops", () => {
    const result = validateWorkflowGraph({
      nodes: [
        {
          id: "t1",
          type: "trigger",
          label: "Start",
          position: { x: 0, y: 0 },
          config: {},
        },
      ],
      edges: [
        { id: "e1", source: "t1", target: "missing" },
        { id: "e2", source: "t1", target: "t1" },
      ],
    });

    expect(result.valid).toBe(false);
    expect(result.issues.map((i) => i.code)).toEqual([
      "INVALID_EDGE_ENDPOINT",
      "SELF_LOOP",
    ]);
  });

  it("rejects disconnected orphan nodes when multiple nodes exist", () => {
    const result = validateWorkflowGraph({
      nodes: [
        {
          id: "t1",
          type: "trigger",
          label: "Start",
          position: { x: 0, y: 0 },
          config: {},
        },
        {
          id: "a1",
          type: "action",
          label: "Orphan step",
          position: { x: 200, y: 0 },
          config: {},
        },
      ],
      edges: [],
    });

    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.code === "ORPHAN_NODE")).toBe(true);
  });

  it("rejects cyclic workflow graphs", () => {
    const result = validateWorkflowGraph({
      nodes: [
        {
          id: "t1",
          type: "trigger",
          label: "Start",
          position: { x: 0, y: 0 },
          config: {},
        },
        {
          id: "a1",
          type: "action",
          label: "Step A",
          position: { x: 200, y: 0 },
          config: {},
        },
        {
          id: "a2",
          type: "action",
          label: "Step B",
          position: { x: 400, y: 0 },
          config: {},
        },
      ],
      edges: [
        { id: "e1", source: "t1", target: "a1" },
        { id: "e2", source: "a1", target: "a2" },
        { id: "e3", source: "a2", target: "a1" },
      ],
    });

    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.code === "CYCLE_DETECTED")).toBe(true);
    expect(result.executionOrder).toEqual([]);
  });

  it("requires URL on api nodes and expression/field on condition nodes", () => {
    const result = validateWorkflowGraph({
      nodes: [
        {
          id: "t1",
          type: "trigger",
          label: "Start",
          position: { x: 0, y: 0 },
          config: {},
        },
        {
          id: "api1",
          type: "api",
          label: "HTTP call",
          position: { x: 200, y: 0 },
          config: { method: "GET", url: "   " },
        },
        {
          id: "c1",
          type: "condition",
          label: "Branch",
          position: { x: 400, y: 0 },
          config: {},
        },
      ],
      edges: [
        { id: "e1", source: "t1", target: "api1" },
        { id: "e2", source: "api1", target: "c1" },
      ],
    });

    expect(result.valid).toBe(false);
    const configIssues = result.issues.filter(
      (i) => i.code === "MISSING_NODE_CONFIG"
    );
    expect(configIssues).toHaveLength(2);
  });

  it("throws InvalidWorkflowGraphError (400) from assertValidWorkflowGraph and Engine", async () => {
    expect(() =>
      assertValidWorkflowGraph({ nodes: [], edges: [] })
    ).toThrow(InvalidWorkflowGraphError);

    const repo = new InMemoryWorkflowRepository([
      {
        id: "wf-bad",
        ownerId: "user-alice",
        name: "Broken Graph",
        nodes: [
          {
            id: "a1",
            type: "action",
            label: "No Trigger",
            position: { x: 0, y: 0 },
            config: {},
          },
        ],
        edges: [],
      },
    ]);
    const engine = new WorkflowExecutionEngine(new OwnershipGuard(repo));

    await expect(
      engine.execute({ userId: "user-alice", workflowId: "wf-bad" })
    ).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("ignores visual node (x, y) positions and preserves DAG execution order", () => {
    const baseNodes: WorkflowNode[] = [
      {
        id: "t1",
        type: "trigger",
        label: "Webhook",
        position: { x: 40, y: 100 },
        config: {},
      },
      {
        id: "c1",
        type: "condition",
        label: "Check",
        position: { x: 240, y: 100 },
        config: { expression: "payload.ok === true" },
      },
      {
        id: "a1",
        type: "action",
        label: "Notify",
        position: { x: 460, y: 40 },
        config: {},
      },
    ];
    const repositionedNodes: WorkflowNode[] = [
      { ...baseNodes[0], position: { x: 920, y: -140 } },
      { ...baseNodes[1], position: { x: 120, y: 540 } },
      { ...baseNodes[2], position: { x: -200, y: 20 } },
    ];
    const edges: WorkflowEdge[] = [
      { id: "e1", source: "t1", target: "c1" },
      {
        id: "e2",
        source: "c1",
        target: "a1",
        sourceHandle: "true",
        condition: "True",
      },
    ];

    const baseResult = validateWorkflowGraph({ nodes: baseNodes, edges });
    const movedResult = validateWorkflowGraph({
      nodes: repositionedNodes,
      edges,
    });

    expect(baseResult.valid).toBe(true);
    expect(movedResult.valid).toBe(true);
    expect(movedResult.executionOrder).toEqual(baseResult.executionOrder);
    expect(movedResult.executionOrder).toEqual(["t1", "c1", "a1"]);
  });

  it("validates reconnected edges with sourceHandle and targetHandle metadata", () => {
    const nodes: WorkflowNode[] = [
      {
        id: "t1",
        type: "trigger",
        label: "Manual",
        position: { x: 0, y: 0 },
        config: {},
      },
      {
        id: "c1",
        type: "condition",
        label: "Flagged?",
        position: { x: 200, y: 0 },
        config: { expression: "payload.flagged === true" },
      },
      {
        id: "a1",
        type: "action",
        label: "Escalate",
        position: { x: 420, y: -60 },
        config: {},
      },
      {
        id: "a2",
        type: "action",
        label: "Archive",
        position: { x: 420, y: 80 },
        config: {},
      },
    ];

    const reconnectedEdges: WorkflowEdge[] = [
      { id: "e1", source: "t1", target: "c1", targetHandle: "in" },
      {
        id: "e2",
        source: "c1",
        target: "a2",
        sourceHandle: "true",
        condition: "True",
      },
      {
        id: "e3",
        source: "c1",
        target: "a1",
        sourceHandle: "false",
        condition: "False",
      },
    ];

    const result = validateWorkflowGraph({ nodes, edges: reconnectedEdges });
    expect(result.valid).toBe(true);
    expect(result.executionOrder).toEqual(["t1", "c1", "a2", "a1"]);
  });
});
