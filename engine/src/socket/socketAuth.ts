import type { Socket } from "socket.io";
import { MissingAuthContextError } from "../types/authContext";

export interface SocketAuthPayload {
  userId?: string;
  email?: string;
}

export function socketAuthMiddleware(
  socket: Socket,
  next: (err?: Error) => void
): void {
  const auth = (socket.handshake.auth ?? {}) as SocketAuthPayload;

  if (!auth.userId || !auth.userId.trim()) {
    return next(
      new MissingAuthContextError(
        "Socket connection rejected: missing authenticated userId."
      )
    );
  }

  socket.data.userId = auth.userId;
  socket.data.email = auth.email;
  socket.join(`user:${auth.userId}`);

  next();
}