import { describe, expect, it } from "vitest";
import { InMemoryExecutionEventEmitter } from "../src/events/executionEvents";
import { computeBackoffDelayMs, runWorkflowDag } from "../src/executor/dagRunner";
import { executeActionNode } from "../src/executors/actionExecutor";
import { evaluateConditionNode } from "../src/executors/conditionExecutor";
import {
  describeCronExpression,
  executeTriggerNode,
  getNextCronRuns,
} from "../src/executors/triggerExecutor";
import type { WorkflowDefinition, WorkflowNode } from "../src/types/workflow";
import { validateWorkflowGraph } from "../src/validators/workflowValidator";

describe("A1–A8 Execution Engine Capabilities", () => {
  it("A1: supports auth headers, key-value headers, form-data, and backend HTTP connector fallback", async () => {
    const requests: Array<{ url: string; method?: string; headers: Record<string, string>; body?: string }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      requests.push({
        url,
        method: init?.method,
        headers,
        body: typeof init?.body === "string" ? init.body : undefined,
      });

      if (url.endsWith("/internal/http-connector/execute")) {
        return new Response("Not Found", { status: 404 });
      }
      return new Response(JSON.stringify({ received: true }), { status: 201 });
    };

    const node: WorkflowNode = {
      id: "api-a1",
      type: "api",
      label: "CRM Sync",
      position: { x: 200, y: 0 },
      config: {
        method: "POST",
        url: "https://crm.example.test/leads/{{trigger.data.leadId}}",
        headersList: [{ key: "X-Trace", value: "{{trigger.data.traceId}}", enabled: true }],
        bodyType: "form-data",
        formData: [
          { key: "email", value: "{{trigger.data.email}}", enabled: true },
          { key: "ignored", value: "skip", enabled: false },
        ],
        auth: { type: "bearer", token: "tok_{{payload.secretSuffix}}" },
      },
    };

    const out = await executeActionNode(
      node,
      {
        trigger: { data: { leadId: "L-42", traceId: "tr-9", email: "ada@example.test" } },
        payload: { secretSuffix: "live" },
      },
      { fetchImpl: mockFetch, useBackendConnector: true, connectorUrl: "http://localhost:5000/internal/http-connector/execute" }
    );

    expect(out.status).toBe(201);
    expect(out.data).toEqual({ received: true });
    expect(requests).toHaveLength(2); // First tries connector -> 404 -> falls back cleanly to direct HTTP call
    expect(requests[1].url).toBe("https://crm.example.test/leads/L-42");
    expect(requests[1].headers.Authorization).toBe("Bearer tok_live");
    expect(requests[1].headers["X-Trace"]).toBe("tr-9");
    expect(requests[1].body).toBe("email=ada%40example.test");
  });

  it("A1: delegates to Backend HTTP connector when connector endpoint succeeds", async () => {
    const mockFetch: typeof fetch = async (input) => {
      expect(String(input)).toBe("http://localhost:5000/internal/http-connector/execute");
      return new Response(
        JSON.stringify({ status: 200, ok: true, data: { proxied: "yes" } }),
        { status: 200 }
      );
    };

    const out = await executeActionNode(
      {
        id: "api-proxy",
        type: "api",
        label: "Proxied API",
        position: { x: 0, y: 0 },
        config: { method: "GET", url: "https://service.test/status", auth: { type: "basic", username: "u", password: "p" } },
      },
      {},
      { fetchImpl: mockFetch, connectorUrl: "http://localhost:5000/internal/http-connector/execute" }
    );

    expect(out.viaConnector).toBe(true);
    expect(out.data).toEqual({ proxied: "yes" });
  });

  it("A2: evaluates nested AND/OR rule groups and Switch/Case routes + validates graph", async () => {
    const nestedNode: WorkflowNode = {
      id: "cond-nested",
      type: "condition",
      label: "Enterprise US or Urgent VIP",
      position: { x: 200, y: 0 },
      config: {
        ruleGroup: {
          combinator: "or",
          rules: [
            {
              combinator: "and",
              rules: [
                { field: "payload.plan", operator: "equals", value: "enterprise" },
                { field: "payload.region", operator: "equals", value: "US" },
              ],
            },
            { field: "payload.amount", operator: "greater_than", value: "500" },
          ],
        },
      },
    };

    expect(
      (await evaluateConditionNode(nestedNode, { payload: { plan: "free", region: "EU", amount: 600 } })).matched
    ).toBe(true);
    expect(
      (await evaluateConditionNode(nestedNode, { payload: { plan: "free", region: "US", amount: 100 } })).matched
    ).toBe(false);

    const switchNode: WorkflowNode = {
      id: "sw-1",
      type: "condition",
      label: "Route Tier",
      position: { x: 300, y: 0 },
      config: {
        mode: "switch",
        allowMultipleTrue: true,
        cases: [
          { id: "c_vip", label: "VIP", handle: "case_vip", field: "payload.tier", operator: "equals", value: "vip" },
          { id: "c_high", label: "High Amount", handle: "case_high", field: "payload.amount", operator: "greater_than", value: "100" },
        ],
        defaultHandle: "default",
      },
    };

    const swMulti = await evaluateConditionNode(switchNode, { payload: { tier: "vip", amount: 250 } });
    expect(swMulti.matchedHandles).toEqual(["case_vip", "case_high"]);

    const swDefault = await evaluateConditionNode(switchNode, { payload: { tier: "std", amount: 10 } });
    expect(swDefault.matchedHandles).toEqual(["default"]);

    const validation = validateWorkflowGraph({
      nodes: [
        { id: "t1", type: "trigger", label: "Manual", position: { x: 0, y: 0 }, config: {} },
        switchNode,
      ],
      edges: [{ id: "e1", source: "t1", target: "sw-1" }],
    });
    expect(validation.valid).toBe(true);
  });

  it("A2: executes parallel Switch branches concurrently and waits at Merge join before continuing", async () => {
    const timeline: string[] = [];
    const parallelWorkflow: WorkflowDefinition = {
      id: "wf-parallel",
      ownerId: "1",
      name: "Parallel Switch Merge",
      status: "active",
      trigger: "Manual",
      nodes: [
        { id: "t1", type: "trigger", label: "Manual", position: { x: 0, y: 0 }, config: {} },
        {
          id: "sw1",
          type: "condition",
          label: "Multi router",
          position: { x: 180, y: 0 },
          config: {
            mode: "switch",
            allowMultipleTrue: true,
            cases: [
              { id: "b1", label: "Branch 1", handle: "b1", field: "payload.runB1", operator: "equals", value: "true" },
              { id: "b2", label: "Branch 2", handle: "b2", field: "payload.runB2", operator: "equals", value: "true" },
              { id: "b3", label: "Branch 3", handle: "b3", field: "payload.runB3", operator: "equals", value: "true" },
            ],
          },
        },
        { id: "delay_slow", type: "action", label: "Delay", position: { x: 400, y: -80 }, config: { durationMs: 35 } },
        { id: "slack_fast", type: "action", label: "Slack message", position: { x: 400, y: 80 }, config: { channel: "#fast", message: "hi" } },
        { id: "email_skipped", type: "action", label: "Send email", position: { x: 400, y: 200 }, config: { to: "a@b.c", subject: "x" } },
        { id: "m1", type: "condition", label: "Merge", position: { x: 640, y: 0 }, config: { strategy: "Wait for all paths" } },
        { id: "db_after", type: "action", label: "Database", position: { x: 860, y: 0 }, config: { destination: "joined_logs" } },
      ],
      edges: [
        { id: "e1", source: "t1", target: "sw1" },
        { id: "e2", source: "sw1", target: "delay_slow", sourceHandle: "b1" },
        { id: "e3", source: "sw1", target: "slack_fast", sourceHandle: "b2" },
        { id: "e4", source: "sw1", target: "email_skipped", sourceHandle: "b3" },
        { id: "e5", source: "delay_slow", target: "m1" },
        { id: "e6", source: "slack_fast", target: "m1" },
        { id: "e7", source: "m1", target: "db_after" },
      ],
    };

    const emitter = {
      async emit(ev: { event: string; nodeId?: string }) {
        if (ev.nodeId && (ev.event === "node:started" || ev.event === "node:completed")) {
          timeline.push(`${ev.nodeId}:${ev.event}`);
        }
      },
    };

    const summary = await runWorkflowDag(
      {
        executionId: "exec-par-1",
        workflowId: parallelWorkflow.id,
        ownerId: "1",
        workflow: parallelWorkflow,
        triggerPayload: { runB1: true, runB2: true, runB3: false },
      },
      { eventEmitter: emitter }
    );

    expect(summary.status).toBe("success");
    expect(summary.steps.find((s) => s.nodeId === "email_skipped")?.status).toBe("skipped");
    expect(summary.steps.find((s) => s.nodeId === "db_after")?.status).toBe("success");
    // Merge must start AFTER both parallel branches complete
    const slowDoneIdx = timeline.indexOf("delay_slow:node:completed");
    const fastDoneIdx = timeline.indexOf("slack_fast:node:completed");
    const mergeStartIdx = timeline.indexOf("m1:node:started");
    expect(mergeStartIdx).toBeGreaterThan(slowDoneIdx);
    expect(mergeStartIdx).toBeGreaterThan(fastDoneIdx);
  });

  it("A3 & A4: sets trigger.data for webhooks, triggerType='scheduled', and computes cron helpers", async () => {
    const hookOut = await executeTriggerNode(
      { id: "w1", type: "trigger", label: "Webhook", position: { x: 0, y: 0 }, config: { path: "/hook" } },
      { triggerType: "webhook", triggerPayload: { event: "invoice.paid", userId: "u_99" } }
    );
    expect(hookOut.data).toEqual({ event: "invoice.paid", userId: "u_99" });

    const schedOut = await executeTriggerNode(
      { id: "s1", type: "trigger", label: "Schedule", position: { x: 0, y: 0 }, config: { cron: "0 9 * * 1" } },
      { triggerType: "scheduled" }
    );
    expect(schedOut.triggerType).toBe("scheduled");
    expect(describeCronExpression("0 9 * * 1")).toBe("Every Monday at 09:00");
    expect(getNextCronRuns("0 9 * * 1", 3, new Date("2026-12-04T00:00:00Z"))).toHaveLength(3);
  });

  it("A5 & A6: emits retrying/completed events with exponential backoff & retryOnErrors filtering", async () => {
    const emitter = new InMemoryExecutionEventEmitter();
    const sleeps: number[] = [];
    let attempt = 0;

    const retryWorkflow: WorkflowDefinition = {
      id: "wf-retry",
      ownerId: "7",
      name: "Retryable API",
      status: "active",
      trigger: "Manual",
      nodes: [
        { id: "t1", type: "trigger", label: "Manual", position: { x: 0, y: 0 }, config: {} },
        {
          id: "api1",
          type: "api",
          label: "Flaky API",
          position: { x: 200, y: 0 },
          config: {
            method: "GET",
            url: "https://flaky.test/data",
            maxRetries: 3,
            backoffStrategy: "exponential",
            retryDelayMs: 100,
            retryOnErrors: "502, timeout",
            retryOnFailure: true,
          },
        },
      ],
      edges: [{ id: "e1", source: "t1", target: "api1" }],
    };

    const summary = await runWorkflowDag(
      { executionId: "exec-retry-1", workflowId: "wf-retry", ownerId: "7", workflow: retryWorkflow },
      {
        eventEmitter: emitter,
        sleepFn: async (ms) => {
          sleeps.push(ms);
        },
        actionOptions: {
          fetchImpl: async () => {
            attempt += 1;
            if (attempt < 3) return new Response("Bad Gateway", { status: 502 });
            return new Response(JSON.stringify({ ok: true }), { status: 200 });
          },
        },
      }
    );

    expect(summary.status).toBe("success");
    expect(sleeps).toEqual([100, 200]);
    expect(summary.steps.find((s) => s.nodeId === "api1")?.retryCount).toBe(2);
    expect(emitter.events.filter((e) => e.event === "node:retrying")).toHaveLength(2);
    expect(emitter.events.at(-1)?.event).toBe("execution:completed");
    expect(computeBackoffDelayMs("fixed", 300, 2)).toBe(300);
    expect(computeBackoffDelayMs("exponential", 100, 3)).toBe(400);
  });

  it("A6: does not retry when error does not match retryOnErrors filter", async () => {
    let calls = 0;
    const wf: WorkflowDefinition = {
      id: "wf-filter-retry",
      ownerId: "1",
      name: "Non-retryable 400",
      status: "active",
      trigger: "Manual",
      nodes: [
        { id: "t1", type: "trigger", label: "Manual", position: { x: 0, y: 0 }, config: {} },
        {
          id: "api1",
          type: "api",
          label: "Strict API",
          position: { x: 200, y: 0 },
          config: { method: "GET", url: "https://api.test/item", maxRetries: 3, retryOnErrors: "502, timeout" },
        },
      ],
      edges: [{ id: "e1", source: "t1", target: "api1" }],
    };

    const summary = await runWorkflowDag(
      { executionId: "exec-nr", workflowId: wf.id, ownerId: "1", workflow: wf },
      {
        sleepFn: async () => {},
        actionOptions: {
          fetchImpl: async () => {
            calls += 1;
            return new Response("Bad Request", { status: 400 });
          },
        },
      }
    );

    expect(summary.status).toBe("failed");
    expect(calls).toBe(1);
    expect(summary.steps.find((s) => s.nodeId === "api1")?.retryCount).toBe(0);
  });

  it("A8: refuses to execute disabled (paused) workflows", async () => {
    const emitter = new InMemoryExecutionEventEmitter();
    const pausedWorkflow: WorkflowDefinition = {
      id: "wf-paused",
      ownerId: "1",
      name: "Paused Pipeline",
      status: "paused",
      trigger: "Manual",
      nodes: [{ id: "t1", type: "trigger", label: "Manual", position: { x: 0, y: 0 }, config: {} }],
      edges: [],
    };

    const summary = await runWorkflowDag(
      { executionId: "exec-paused", workflowId: "wf-paused", ownerId: "1", workflow: pausedWorkflow },
      { eventEmitter: emitter }
    );

    expect(summary.status).toBe("failed");
    expect(summary.error).toContain("disabled (paused)");
    expect(emitter.events.at(-1)?.event).toBe("execution:completed");
  });
});
