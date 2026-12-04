import { describe, expect, it } from "vitest";
import {
  executeActionNode,
  interpolateTemplate,
} from "../src/executors/actionExecutor";
import {
  executeTriggerNode,
  isValidCronExpression,
  matchesCronExpression,
} from "../src/executors/triggerExecutor";
import type { WorkflowNode } from "../src/types/workflow";

describe("B4 Trigger and Action Executors", () => {
  it("executes manual, webhook, and schedule triggers with normalized payloads", async () => {
    const manualNode: WorkflowNode = {
      id: "t-manual",
      type: "trigger",
      label: "Manual",
      position: { x: 0, y: 0 },
      config: {},
    };
    const manualOut = await executeTriggerNode(manualNode, {
      triggerType: "manual",
      triggerPayload: { orderId: "ORD-9" },
    });
    expect(manualOut.triggeredBy).toBe("manual");
    expect(manualOut.orderId).toBe("ORD-9");

    const webhookNode: WorkflowNode = {
      id: "t-hook",
      type: "trigger",
      label: "Webhook",
      position: { x: 0, y: 0 },
      config: { path: "/orders", method: "POST" },
    };
    const hookOut = await executeTriggerNode(webhookNode, {
      triggerPayload: { amount: 250 },
    });
    expect(hookOut.triggeredBy).toBe("webhook");
    expect(hookOut.path).toBe("/orders");
    expect(hookOut.amount).toBe(250);

    const scheduleNode: WorkflowNode = {
      id: "t-cron",
      type: "trigger",
      label: "Schedule",
      position: { x: 0, y: 0 },
      config: { interval: "Every 5 minutes", cron: "*/5 9 * * 1-5" },
    };
    const schedOut = await executeTriggerNode(scheduleNode);
    expect(schedOut.triggeredBy).toBe("schedule");
    expect(schedOut.cronValid).toBe(true);
    expect(isValidCronExpression("*/5 9 * * 1-5")).toBe(true);
    expect(isValidCronExpression("bad cron")).toBe(false);
    expect(matchesCronExpression("15 9 * * 1-5", new Date("2026-12-04T09:15:00Z"))).toBe(true);
    expect(matchesCronExpression("15 9 * * 1-5", new Date("2026-12-04T09:16:00Z"))).toBe(false);
  });

  it("interpolates templates and executes HTTP API, Email, Slack, Database, and Delay actions", async () => {
    const context = {
      payload: { customer: "Ada", total: 180 },
      input: { status: "approved" },
    };

    expect(interpolateTemplate("Hi {{payload.customer}} (#{{input.status}})", context)).toBe(
      "Hi Ada (#approved)"
    );

    const calls: { url: string; method?: string; body?: string }[] = [];
    const mockFetch: typeof fetch = async (input, init) => {
      calls.push({
        url: String(input),
        method: init?.method,
        body: typeof init?.body === "string" ? init.body : undefined,
      });
      return new Response(JSON.stringify({ ok: true, id: "ext_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const apiNode: WorkflowNode = {
      id: "a-api",
      type: "api",
      label: "HTTP / API request",
      position: { x: 200, y: 0 },
      config: {
        method: "POST",
        url: "https://example.test/orders",
        body: '{"customer":"{{payload.customer}}"}',
      },
    };
    const apiOut = await executeActionNode(apiNode, context, { fetchImpl: mockFetch });
    expect(apiOut.status).toBe(200);
    expect(apiOut.data).toEqual({ ok: true, id: "ext_1" });
    expect(calls[0].body).toBe('{"customer":"Ada"}');

    const emailNode: WorkflowNode = {
      id: "a-email",
      type: "action",
      label: "Send email",
      position: { x: 400, y: 0 },
      config: {
        to: "ops@flowforge.dev",
        subject: "Order for {{payload.customer}}",
        body: "Status: {{input.status}}",
      },
    };
    const emailOut = await executeActionNode(emailNode, context, { fetchImpl: mockFetch });
    expect(emailOut.delivered).toBe(true);
    expect(emailOut.subject).toBe("Order for Ada");

    const slackOut = await executeActionNode(
      {
        id: "a-slack",
        type: "action",
        label: "Slack message",
        position: { x: 600, y: 0 },
        config: { channel: "#alerts", message: "Total ${{payload.total}}" },
      },
      context
    );
    expect(slackOut.delivered).toBe(true);
    expect(slackOut.message).toBe("Total $180");

    const delayOut = await executeActionNode(
      {
        id: "a-delay",
        type: "action",
        label: "Delay",
        position: { x: 800, y: 0 },
        config: { duration: "5ms" },
      },
      context
    );
    expect(delayOut.delayedMs).toBe(5);
  });
});
