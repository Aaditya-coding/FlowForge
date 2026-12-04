const Redis = require('ioredis');

const streamDeps = {
  createSubscriber(redisUrl = process.env.REDIS_URL || 'redis://localhost:6379') {
    const isTls = String(redisUrl).startsWith('rediss://');
    const client = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      ...(isTls ? { tls: { rejectUnauthorized: false } } : {}),
      retryStrategy: (times) => (times > 3 ? null : Math.min(times * 250, 1500)),
    });
    client.on('error', () => {
      // Prevent unhandled Redis connection errors from crashing the SSE handler.
    });
    return client;
  },
};

function writeSseFrame(res, eventName, payload) {
  if (res.writableEnded) return;
  const safeEvent = String(eventName || 'message').replace(/[\r\n]/g, '');
  res.write(`event: ${safeEvent}\ndata: ${JSON.stringify(payload)}\n\n`);
}

function initSseHeaders(res) {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }
  res.write(': connected\n\n');
}

/**
 * Subscribes to Redis Pub/Sub execution channels and relays authorized events over SSE.
 */
async function subscribeAndRelayChannel({ req, res, channel, userId, closeOnComplete = true }) {
  initSseHeaders(res);

  const subscriber = streamDeps.createSubscriber();
  let closed = false;

  const cleanup = async () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    try {
      await subscriber.unsubscribe(channel);
    } catch {
      // Ignore cleanup unsubscribe errors.
    }
    try {
      await subscriber.quit();
    } catch {
      if (typeof subscriber.disconnect === 'function') {
        subscriber.disconnect();
      }
    }
    if (!res.writableEnded) {
      res.end();
    }
  };

  const heartbeat = setInterval(() => {
    if (!closed && !res.writableEnded) {
      res.write(': ping\n\n');
    }
  }, 15000);
  if (typeof heartbeat.unref === 'function') {
    heartbeat.unref();
  }

  req.on('close', () => {
    void cleanup();
  });

  subscriber.on('message', (incomingChannel, rawMessage) => {
    if (closed || incomingChannel !== channel) return;
    try {
      const parsed = JSON.parse(rawMessage);
      if (!parsed || typeof parsed !== 'object') return;
      if (parsed.ownerId !== undefined && String(parsed.ownerId) !== String(userId)) {
        return;
      }
      const eventName = parsed.event || 'message';
      writeSseFrame(res, eventName, parsed);
      if (closeOnComplete && eventName === 'execution:completed') {
        void cleanup();
      }
    } catch {
      // Ignore malformed Pub/Sub messages.
    }
  });

  try {
    if (typeof subscriber.connect === 'function' && subscriber.status === 'wait') {
      await subscriber.connect();
    }
    await subscriber.subscribe(channel);
  } catch (err) {
    if (!closed && !res.writableEnded) {
      writeSseFrame(res, 'stream:error', {
        message: err instanceof Error ? err.message : 'Unable to subscribe to execution stream.',
      });
    }
    await cleanup();
  }
}

module.exports = {
  streamDeps,
  writeSseFrame,
  initSseHeaders,
  subscribeAndRelayChannel,
};
