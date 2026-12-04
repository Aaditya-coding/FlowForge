const { Queue } = require('bullmq');

const EXECUTION_QUEUE_NAME = 'flowforge-workflow-executions';

let cachedQueue = null;

function parseRedisConnection(redisUrl = process.env.REDIS_URL || 'redis://localhost:6379') {
  try {
    const parsed = new URL(redisUrl);
    const dbSegment = parsed.pathname ? Number(parsed.pathname.slice(1)) : 0;
    return {
      host: parsed.hostname || 'localhost',
      port: Number(parsed.port || 6379),
      ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
      ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
      ...(Number.isInteger(dbSegment) && dbSegment > 0 ? { db: dbSegment } : {}),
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
  }
  return cachedQueue;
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

module.exports = {
  EXECUTION_QUEUE_NAME,
  parseRedisConnection,
  executionQueueClient,
};
