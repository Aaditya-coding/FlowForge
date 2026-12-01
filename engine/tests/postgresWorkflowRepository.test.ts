import { describe, expect, it, vi } from "vitest";
import { WorkflowExecutionEngine } from "../src/executor/entrypoint";
import { OwnershipGuard } from "../src/guards/ownershipGuard";
import {
  PostgresWorkflowRepository,
  type QueryExecutor,
} from "../src/repositories/postgresWorkflowRepository";
import { UnauthorizedExecutionError } from "../src/types/authContext";

describe("B2 PostgresWorkflowRepository", () => {
  it("maps a PostgreSQL workflows row into a WorkflowRecord with string ownerId", async () => {
    const mockQuery = vi.fn().mockResolvedValue({
      rows: [
        {
          id: "550e8400-e29b-41d4-a716-446655440000",
          user_id: 7,
          name: "Support triage",
          description: "Route urgent tickets",
          status: "active",
          trigger_type: "Inbound webhook",
          schedule: "Trigger controlled",
          error_handling: "Stop and notify",
          nodes: [
            {
              id: "n1",
              type: "trigger",
              label: "Webhook",
              position: { x: 40, y: 120 },
              config: { path: "/hook" },
            },
            {
              id: "n2",
              type: "api",
              label: "Fetch user",
              position: { x: 260, y: 120 },
              config: { method: "GET", url: "https://api.example.com/user" },
            },
          ],
          edges: [{ id: "e1", source: "n1", target: "n2" }],
          updated_at: "2026-12-02T03:00:00.000Z",
        },
      ],
    });
    const repo = new PostgresWorkflowRepository({
      query: mockQuery,
    } as unknown as QueryExecutor);

    const record = await repo.getWorkflowById(
      "550e8400-e29b-41d4-a716-446655440000"
    );

    expect(mockQuery).toHaveBeenCalledTimes(1);
    expect(record).toEqual({
      id: "550e8400-e29b-41d4-a716-446655440000",
      ownerId: "7",
      name: "Support triage",
      description: "Route urgent tickets",
      status: "active",
      trigger: "Inbound webhook",
      schedule: "Trigger controlled",
      errorHandling: "Stop and notify",
      nodes: [
        {
          id: "n1",
          type: "trigger",
          label: "Webhook",
          position: { x: 40, y: 120 },
          config: { path: "/hook" },
        },
        {
          id: "n2",
          type: "api",
          label: "Fetch user",
          position: { x: 260, y: 120 },
          config: { method: "GET", url: "https://api.example.com/user" },
        },
      ],
      edges: [{ id: "e1", source: "n1", target: "n2" }],
      updatedAt: "2026-12-02T03:00:00.000Z",
    });
  });

  it("parses JSON-stringified nodes/edges and defaults unknown statuses to draft", async () => {
    const mockQuery = vi.fn().mockResolvedValue({
      rows: [
        {
          id: "wf-json-str",
          user_id: "12",
          name: "Stringified JSON",
          status: "unknown_status",
          nodes: JSON.stringify([
            {
              id: "n1",
              type: "trigger",
              label: "Manual",
              position: { x: 0, y: 0 },
              config: {},
            },
          ]),
          edges: "[]",
        },
      ],
    });
    const repo = new PostgresWorkflowRepository({
      query: mockQuery,
    } as unknown as QueryExecutor);

    const record = await repo.getWorkflowById("wf-json-str");
    expect(record?.status).toBe("draft");
    expect(record?.ownerId).toBe("12");
    expect(record?.nodes).toHaveLength(1);
    expect(record?.edges).toEqual([]);
  });

  it("returns null without querying when workflowId is blank", async () => {
    const mockQuery = vi.fn();
    const repo = new PostgresWorkflowRepository({
      query: mockQuery,
    } as unknown as QueryExecutor);

    expect(await repo.getWorkflowById("   ")).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("returns null when no row exists in PostgreSQL", async () => {
    const mockQuery = vi.fn().mockResolvedValue({ rows: [] });
    const repo = new PostgresWorkflowRepository({
      query: mockQuery,
    } as unknown as QueryExecutor);

    expect(await repo.getWorkflowById("missing-id")).toBeNull();
  });

  it("lists workflows owned by a user and integrates with OwnershipGuard + Engine", async () => {
    const mockQuery = vi.fn().mockResolvedValue({
      rows: [
        {
          id: "wf-pg-1",
          user_id: 4,
          name: "Digest",
          status: "active",
          trigger_type: "Schedule",
          nodes: [
            {
              id: "t1",
              type: "trigger",
              label: "Daily",
              position: { x: 0, y: 0 },
              config: { cron: "0 9 * * *" },
            },
            {
              id: "a1",
              type: "action",
              label: "Send email",
              position: { x: 200, y: 0 },
              config: { to: "team@flowforge.dev" },
            },
          ],
          edges: [{ id: "e1", source: "t1", target: "a1" }],
        },
      ],
    });
    const repo = new PostgresWorkflowRepository({
      query: mockQuery,
    } as unknown as QueryExecutor);

    const list = await repo.listWorkflowsByOwner("4");
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe("wf-pg-1");

    const engine = new WorkflowExecutionEngine(new OwnershipGuard(repo));
    const ok = await engine.execute({ userId: "4", workflowId: "wf-pg-1" });
    expect(ok.status).toBe("authorized");
    expect(ok.executionOrder).toEqual(["t1", "a1"]);

    await expect(
      engine.execute({ userId: "99", workflowId: "wf-pg-1" })
    ).rejects.toThrow(UnauthorizedExecutionError);
  });
});
