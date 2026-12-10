const { Queue, Worker } = require('bullmq');

const EXECUTION_QUEUE_NAME = 'flowforge-workflow-executions';
const SCHEDULER_QUEUE_NAME = 'flowforge-workflow-schedules';

let cachedQueue = null;
let cachedSchedulerQueue = null;
let cachedSchedulerWorker = null;

function parseRedisConnection(redisUrl = process.env.REDIS_URL || 'redis://localhost:6379') {
  try {
    const parsed = new URL(redisUrl);
    const dbSegment = parsed.pathname ? Number(parsed.pathname.slice(1)) : 0;
    const isTls = parsed.protocol === 'rediss:';
    return {
      host: parsed.hostname || 'localhost',
      port: Number(parsed.port || 6379),
      ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
      ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
      ...(Number.isInteger(dbSegment) && dbSegment > 0 ? { db: dbSegment } : {}),
      ...(isTls ? { tls: { rejectUnauthorized: false } } : {}),
      maxRetriesPerRequest: null,
    };
  } catch {
    return { host: 'localhost', port: 6379, maxRetriesPerRequest: null };
  }
}

function getExecutionQueue() {
  if (!cachedQueue) {
    cachedQueue = new Queue(EXECUTION_QUEUE_NAME, {
      connection: parseRedisConnection(),
    });
    cachedQueue.on('error', () => {
      // Errors are surfaced by enqueue callers when Redis is offline.
    });
  }
  return cachedQueue;
}

function getSchedulerQueue() {
  if (!cachedSchedulerQueue) {
    cachedSchedulerQueue = new Queue(SCHEDULER_QUEUE_NAME, {
      connection: {
        ...parseRedisConnection(),
        enableOfflineQueue: false,
        connectTimeout: 2000,
        retryStrategy: (times) => (times > 2 ? null : Math.min(times * 200, 1000)),
      },
    });
    cachedSchedulerQueue.on('error', () => {
      // Prevent unhandled error events when Redis is unavailable during local unit tests.
    });
  }
  return cachedSchedulerQueue;
}

const executionQueueClient = {
  async enqueueExecution(jobData) {
    const queue = getExecutionQueue();
    const job = await queue.add('execute-workflow', jobData, {
      jobId: jobData.executionId,
      removeOnComplete: 100,
      removeOnFail: 100,
    });
    return job;
  },

  async close() {
    if (cachedQueue) {
      await cachedQueue.close();
      cachedQueue = null;
    }
  },
};

const getSchedulerId = (workflowId) => `schedule:${workflowId}`;

const scheduleQueueClient = {
  /**
   * Registers, updates, or removes a BullMQ repeatable cron job for a workflow.
   * Uses `{ repeat: { pattern: cron, tz: timezone } }` semantics via BullMQ JobScheduler.
   */
  async syncWorkflowSchedule({ workflowId, userId, cron, timezone = 'UTC', enabled = true, status = 'draft' }) {
    const schedulerId = getSchedulerId(workflowId);
    const shouldBeActive = Boolean(enabled) && status === 'active' && Boolean(cron);

    if (!shouldBeActive) {
      return this.removeWorkflowSchedule(workflowId);
    }

    const queue = getSchedulerQueue();
    const repeat = { pattern: cron, tz: timezone || 'UTC' };

    if (typeof queue.upsertJobScheduler === 'function') {
      await queue.upsertJobScheduler(schedulerId, repeat, {
        name: 'scheduled-workflow',
        data: {
          workflowId,
          userId: String(userId),
          triggerType: 'scheduled',
        },
        opts: {
          removeOnComplete: 50,
          removeOnFail: 50,
        },
      });
    } else {
      await queue.add(
        'scheduled-workflow',
        { workflowId, userId: String(userId), triggerType: 'scheduled' },
        { jobId: schedulerId, repeat }
      );
    }

    return { active: true, schedulerId, repeat };
  },

  async removeWorkflowSchedule(workflowId) {
    const schedulerId = getSchedulerId(workflowId);
    try {
      const queue = getSchedulerQueue();
      if (typeof queue.removeJobScheduler === 'function') {
        await queue.removeJobScheduler(schedulerId);
      }
      return { active: false, schedulerId };
    } catch {
      return { active: false, schedulerId, skipped: true };
    }
  },

  startScheduleWorker(onTrigger) {
    if (cachedSchedulerWorker) return cachedSchedulerWorker;

    cachedSchedulerWorker = new Worker(
      SCHEDULER_QUEUE_NAME,
      async (job) => {
        if (typeof onTrigger === 'function') {
          await onTrigger(job.data);
        }
      },
      {
        connection: parseRedisConnection(),
        concurrency: 2,
      }
    );

    cachedSchedulerWorker.on('error', (err) => {
      const detail =
        err?.message ||
        (Array.isArray(err?.errors) ? err.errors.map((e) => e.message).join('; ') : '') ||
        String(err);
      console.error('[scheduler-worker] error:', detail);
    });

    return cachedSchedulerWorker;
  },

  async close() {
    if (cachedSchedulerWorker) {
      await cachedSchedulerWorker.close();
      cachedSchedulerWorker = null;
    }
    if (cachedSchedulerQueue) {
      await cachedSchedulerQueue.close();
      cachedSchedulerQueue = null;
    }
  },
};

module.exports = {
  EXECUTION_QUEUE_NAME,
  SCHEDULER_QUEUE_NAME,
  parseRedisConnection,
  executionQueueClient,
  scheduleQueueClient,
};
