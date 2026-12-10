import Redis from "ioredis";

export type ExecutionMonitorEventName =
  | "node:started"
  | "node:completed"
  | "node:failed"
  | "node:retrying"
  | "node:skipped"
  | "node:recovering"
  | "node:recovered"
  | "agent:decision"
  | "agent:message"
  | "agent:deadlock"
  | "execution:completed";

export interface ExecutionMonitorEvent {
  event: ExecutionMonitorEventName;
  executionId: string;
  workflowId: string;
  ownerId: string;
  nodeId?: string;
  timestamp: string;
  attempt?: number;
  maxAttempts?: number;
  nextDelayMs?: number;
  durationMs?: number;
  status?: string;
  input?: unknown;
  output?: unknown;
  error?: string;
  toolChosen?: string;
  reasoning?: string;
  blockedByConstraint?: string;
  senderAgentId?: string;
  receiverAgentId?: string;
  task?: string;
  recoveryAction?: string;
  diagnosis?: string;
}

export interface ExecutionEventEmitter {
  emit(event: ExecutionMonitorEvent): Promise<void>;
  close?(): Promise<void>;
}

/**
 * In-memory collector useful for testing real-time monitoring emissions.
 */
export class InMemoryExecutionEventEmitter implements ExecutionEventEmitter {
  public readonly events: ExecutionMonitorEvent[] = [];

  async emit(event: ExecutionMonitorEvent): Promise<void> {
    this.events.push(event);
  }
}

/**
 * Publishes step and completion events over Redis Pub/Sub channels so Backend WebSocket/SSE relays can subscribe.
 */
export class RedisPubSubExecutionEventEmitter implements ExecutionEventEmitter {
  private readonly redis: Redis;

  constructor(redisUrl = process.env.REDIS_URL || "redis://localhost:6379") {
    const isTls = String(redisUrl).startsWith("rediss://");
    this.redis = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      ...(isTls ? { tls: { rejectUnauthorized: false } } : {}),
    });
    this.redis.on("error", () => {
      // Errors are handled per-publish so telemetry outages do not crash execution runs.
    });
  }

  async emit(event: ExecutionMonitorEvent): Promise<void> {
    const payload = JSON.stringify(event);
    try {
      await Promise.all([
        this.redis.publish(`flowforge:execution:${event.executionId}`, payload),
        this.redis.publish(`flowforge:user:${event.ownerId}:executions`, payload),
      ]);
    } catch {
      // Telemetry failures must not abort workflow step progression.
    }
  }

  async close(): Promise<void> {
    try {
      await this.redis.quit();
    } catch {
      this.redis.disconnect();
    }
  }
}

/**
 * Fans out execution monitoring events safely across multiple emitters.
 */
export class CompositeExecutionEventEmitter implements ExecutionEventEmitter {
  constructor(private readonly emitters: ExecutionEventEmitter[]) {}

  async emit(event: ExecutionMonitorEvent): Promise<void> {
    await Promise.all(
      this.emitters.map(async (emitter) => {
        try {
          await emitter.emit(event);
        } catch {
          // Swallow individual emitter errors cleanly.
        }
      })
    );
  }

  async close(): Promise<void> {
    await Promise.all(this.emitters.map((emitter) => emitter.close?.()));
  }
}
