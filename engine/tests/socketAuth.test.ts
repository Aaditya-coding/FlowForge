import type { Socket } from "socket.io";
import { describe, expect, it, vi } from "vitest";
import { socketAuthMiddleware } from "../src/socket/socketAuth";
import { MissingAuthContextError } from "../src/types/authContext";

interface MockSocket {
  handshake: { auth?: unknown };
  data: Record<string, unknown>;
  join: ReturnType<typeof vi.fn>;
}

function createMockSocket(auth?: unknown): MockSocket {
  return {
    handshake: { auth },
    data: {},
    join: vi.fn(),
  };
}

describe("B1 socketAuthMiddleware", () => {
  it("accepts a valid userId, attaches socket.data, and joins user room", () => {
    const mockSocket = createMockSocket({
      userId: "user-alice",
      email: "alice@flowforge.dev",
    });
    const next = vi.fn();

    socketAuthMiddleware(mockSocket as unknown as Socket, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
    expect(mockSocket.data.userId).toBe("user-alice");
    expect(mockSocket.data.email).toBe("alice@flowforge.dev");
    expect(mockSocket.join).toHaveBeenCalledWith("user:user-alice");
  });

  it("accepts a valid userId when email is omitted", () => {
    const mockSocket = createMockSocket({ userId: "42" });
    const next = vi.fn();

    socketAuthMiddleware(mockSocket as unknown as Socket, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
    expect(mockSocket.data.userId).toBe("42");
    expect(mockSocket.data.email).toBeUndefined();
    expect(mockSocket.join).toHaveBeenCalledWith("user:42");
  });

  it("rejects connection when handshake auth is missing", () => {
    const mockSocket = createMockSocket(undefined);
    const next = vi.fn();

    socketAuthMiddleware(mockSocket as unknown as Socket, next);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(MissingAuthContextError);
    expect(err).toMatchObject({ statusCode: 401 });
    expect(mockSocket.join).not.toHaveBeenCalled();
  });

  it("rejects connection when userId is empty or whitespace", () => {
    for (const userId of ["", "   "]) {
      const mockSocket = createMockSocket({ userId });
      const next = vi.fn();

      socketAuthMiddleware(mockSocket as unknown as Socket, next);

      expect(next).toHaveBeenCalledTimes(1);
      const err = next.mock.calls[0][0];
      expect(err).toBeInstanceOf(MissingAuthContextError);
      expect(err).toMatchObject({ statusCode: 401 });
      expect(mockSocket.join).not.toHaveBeenCalled();
    }
  });
});
