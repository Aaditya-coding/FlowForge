import { Worker, type ConnectionOptions } from "bullmq";
import {
  RedisPubSubExecutionEventEmitter,
  type ExecutionEventEmitter,
} from "../events/executionEvents";
import {
  HttpBackendReporter,
  runWorkflowDag,
  type ExecutionReporter,
  type WorkflowExecutionJob,
} from "../executor/dagRunner";

export const EXECUTION_QUEUE_NAME = "flowforge-workflow-executions";

export function parseRedisConnection(
  redisUrl = process.env.REDIS_URL || "redis://localhost:6379"
): ConnectionOptions {
  try {
    const parsed = new URL(redisUrl);
    const dbSegment = parsed.pathname ? Number(parsed.pathname.slice(1)) : 0;
    const isTls = parsed.protocol === "rediss:";
    return {
      host: parsed.hostname || "localhost",
      port: Number(parsed.port || 6379),
      ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
      ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
      ...(Number.isInteger(dbSegment) && dbSegment > 0 ? { db: dbSegment } : {}),
      ...(isTls ? { tls: { rejectUnauthorized: false } } : {}),
      maxRetriesPerRequest: null,
    };
  } catch {
    return { host: "localhost", port: 6379, maxRetriesPerRequest: null };
  }
}

export interface ExecutionWorkerOptions {
  redisUrl?: string;
  reporter?: ExecutionReporter;
  eventEmitter?: ExecutionEventEmitter;
}

/**
 * Processes queued BullMQ execution jobs by running the DAG and reporting step/final state.
 */
export async function processExecutionJob(
  jobData: WorkflowExecutionJob,
  reporter: ExecutionReporter = new HttpBackendReporter(),
  eventEmitter?: ExecutionEventEmitter
) {
  try {
    return await runWorkflowDag(jobData, {
      reporter,
      eventEmitter,
      actionOptions: { useBackendConnector: true },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Execution engine failed.";
    await reporter.reportCompletion(jobData.executionId, {
      executionId: jobData.executionId,
      workflowId: jobData.workflowId,
      status: "failed",
      durationMs: 0,
      output: {},
      error: message,
      completedAt: new Date().toISOString(),
      steps: [],
    });
    throw err;
  }
}

/**
 * Starts the BullMQ Worker listening on `flowforge-workflow-executions`.
 */
export function startExecutionWorker(options: ExecutionWorkerOptions = {}): Worker<WorkflowExecutionJob> {
  const reporter = options.reporter ?? new HttpBackendReporter();
  const eventEmitter =
    options.eventEmitter ?? new RedisPubSubExecutionEventEmitter(options.redisUrl);

  const worker = new Worker<WorkflowExecutionJob>(
    EXECUTION_QUEUE_NAME,
    async (job) => processExecutionJob(job.data, reporter, eventEmitter),
    {
      connection: parseRedisConnection(options.redisUrl),
      concurrency: 4,
    }
  );

  worker.on("completed", (job) => {
    console.log(`[engine] Execution ${job.data.executionId} completed`);
  });

  worker.on("failed", (job, err) => {
    console.error(`[engine] Execution ${job?.data?.executionId ?? job?.id} failed:`, err.message);
  });

  worker.on("closed", () => {
    void eventEmitter.close?.();
  });

  return worker;
}
