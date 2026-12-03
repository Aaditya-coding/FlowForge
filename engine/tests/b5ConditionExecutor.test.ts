import { describe, expect, it } from "vitest";
import { evaluateConditionNode } from "../src/executors/conditionExecutor";
import type { WorkflowNode } from "../src/types/workflow";

function makeConditionNode(config: Record<string, unknown>): WorkflowNode {
  return {
    id: "c1",
    type: "condition",
    label: "Condition (if / else)",
    position: { x: 200, y: 100 },
    config,
  };
}

describe("B5 Condition Evaluator", () => {
  it("evaluates structured operators (equals, greater_than, contains, exists)", async () => {
    const context = {
      payload: { priority: "urgent", amount: 250, email: "vip@acme.io" },
      input: { status: "ready" },
      steps: { n1: { count: 10 } },
    };

    const eqRes = await evaluateConditionNode(
      makeConditionNode({ field: "payload.priority", operator: "equals", value: "urgent" }),
      context
    );
    expect(eqRes.matched).toBe(true);
    expect(eqRes.branch).toBe("true");

    const gtFalse = await evaluateConditionNode(
      makeConditionNode({ field: "payload.amount", operator: "greater_than", value: "500" }),
      context
    );
    expect(gtFalse.matched).toBe(false);
    expect(gtFalse.branch).toBe("false");

    const containsTrue = await evaluateConditionNode(
      makeConditionNode({ field: "payload.email", operator: "contains", value: "@acme.io" }),
      context
    );
    expect(containsTrue.matched).toBe(true);

    const existsRes = await evaluateConditionNode(
      makeConditionNode({ field: "steps.n1.count", operator: "exists" }),
      context
    );
    expect(existsRes.matched).toBe(true);
  });

  it("evaluates JSONata expressions safely against live workflow data", async () => {
    const context = {
      payload: { items: [{ price: 60 }, { price: 80 }], tier: "enterprise" },
    };

    const jsonataTrue = await evaluateConditionNode(
      makeConditionNode({ expression: "$sum(payload.items.price) > 100 and payload.tier = 'enterprise'" }),
      context
    );
    expect(jsonataTrue.matched).toBe(true);
    expect(jsonataTrue.branch).toBe("true");

    const jsonataFalse = await evaluateConditionNode(
      makeConditionNode({ expression: "payload.tier = 'free'" }),
      context
    );
    expect(jsonataFalse.matched).toBe(false);
    expect(jsonataFalse.branch).toBe("false");
  });

  it("throws on malformed JSONata syntax", async () => {
    await expect(
      evaluateConditionNode(makeConditionNode({ expression: "payload.amount > (((" }), {
        payload: { amount: 10 },
      })
    ).rejects.toThrow();
  });
});
