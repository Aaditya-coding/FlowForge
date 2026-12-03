import test from "node:test";
import assert from "node:assert/strict";
import {
  CANVAS_GRID_SIZE,
  didEdgeConnectionChange,
  formatEdgeConditionLabel,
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
