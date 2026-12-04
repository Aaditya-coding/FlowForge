import { describe, expect, it } from "vitest";
import {
  HttpBackendReporter,
  runWorkflowDag,
  type DagExecutionSummary,
  type DagStepRecord,
  type ExecutionReporter,
} from "../src/executor/dagRunner";
import type { WorkflowDefinition } from "../src/types/workflow";

function createTestReporter(): {
  reporter: ExecutionReporter;
  steps: DagStepRecord[];
  completions: DagExecutionSummary[];
} {
  const steps: DagStepRecord[] = [];
  const completions: DagExecutionSummary[] = [];

  return {
    steps,
    completions,
    reporter: {
      async reportStep(_executionId, step) {
        steps.push(step);
      },
      async reportCompletion(_executionId, summary) {
        completions.push(summary);
      },
    },
  };
}

const branchingWorkflow: WorkflowDefinition = {
  id: "wf-branching",
  ownerId: "1",
  name: "Priority Router",
  status: "active",
  trigger: "Webhook",
  nodes: [
    {
      id: "t1",
      type: "trigger",
      label: "Webhook",
      position: { x: 40, y: 120 },
      config: { path: "/orders" },
    },
    {
      id: "c1",
      type: "condition",
      label: "High amount?",
      position: { x: 260, y: 120 },
      config: { field: "payload.amount", operator: "greater_than", value: "100" },
    },
    {
      id: "a_true",
      type: "action",
      label: "Slack message",
      position: { x: 520, y: 60 },
      config: { channel: "#vip", message: "VIP order ${{payload.amount}}" },
    },
    {
      id: "a_false",
      type: "action",
      label: "Write to sheet / database",
      position: { x: 520, y: 200 },
      config: { destination: "Standard log" },
    },
  ],
  edges: [
    { id: "e1", source: "t1", target: "c1" },
    { id: "e2", source: "c1", target: "a_true", sourceHandle: "true", condition: "True" },
    { id: "e3", source: "c1", target: "a_false", sourceHandle: "false", condition: "False" },
  ],
};

describe("B6 & B7 DAG Runner and Real-time Step Reporting", () => {
  it("routes execution down the True branch, skips False branch, and logs all steps", async () => {
    const tracker = createTestReporter();

    const summary = await runWorkflowDag(
      {
        executionId: "exec-1",
        workflowId: branchingWorkflow.id,
        ownerId: "1",
        triggerType: "webhook",
        triggerPayload: { amount: 250 },
        workflow: branchingWorkflow,
      },
      { reporter: tracker.reporter }
    );

    expect(summary.status).toBe("success");
    expect(tracker.completions).toHaveLength(1);
    expect(summary.steps.find((s) => s.nodeId === "t1")?.status).toBe("success");
    expect(summary.steps.find((s) => s.nodeId === "c1")?.status).toBe("success");
    expect(summary.steps.find((s) => s.nodeId === "a_true")?.status).toBe("success");
    expect(summary.steps.find((s) => s.nodeId === "a_false")?.status).toBe("skipped");
    expect((summary.output.a_true as Record<string, unknown>).message).toBe("VIP order $250");
    // Real-time reporter receives running + terminal events for executed nodes and skipped event for untaken branch
    expect(tracker.steps.some((s) => s.nodeId === "a_true" && s.status === "running")).toBe(true);
    expect(tracker.steps.some((s) => s.nodeId === "a_false" && s.status === "skipped")).toBe(true);
  });

  it("routes execution down the False branch when condition evaluates false", async () => {
    const summary = await runWorkflowDag({
      executionId: "exec-2",
      workflowId: branchingWorkflow.id,
      ownerId: "1",
      triggerType: "webhook",
      triggerPayload: { amount: 25 },
      workflow: branchingWorkflow,
    });

    expect(summary.status).toBe("success");
    expect(summary.steps.find((s) => s.nodeId === "a_true")?.status).toBe("skipped");
    expect(summary.steps.find((s) => s.nodeId === "a_false")?.status).toBe("success");
  });

  it("halts downstream steps and marks execution failed when an action errors", async () => {
    const failingWorkflow: WorkflowDefinition = {
      id: "wf-fail",
      ownerId: "1",
      name: "Failing API flow",
      status: "active",
      trigger: "Manual",
      errorHandling: "Stop and notify",
      nodes: [
        { id: "t1", type: "trigger", label: "Manual", position: { x: 0, y: 0 }, config: {} },
        {
          id: "api1",
          type: "api",
          label: "Failing API",
          position: { x: 200, y: 0 },
          config: { method: "GET", url: "https://fail.test/endpoint", maxAttempts: 1 },
        },
        {
          id: "slack1",
          type: "action",
          label: "Slack message",
          position: { x: 400, y: 0 },
          config: { channel: "#ops" },
        },
      ],
      edges: [
        { id: "e1", source: "t1", target: "api1" },
        { id: "e2", source: "api1", target: "slack1" },
      ],
    };

    const summary = await runWorkflowDag(
      {
        executionId: "exec-fail",
        workflowId: failingWorkflow.id,
        ownerId: "1",
        workflow: failingWorkflow,
      },
      {
        actionOptions: {
          fetchImpl: async () => new Response("Boom", { status: 500 }),
        },
      }
    );

    expect(summary.status).toBe("failed");
    expect(summary.steps.find((s) => s.nodeId === "api1")?.status).toBe("failed");
    expect(summary.steps.find((s) => s.nodeId === "slack1")?.status).toBe("skipped");
  });

  it("HttpBackendReporter sends x-engine-secret headers to Backend step & completion routes", async () => {
    const requests: { url: string; method?: string; secret?: string }[] = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const hdrs = (init?.headers ?? {}) as Record<string, string>;
      requests.push({
        url: String(input),
        method: init?.method,
        secret: hdrs["x-engine-secret"],
      });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const reporter = new HttpBackendReporter("http://localhost:5000", "secret_xyz", mockFetch);
    await reporter.reportStep("exec-9", {
      nodeId: "n1",
      status: "success",
      input: {},
      output: { ok: true },
      duration: 5,
      retryCount: 0,
      startedAt: new Date().toISOString(),
    });
    await reporter.reportCompletion("exec-9", {
      executionId: "exec-9",
      workflowId: "wf-1",
      status: "success",
      durationMs: 10,
      output: {},
      completedAt: new Date().toISOString(),
      steps: [],
    });

    expect(requests).toEqual([
      {
        url: "http://localhost:5000/internal/executions/exec-9/steps",
        method: "POST",
        secret: "secret_xyz",
      },
      {
        url: "http://localhost:5000/internal/executions/exec-9/complete",
        method: "PATCH",
        secret: "secret_xyz",
      },
    ]);
  });
});
