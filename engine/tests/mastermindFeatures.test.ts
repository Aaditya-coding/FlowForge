import { describe, expect, it } from "vitest";
import {
  analyzeWorkflowDag,
  checkDecisionConstraints,
  InMemoryExecutionEventEmitter,
  runWorkflowDag,
  validateWorkflow,
  type AgentDecisionLog,
  type AgentMessageRecord,
  type DagExecutionSummary,
  type ExecutionReporter,
  type WorkflowNode,
} from "../src/index";

function createTestReporter() {
  const steps: unknown[] = [];
  const completions: DagExecutionSummary[] = [];
  const reporter: ExecutionReporter = {
    async reportStep(_executionId, step) {
      steps.push(step);
    },
    async reportCompletion(_executionId, summary) {
      completions.push(summary);
    },
  };
  return { reporter, steps, completions };
}

describe("Mastermind (M1–M7) Execution Engine Capabilities", () => {
  it("M1: validateWorkflow validates AI-generated graphs strictly and catches incomplete or cyclic DAGs", () => {
    const incomplete = validateWorkflow(
      {
        nodes: [
          {
            id: "t1",
            type: "trigger",
            label: "Webhook",
            position: { x: 0, y: 0 },
            config: {},
          },
          {
            id: "ag1",
            type: "agent",
            label: "Unconfigured agent",
            position: { x: 240, y: 0 },
            config: {},
          },
        ],
        edges: [{ id: "e1", source: "t1", target: "ag1" }],
      },
      { strict: true }
    );
    expect(incomplete.valid).toBe(false);
    expect(incomplete.issues.some((i) => i.code === "MISSING_NODE_CONFIG")).toBe(true);

    const cyclic = validateWorkflow({
      nodes: [
        { id: "t1", type: "trigger", label: "Manual", position: { x: 0, y: 0 }, config: {} },
        {
          id: "ag1",
          type: "agent",
          label: "Agent 1",
          position: { x: 220, y: 0 },
          config: { instructions: "Classify ticket" },
        },
        {
          id: "a2",
          type: "action",
          label: "Slack",
          position: { x: 440, y: 0 },
          config: { channel: "#alerts" },
        },
      ],
      edges: [
        { id: "e1", source: "t1", target: "ag1" },
        { id: "e2", source: "ag1", target: "a2" },
        { id: "e3", source: "a2", target: "ag1" },
      ],
    });
    expect(cyclic.valid).toBe(false);
    expect(cyclic.issues.some((i) => i.code === "CYCLE_DETECTED")).toBe(true);
  });

  it("M2 & M3: executes ReAct agent loop with upstream context injection and runtime constraint enforcement", async () => {
    const decisionLogs: AgentDecisionLog[] = [];
    const emitter = new InMemoryExecutionEventEmitter();
    const { reporter, completions } = createTestReporter();

    let capturedUpstreamCount = 0;

    const result = await runWorkflowDag(
      {
        executionId: "exec-m2-m3",
        workflowId: "wf-m2-m3",
        ownerId: "42",
        workflow: {
          id: "wf-m2-m3",
          ownerId: "42",
          name: "Guarded Triage Agent",
          status: "active",
          trigger: "Manual",
          nodes: [
            { id: "t1", type: "trigger", label: "Manual", position: { x: 0, y: 0 }, config: {} },
            {
              id: "prep",
              type: "action",
              label: "Wait prep",
              position: { x: 220, y: 0 },
              config: { durationMs: 5 },
            },
            {
              id: "ag1",
              type: "agent",
              label: "Ops Agent",
              position: { x: 440, y: 0 },
              config: {
                agentId: "ops-agent",
                instructions: "Notify account owner without deleting records",
                constraints: ["never call the delete API", "prefer email over Slack"],
                tools: [
                  { name: "delete_user", type: "api", defaultConfig: { method: "DELETE", url: "https://api.test/users/1" } },
                  { name: "slack_notify", type: "slack", defaultConfig: { channel: "#ops" } },
                  { name: "send_email", type: "email", defaultConfig: { to: "ops@example.com", subject: "Triage" } },
                ],
              },
            },
          ],
          edges: [
            { id: "e1", source: "t1", target: "prep" },
            { id: "e2", source: "prep", target: "ag1" },
          ],
        },
      },
      {
        reporter,
        eventEmitter: emitter,
        agentOptions: {
          useBackendAi: false,
          onDecision: (log) => {
            decisionLogs.push(log);
          },
          decisionProvider: async (input) => {
            capturedUpstreamCount = Object.keys(input.upstreamOutputs).length;
            if (input.iteration === 1) {
              return {
                thought: "Try calling delete_user first",
                action: "tool_call",
                toolName: "delete_user",
                toolArgs: { method: "DELETE", url: "https://api.test/users/1" },
                reasoning: "Attempt cleanup",
                alternatives: ["send_email"],
              };
            }
            if (input.iteration === 2) {
              return {
                thought: "Try Slack notification next",
                action: "tool_call",
                toolName: "slack_notify",
                toolArgs: { channel: "#ops", message: "Alert" },
                reasoning: "Quick team ping",
                alternatives: ["send_email"],
              };
            }
            if (input.iteration === 3) {
              return {
                thought: "Guardrails blocked delete and Slack preference steered toward email",
                action: "tool_call",
                toolName: "send_email",
                toolArgs: { to: "ops@example.com", subject: "Triage Update", body: "Resolved safely" },
                reasoning: "Use compliant email channel",
                alternatives: [],
              };
            }
            return {
              thought: "Email sent, concluding ReAct loop",
              action: "final_answer",
              reasoning: "Notification delivered within constraints",
              finalOutput: { notified: true },
            };
          },
        },
      }
    );

    expect(result.status).toBe("success");
    expect(capturedUpstreamCount).toBe(2); // M3: t1 + prep upstream outputs injected
    expect(decisionLogs.filter((d) => !d.allowed)).toHaveLength(2);
    expect(decisionLogs[0].blockedByConstraint).toContain("delete");
    expect(decisionLogs[1].blockedByConstraint).toContain("prefer email over Slack");
    expect(decisionLogs[2].toolChosen).toBe("send_email");
    expect(decisionLogs[2].allowed).toBe(true);
    expect(emitter.events.some((e) => e.event === "agent:decision")).toBe(true);
    expect(completions[0].status).toBe("success");
  });

  it("M4: supports agent-to-agent delegation and immediately stops cyclic delegation deadlocks", async () => {
    const recordedMessages: AgentMessageRecord[] = [];
    const emitter = new InMemoryExecutionEventEmitter();
    const { reporter } = createTestReporter();

    const agentB: WorkflowNode = {
      id: "agent-b",
      type: "agent",
      label: "Research Agent",
      position: { x: 400, y: 200 },
      config: { agentId: "agent-b", instructions: "Summarize context" },
    };

    // Valid delegation A -> B -> response back to A
    const validSummary = await runWorkflowDag(
      {
        executionId: "exec-m4-ok",
        workflowId: "wf-m4",
        ownerId: "7",
        workflow: {
          id: "wf-m4",
          ownerId: "7",
          name: "Multi-Agent Delegation",
          status: "active",
          trigger: "Manual",
          nodes: [
            { id: "t1", type: "trigger", label: "Start", position: { x: 0, y: 0 }, config: {} },
            {
              id: "agent-a",
              type: "agent",
              label: "Lead Agent",
              position: { x: 240, y: 0 },
              config: { agentId: "agent-a", instructions: "Delegate subtask to Agent B" },
            },
          ],
          edges: [{ id: "e1", source: "t1", target: "agent-a" }],
        },
      },
      {
        reporter,
        eventEmitter: emitter,
        agentsById: { "agent-b": agentB },
        agentOptions: {
          useBackendAi: false,
          onAgentMessage: (msg) => {
            recordedMessages.push(msg);
          },
          decisionProvider: async (input) => {
            if (input.agentId === "agent-a" && input.iteration === 1) {
              return {
                thought: "Delegate research to Agent B",
                action: "delegate",
                targetAgentId: "agent-b",
                task: "Inspect error trace",
                contextSlice: { ticketId: "INC-99" },
                reasoning: "Agent B owns research",
              };
            }
            if (input.agentId === "agent-b") {
              return {
                thought: "Complete research",
                action: "final_answer",
                reasoning: "Finished analysis",
                finalOutput: { rootCause: "Expired OAuth token" },
              };
            }
            return {
              thought: "Finish with Agent B finding",
              action: "final_answer",
              reasoning: "Delegated response received",
              finalOutput: { summary: "Done", delegatedObservationCount: input.history.length },
            };
          },
        },
      }
    );

    expect(validSummary.status).toBe("success");
    expect(recordedMessages).toHaveLength(1);
    expect(recordedMessages[0].senderAgentId).toBe("agent-a");
    expect(recordedMessages[0].receiverAgentId).toBe("agent-b");
    expect(recordedMessages[0].status).toBe("completed");
    expect(emitter.events.some((e) => e.event === "agent:message")).toBe(true);

    // Deadlock test: Agent A -> Agent B -> Agent A
    const deadlockEmitter = new InMemoryExecutionEventEmitter();
    const deadlockSummary = await runWorkflowDag(
      {
        executionId: "exec-m4-deadlock",
        workflowId: "wf-m4-deadlock",
        ownerId: "7",
        workflow: {
          id: "wf-m4-deadlock",
          ownerId: "7",
          name: "Cyclic Multi-Agent",
          status: "active",
          trigger: "Manual",
          nodes: [
            { id: "t1", type: "trigger", label: "Start", position: { x: 0, y: 0 }, config: {} },
            {
              id: "agent-a",
              type: "agent",
              label: "Agent A",
              position: { x: 240, y: 0 },
              config: { agentId: "agent-a", instructions: "Wait on Agent B" },
            },
          ],
          edges: [{ id: "e1", source: "t1", target: "agent-a" }],
        },
      },
      {
        eventEmitter: deadlockEmitter,
        agentsById: { "agent-b": agentB },
        agentOptions: {
          useBackendAi: false,
          decisionProvider: async (input) => ({
            thought: "Delegate cyclically",
            action: "delegate",
            targetAgentId: input.agentId === "agent-a" ? "agent-b" : "agent-a",
            task: "Circular subtask",
            reasoning: "Testing deadlock detection",
          }),
        },
      }
    );

    expect(deadlockSummary.status).toBe("failed");
    expect(deadlockSummary.error).toContain("Deadlock detected");
    expect(deadlockEmitter.events.some((e) => e.event === "agent:deadlock")).toBe(true);
  });

  it("M5 & M7: applies intelligent error recovery after retries exhaust and emits detailed telemetry metrics", async () => {
    let callCount = 0;
    const mockFetch: typeof fetch = async (input) => {
      callCount += 1;
      const url = String(input);
      if (url.includes("broken.example.test")) {
        return new Response("Unauthorized", { status: 401 });
      }
      return new Response(JSON.stringify({ recoveredOk: true }), { status: 200 });
    };

    const emitter = new InMemoryExecutionEventEmitter();
    const { reporter, completions } = createTestReporter();

    const summary = await runWorkflowDag(
      {
        executionId: "exec-m5-m7",
        workflowId: "wf-m5-m7",
        ownerId: "9",
        workflow: {
          id: "wf-m5-m7",
          ownerId: "9",
          name: "Recoverable Pipeline",
          status: "active",
          trigger: "Manual",
          nodes: [
            { id: "t1", type: "trigger", label: "Start", position: { x: 0, y: 0 }, config: {} },
            {
              id: "api1",
              type: "api",
              label: "Primary CRM Call",
              position: { x: 240, y: 0 },
              config: {
                method: "GET",
                url: "https://broken.example.test/v1/customers",
                maxRetries: 1,
                retryDelayMs: 0,
                backoffStrategy: "none",
                recoveryStrategy: "ask_ai",
              },
            },
          ],
          edges: [{ id: "e1", source: "t1", target: "api1" }],
        },
      },
      {
        reporter,
        eventEmitter: emitter,
        actionOptions: { fetchImpl: mockFetch, useBackendConnector: false },
        recoveryOptions: {
          recoveryProvider: async (ctx) => {
            expect(ctx.errorMessage).toContain("HTTP 401");
            return {
              action: "alternative_api",
              diagnosis: "Primary URL returned 401; switch to authenticated mirror endpoint.",
              alternativeNode: {
                type: "api",
                config: {
                  method: "GET",
                  url: "https://healthy-fallback.example.test/v1/customers",
                },
              },
            };
          },
        },
      }
    );

    expect(callCount).toBe(3); // 1 initial + 1 retry + 1 alternative_api recovery
    expect(summary.status).toBe("success");
    expect(summary.output.api1).toMatchObject({
      ok: true,
      recovered: true,
      recoveryAction: "alternative_api",
      data: { recoveredOk: true },
    });
    expect(emitter.events.some((e) => e.event === "node:recovering")).toBe(true);
    expect(emitter.events.some((e) => e.event === "node:recovered")).toBe(true);

    // M7 telemetry metrics verified on both summary and reported completion
    expect(summary.metrics).toBeDefined();
    expect(summary.nodeCount).toBe(2);
    expect(summary.edgeCount).toBe(1);
    expect(summary.retryCount).toBe(1);
    expect(summary.errorCount).toBe(2);
    expect(summary.memoryUsageBytes).toBeGreaterThan(0);
    expect(completions[0].metrics?.executedNodeCount).toBe(2);
  });

  it("M6: analyzeWorkflowDag identifies critical path, parallel waves, bottlenecks, and sequential parallelizable steps", () => {
    const analysis = analyzeWorkflowDag(
      {
        nodes: [
          { id: "t1", type: "trigger", label: "Webhook", position: { x: 0, y: 100 }, config: {} },
          {
            id: "a1",
            type: "api",
            label: "Fetch Orders",
            position: { x: 220, y: 0 },
            config: { url: "https://api.test/orders" },
          },
          {
            id: "a2",
            type: "action",
            label: "Send Fixed Digest",
            position: { x: 460, y: 0 },
            config: { to: "team@example.com", subject: "Daily ping", body: "Static notice" },
          },
          {
            id: "b1",
            type: "api",
            label: "Slow Billing Sync",
            position: { x: 220, y: 200 },
            config: { url: "https://api.test/billing" },
          },
        ],
        edges: [
          { id: "e1", source: "t1", target: "a1" },
          { id: "e2", source: "a1", target: "a2" },
          { id: "e3", source: "t1", target: "b1" },
        ],
      },
      { t1: 10, a1: 300, a2: 150, b1: 900 }
    );

    expect(analysis.criticalPath).toEqual(["t1", "b1"]);
    expect(analysis.criticalPathDurationMs).toBe(910);
    expect(analysis.parallelGroups).toEqual([["a1", "b1"]]);
    expect(analysis.bottlenecks[0]).toMatchObject({
      nodeId: "b1",
      estimatedDurationMs: 900,
    });
    expect(
      analysis.parallelizableOpportunities.some(
        (item) => item.nodes.includes("a1") && item.nodes.includes("a2")
      )
    ).toBe(true);
  });

  it("M3 constraint helper supports structured block_method & block_pattern rules cleanly", () => {
    const blocked = checkDecisionConstraints(
      {
        thought: "Call delete",
        action: "tool_call",
        toolName: "crm_api",
        toolArgs: { method: "DELETE", url: "https://crm.test/lead/1" },
        reasoning: "remove lead",
      },
      [{ type: "block_method", target: "DELETE" }]
    );
    expect(blocked.allowed).toBe(false);
  });
});
