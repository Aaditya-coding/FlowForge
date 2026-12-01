import { beforeEach, describe, expect, it } from "vitest";
import { WorkflowExecutionEngine } from "../src/executor/entrypoint";
import {
  InMemoryWorkflowRepository,
  OwnershipGuard,
} from "../src/guards/ownershipGuard";
import {
  ExecutionAuthContext,
  MissingAuthContextError,
  UnauthorizedExecutionError,
  WorkflowNotFoundError,
} from "../src/types/authContext";

describe("B1 OwnershipGuard & WorkflowExecutionEngine", () => {
  let engine: WorkflowExecutionEngine;

  beforeEach(() => {
    const repo = new InMemoryWorkflowRepository([
      { id: "wf-101", ownerId: "user-alice", name: "Daily Digest" },
      { id: "wf-102", ownerId: "user-bob", name: "Invoice Sync" },
    ]);
    const guard = new OwnershipGuard(repo);
    engine = new WorkflowExecutionEngine(guard);
  });

  it("allows the workflow owner to execute their workflow", async () => {
    const ctx: ExecutionAuthContext = {
      userId: "user-alice",
      workflowId: "wf-101",
      email: "alice@flowforge.dev",
    };

    const result = await engine.execute(ctx, { source: "manual" });

    expect(result.status).toBe("authorized");
    expect(result.workflowId).toBe("wf-101");
    expect(result.ownerId).toBe("user-alice");
    expect(result.triggerPayload).toEqual({ source: "manual" });
  });

  it("rejects execution when a different user requests another user's workflow", async () => {
    const ctx: ExecutionAuthContext = {
      userId: "user-bob",
      workflowId: "wf-101",
      email: "bob@flowforge.dev",
    };

    await expect(engine.execute(ctx)).rejects.toThrow(
      UnauthorizedExecutionError
    );
    await expect(engine.execute(ctx)).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("rejects execution when auth context is missing", async () => {
    await expect(engine.execute(null)).rejects.toThrow(MissingAuthContextError);
    await expect(engine.execute(undefined)).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it("rejects execution when userId is blank", async () => {
    const ctx: ExecutionAuthContext = { userId: "   ", workflowId: "wf-101" };

    await expect(engine.execute(ctx)).rejects.toThrow(MissingAuthContextError);
  });

  it("rejects execution when workflowId is blank", async () => {
    const ctx: ExecutionAuthContext = { userId: "user-alice", workflowId: "" };

    await expect(engine.execute(ctx)).rejects.toThrow(MissingAuthContextError);
  });

  it("throws WorkflowNotFoundError (404) when workflow does not exist", async () => {
    const ctx: ExecutionAuthContext = {
      userId: "user-alice",
      workflowId: "wf-999",
    };

    await expect(engine.execute(ctx)).rejects.toThrow(WorkflowNotFoundError);
    await expect(engine.execute(ctx)).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});