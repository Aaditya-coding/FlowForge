import test from "node:test";
import assert from "node:assert/strict";
import {
  CANVAS_GRID_SIZE,
  didEdgeConnectionChange,
  formatEdgeConditionLabel,
  getNextNodePosition,
  isValidGraphConnection,
  resolveApiEdgeSourceHandle,
  snapPositionToGrid,
} from "../src/product/workflowCanvasUtils.ts";

test("snapPositionToGrid snaps dropped coordinates to the 20px canvas grid", () => {
  assert.deepEqual(snapPositionToGrid({ x: 147, y: 233 }), { x: 140, y: 240 });
  assert.deepEqual(snapPositionToGrid({ x: -12, y: -4 }), { x: -20, y: 0 });
  assert.equal(CANVAS_GRID_SIZE, 20);
});

test("snapPositionToGrid rounds without snapping when snapToGrid is disabled", () => {
  assert.deepEqual(snapPositionToGrid({ x: 147.6, y: 233.2 }, false), { x: 148, y: 233 });
});

test("formatEdgeConditionLabel formats sourceHandle values cleanly", () => {
  assert.equal(formatEdgeConditionLabel("true"), "True");
  assert.equal(formatEdgeConditionLabel("false"), "False");
  assert.equal(formatEdgeConditionLabel(null), undefined);
  assert.equal(formatEdgeConditionLabel(undefined), undefined);
});

test("resolveApiEdgeSourceHandle preserves explicit handles and infers legacy Condition handles", () => {
  assert.equal(
    resolveApiEdgeSourceHandle(
      { id: "e1", source: "c1", target: "a1", sourceHandle: "false", condition: "False" },
      { type: "condition", label: "Urgent?", config: {} },
    ),
    "false",
  );

  assert.equal(
    resolveApiEdgeSourceHandle(
      { id: "e2", source: "c1", target: "a1", condition: "yes" },
      { type: "condition", label: "Urgent?", config: {} },
    ),
    "true",
  );

  assert.equal(
    resolveApiEdgeSourceHandle(
      { id: "e3", source: "c1", target: "a2", condition: "no" },
      { type: "condition", label: "Urgent?", config: {} },
    ),
    "false",
  );

  assert.equal(
    resolveApiEdgeSourceHandle(
      { id: "e4", source: "f1", target: "a2", condition: "True" },
      { type: "condition", label: "Filter", config: {} },
    ),
    undefined,
  );
});

test("isValidGraphConnection blocks self-loops and duplicates while allowing active edge reconnection", () => {
  const existingEdges = [
    { id: "e1", source: "n1", target: "n2", sourceHandle: "true", targetHandle: null },
  ];

  assert.equal(isValidGraphConnection({ source: "n1", target: "n1" }, existingEdges), false);
  assert.equal(isValidGraphConnection({ source: null, target: "n2" }, existingEdges), false);
  assert.equal(
    isValidGraphConnection(
      { source: "n1", target: "n2", sourceHandle: "true", targetHandle: null },
      existingEdges,
    ),
    false,
  );
  assert.equal(
    isValidGraphConnection(
      { source: "n1", target: "n2", sourceHandle: "false", targetHandle: null },
      existingEdges,
    ),
    true,
  );
  assert.equal(
    isValidGraphConnection(
      { source: "n1", target: "n2", sourceHandle: "true", targetHandle: null },
      existingEdges,
      "e1",
    ),
    true,
  );
});

test("didEdgeConnectionChange detects node and handle updates accurately", () => {
  const original = {
    id: "e1",
    source: "c1",
    target: "a1",
    sourceHandle: "true",
    targetHandle: null,
  };

  assert.equal(
    didEdgeConnectionChange(original, {
      source: "c1",
      target: "a1",
      sourceHandle: "true",
      targetHandle: null,
    }),
    false,
  );

  assert.equal(
    didEdgeConnectionChange(original, {
      source: "c1",
      target: "a1",
      sourceHandle: "false",
      targetHandle: null,
    }),
    true,
  );

  assert.equal(
    didEdgeConnectionChange(original, {
      source: "c1",
      target: "a2",
      sourceHandle: "true",
      targetHandle: null,
    }),
    true,
  );
});

import {
  buildConditionGroupSummary,
  buildJsonataExpression,
  computeMiniCanvasPositions,
  getSwitchBranchHandles,
  getUpstreamVariableOptions,
} from "../src/product/workflowCanvasUtils.ts";
import {
  describeCronExpression,
  getNextCronRuns,
  isValidCronExpression as isValidUiCron,
} from "../src/product/cronUtils.ts";

test("buildJsonataExpression generates valid JSONata strings for condition rules", () => {
  assert.equal(buildJsonataExpression("payload.status", "equals", "ready"), "payload.status = 'ready'");
  assert.equal(buildJsonataExpression("payload.amount", "greater_than", "100"), "payload.amount > 100");
  assert.equal(
    buildJsonataExpression("payload.email", "contains", "@acme.io"),
    "$contains($string(payload.email), '@acme.io')",
  );
  assert.equal(buildJsonataExpression("steps.n1.data", "exists", ""), "$exists(steps.n1.data)");
});

test("getUpstreamVariableOptions suggests variables from upstream nodes", () => {
  const nodes = [
    { id: "t1", type: "trigger" as const, label: "Webhook" },
    { id: "a1", type: "api" as const, label: "Fetch Order" },
    { id: "c1", type: "condition" as const, label: "High value?" },
    { id: "s1", type: "action" as const, label: "Slack Alert" },
  ];
  const edges = [
    { source: "t1", target: "a1" },
    { source: "a1", target: "c1" },
    { source: "c1", target: "s1" },
  ];

  const options = getUpstreamVariableOptions("c1", nodes, edges);
  assert.ok(options.some((o) => o.path === "payload.amount"));
  assert.ok(options.some((o) => o.path === "steps.a1.status"));
  assert.ok(options.some((o) => o.path === "steps.a1.data"));
  assert.ok(!options.some((o) => o.path.includes("s1")));
});

test("computeMiniCanvasPositions keeps negative and wide coordinates within mini-canvas bounds", () => {
  const positions = computeMiniCanvasPositions([
    { id: "n1", position: { x: -400, y: -240 } },
    { id: "n2", position: { x: 480, y: 360 } },
    { id: "n3", position: { x: 40, y: 60 } },
  ]);

  for (const pos of positions.values()) {
    assert.ok(pos.x >= 110 && pos.x <= 890, `x out of bounds: ${pos.x}`);
    assert.ok(pos.y >= 44 && pos.y <= 166, `y out of bounds: ${pos.y}`);
  }
  assert.deepEqual(positions.get("n1"), { x: 110, y: 44 });
  assert.deepEqual(positions.get("n2"), { x: 890, y: 166 });
  assert.deepEqual(positions.get("n3"), { x: 500, y: 105 });

  const single = computeMiniCanvasPositions([{ id: "only", position: { x: -999, y: 999 } }]);
  assert.deepEqual(single.get("only"), { x: 500, y: 105 });
  assert.equal(computeMiniCanvasPositions([]).size, 0);
});

test("getSwitchBranchHandles, condition summary, and cron utilities handle A2 & A3 configs", () => {
  const switchConfig = {
    mode: "switch",
    cases: [
      { id: "c1", handle: "case_vip", label: "VIP Customers" },
      { id: "c2", handle: "case_eu", label: "EU Region" },
    ],
  };

  assert.deepEqual(getSwitchBranchHandles(switchConfig), [
    { id: "case_vip", label: "VIP Customers" },
    { id: "case_eu", label: "EU Region" },
    { id: "default", label: "Default" },
  ]);
  assert.equal(formatEdgeConditionLabel("case_vip", switchConfig), "VIP Customers");

  const summary = buildConditionGroupSummary({
    combinator: "or",
    rules: [
      {
        combinator: "and",
        rules: [
          { field: "payload.tier", operator: "equals", value: "enterprise" },
          { field: "payload.amount", operator: "greater_than", value: "100" },
        ],
      },
      { field: "trigger.data.vip", operator: "exists" },
    ],
  });
  assert.equal(
    summary,
    "(payload.tier equals enterprise AND payload.amount greater_than 100) OR trigger.data.vip exists",
  );

  assert.equal(isValidUiCron("0 9 * * 1"), true);
  assert.equal(isValidUiCron("invalid"), false);
  assert.equal(describeCronExpression("0 9 * * 1"), "Every Monday at 9:00 AM");
  assert.equal(describeCronExpression("0 9 * * 1-5"), "Every weekday at 9:00 AM");

  const nextRuns = getNextCronRuns("0 9 * * 1", 5, "UTC", new Date("2026-12-04T00:00:00Z"));
  assert.equal(nextRuns.length, 5);
  assert.ok(nextRuns[0].iso.endsWith("T09:00:00.000Z"));
});

test("getNextNodePosition places sequentially added nodes without overlapping", () => {
  const first = getNextNodePosition([], true);
  assert.deepEqual(first, { x: 140, y: 180 });

  const second = getNextNodePosition([{ position: first }], true);
  assert.ok(Math.abs(second.x - first.x) >= 220);

  const third = getNextNodePosition([{ position: first }, { position: second }], true);
  assert.ok(Math.abs(third.x - second.x) >= 220);
});
