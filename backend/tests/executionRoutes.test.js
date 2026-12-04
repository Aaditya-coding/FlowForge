const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { randomUUID } = require('node:crypto');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'flowforge_test_secret';
process.env.ENGINE_INTERNAL_SECRET =
  process.env.ENGINE_INTERNAL_SECRET || 'flowforge_test_internal_secret';

const db = require('../config/db');
const { executionQueueClient } = require('../config/queue');
const app = require('../server');
const { generateToken } = require('../utils/tokenHelper');

function createInMemoryExecutionDb() {
  const workflows = [];
  const executions = [];
  const steps = [];
  const webhookEvents = [];

  return {
    workflows,
    executions,
    steps,
    webhookEvents,
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();

      if (normalized.includes('FROM workflows WHERE id = $1')) {
        const [id] = params;
        const found = workflows.find((w) => w.id === id);
        return { rows: found ? [{ ...found }] : [] };
      }

      if (normalized.startsWith('INSERT INTO executions')) {
        const [workflowId, userId, triggerType, triggerPayloadJson] = params;
        const now = new Date();
        const row = {
          id: randomUUID(),
          workflow_id: workflowId,
          user_id: userId,
          status: 'running',
          trigger_type: triggerType,
          trigger_payload: JSON.parse(triggerPayloadJson),
          output: null,
          error: null,
          duration_ms: 0,
          started_at: now,
          completed_at: null,
        };
        executions.push(row);
        return { rows: [{ ...row }] };
      }

      if (normalized.startsWith('UPDATE executions SET status = \'failed\'')) {
        const [error, id] = params;
        const row = executions.find((e) => e.id === id);
        if (!row) return { rows: [] };
        row.status = 'failed';
        row.error = error;
        row.completed_at = new Date();
        return { rows: [{ ...row }] };
      }

      if (normalized.startsWith('UPDATE executions SET status = $1')) {
        const [status, outputJson, error, durationMs, completedAt, id] = params;
        const row = executions.find((e) => e.id === id);
        if (!row) return { rows: [] };
        row.status = status;
        row.output = outputJson ? JSON.parse(outputJson) : null;
        row.error = error;
        row.duration_ms = durationMs;
        row.completed_at = completedAt ? new Date(completedAt) : new Date();
        return { rows: [{ ...row }] };
      }

      if (normalized.includes('FROM executions WHERE workflow_id = $1 AND user_id = $2')) {
        const [workflowId, userId] = params;
        const filtered = executions
          .filter((e) => e.workflow_id === workflowId && String(e.user_id) === String(userId))
          .sort((a, b) => b.started_at.getTime() - a.started_at.getTime());
        return { rows: filtered.map((r) => ({ ...r })) };
      }

      if (normalized.includes('FROM executions WHERE user_id = $1 AND workflow_id = $2')) {
        const [userId, workflowId] = params;
        const filtered = executions
          .filter((e) => String(e.user_id) === String(userId) && e.workflow_id === workflowId)
          .sort((a, b) => b.started_at.getTime() - a.started_at.getTime());
        return { rows: filtered.map((r) => ({ ...r })) };
      }

      if (normalized.includes('FROM executions WHERE user_id = $1 ORDER BY')) {
        const [userId] = params;
        const filtered = executions
          .filter((e) => String(e.user_id) === String(userId))
          .sort((a, b) => b.started_at.getTime() - a.started_at.getTime());
        return { rows: filtered.map((r) => ({ ...r })) };
      }

      if (normalized.startsWith('SELECT id FROM executions WHERE id = $1')) {
        const [id] = params;
        const found = executions.find((e) => e.id === id);
        return { rows: found ? [{ id: found.id }] : [] };
      }

      if (normalized.includes('FROM executions WHERE id = $1')) {
        const [id] = params;
        const found = executions.find((e) => e.id === id);
        return { rows: found ? [{ ...found }] : [] };
      }

      if (normalized.startsWith('INSERT INTO execution_steps')) {
        const [
          executionId,
          nodeId,
          status,
          inputJson,
          outputJson,
          error,
          duration,
          retryCount,
          startedAt,
          completedAt,
        ] = params;
        const existingIndex = steps.findIndex(
          (s) => s.execution_id === executionId && s.node_id === nodeId
        );
        const existing = existingIndex >= 0 ? steps[existingIndex] : null;
        const record = {
          id: existing ? existing.id : randomUUID(),
          execution_id: executionId,
          node_id: nodeId,
          status,
          input: inputJson ? JSON.parse(inputJson) : existing ? existing.input : null,
          output: outputJson ? JSON.parse(outputJson) : existing ? existing.output : null,
          error,
          duration,
          retry_count: retryCount,
          started_at: existing
            ? existing.started_at
            : startedAt
              ? new Date(startedAt)
              : new Date(),
          completed_at: completedAt
            ? new Date(completedAt)
            : existing
              ? existing.completed_at
              : null,
        };
        if (existingIndex >= 0) steps[existingIndex] = record;
        else steps.push(record);
        return { rows: [{ ...record }] };
      }

      if (normalized.includes('FROM execution_steps WHERE execution_id = ANY($1::uuid[])')) {
        const [ids] = params;
        const idSet = new Set(ids);
        return {
          rows: steps.filter((s) => idSet.has(s.execution_id)).map((s) => ({ ...s })),
        };
      }

      if (normalized.includes('FROM execution_steps WHERE execution_id = $1')) {
        const [id] = params;
        return {
          rows: steps.filter((s) => s.execution_id === id).map((s) => ({ ...s })),
        };
      }

      if (normalized.startsWith('INSERT INTO webhook_events')) {
        const [workflowId, userId, method, statusCode, executionId, payloadJson] = params;
        const row = {
          id: randomUUID(),
          workflow_id: workflowId,
          user_id: userId,
          method,
          status_code: statusCode,
          execution_id: executionId,
          payload: JSON.parse(payloadJson),
          received_at: new Date(),
        };
        webhookEvents.push(row);
        return { rows: [{ ...row }] };
      }

      throw new Error(`Unexpected SQL in execution test: ${normalized}`);
    },
  };
}

async function request(baseUrl, path, { method = 'GET', token, headers = {}, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  return { status: res.status, data };
}

test('B4-B7 Registry, Webhook Inbound, Execution Enqueue, and History APIs', async (t) => {
  const originalQuery = db.query;
  const originalEnqueue = executionQueueClient.enqueueExecution;
  const mockDb = createInMemoryExecutionDb();
  const queuedJobs = [];
  let queueShouldFail = false;

  db.query = mockDb.query.bind(mockDb);
  executionQueueClient.enqueueExecution = async (jobData) => {
    if (queueShouldFail) throw new Error('Redis offline');
    queuedJobs.push(jobData);
    return { id: jobData.executionId };
  };

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(async () => {
    db.query = originalQuery;
    executionQueueClient.enqueueExecution = originalEnqueue;
    await new Promise((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  });

  const user1Token = generateToken({ id: 1, name: 'Pawni', email: 'pawni@test.com' });
  const user2Token = generateToken({ id: 2, name: 'Other', email: 'other@test.com' });

  const wfId = randomUUID();
  const pausedWfId = randomUUID();
  mockDb.workflows.push(
    {
      id: wfId,
      user_id: 1,
      name: 'Webhook Alert Flow',
      description: 'Processes inbound orders',
      status: 'active',
      trigger_type: 'Webhook',
      schedule: 'Trigger controlled',
      error_handling: 'Stop and notify',
      nodes: [
        {
          id: 't1',
          type: 'trigger',
          label: 'Webhook',
          position: { x: 40, y: 120 },
          config: { path: '/orders', secret: 'hook_secret_123' },
        },
        {
          id: 'a1',
          type: 'action',
          label: 'Slack message',
          position: { x: 300, y: 120 },
          config: { channel: '#alerts' },
        },
      ],
      edges: [{ id: 'e1', source: 't1', target: 'a1' }],
      created_at: new Date(),
      updated_at: new Date(),
    },
    {
      id: pausedWfId,
      user_id: 1,
      name: 'Paused Flow',
      description: '',
      status: 'paused',
      trigger_type: 'Webhook',
      schedule: 'Trigger controlled',
      error_handling: 'Stop and notify',
      nodes: [
        {
          id: 't1',
          type: 'trigger',
          label: 'Webhook',
          position: { x: 40, y: 120 },
          config: { path: '/paused' },
        },
      ],
      edges: [],
      created_at: new Date(),
      updated_at: new Date(),
    }
  );

  await t.test('exposes B4 trigger and action registries', async () => {
    const triggersRes = await request(baseUrl, '/triggers');
    assert.equal(triggersRes.status, 200);
    assert.deepEqual(
      triggersRes.data.triggers.map((item) => item.type),
      ['manual', 'webhook', 'schedule']
    );

    const actionsRes = await request(baseUrl, '/actions');
    assert.equal(actionsRes.status, 200);
    assert.ok(actionsRes.data.actions.some((item) => item.type === 'api'));
    assert.ok(actionsRes.data.actions.some((item) => item.type === 'email'));

    const combinedRes = await request(baseUrl, '/registry');
    assert.equal(combinedRes.status, 200);
    assert.ok(Array.isArray(combinedRes.data.conditionOperators));
  });

  await t.test('enqueues BullMQ execution on POST /workflows/:id/execute and handles failures', async () => {
    const unauth = await request(baseUrl, `/workflows/${wfId}/execute`, { method: 'POST' });
    assert.equal(unauth.status, 401);

    const forbidden = await request(baseUrl, `/workflows/${wfId}/execute`, {
      method: 'POST',
      token: user2Token,
    });
    assert.equal(forbidden.status, 403);

    const started = await request(baseUrl, `/workflows/${wfId}/execute`, {
      method: 'POST',
      token: user1Token,
      body: { triggerType: 'manual', payload: { orderId: 42 } },
    });
    assert.equal(started.status, 202);
    assert.equal(started.data.status, 'running');
    assert.equal(started.data.triggerType, 'manual');
    assert.equal(queuedJobs.length, 1);
    assert.equal(queuedJobs[0].executionId, started.data.id);
    assert.deepEqual(queuedJobs[0].triggerPayload, { orderId: 42 });

    queueShouldFail = true;
    const queueErr = await request(baseUrl, `/workflows/${wfId}/execute`, {
      method: 'POST',
      token: user1Token,
    });
    assert.equal(queueErr.status, 503);
    queueShouldFail = false;
  });

  await t.test('accepts inbound B4 webhooks and enforces secret & paused guards', async () => {
    const paused = await request(baseUrl, `/webhooks/${pausedWfId}`, {
      method: 'POST',
      body: { event: 'test' },
    });
    assert.equal(paused.status, 409);

    const badSecret = await request(baseUrl, `/webhooks/${wfId}`, {
      method: 'POST',
      body: { event: 'order.created' },
    });
    assert.equal(badSecret.status, 401);

    const ok = await request(baseUrl, `/webhooks/${wfId}`, {
      method: 'POST',
      headers: { 'x-webhook-secret': 'hook_secret_123' },
      body: { event: 'order.created', amount: 250 },
    });
    assert.equal(ok.status, 202);
    assert.equal(ok.data.triggerType, 'webhook');
    assert.equal(queuedJobs.at(-1).triggerType, 'webhook');
  });

  await t.test('records engine step logs, completes execution, and enforces history ownership', async () => {
    const execId = queuedJobs[0].executionId;

    const badInternal = await request(baseUrl, `/internal/executions/${execId}/steps`, {
      method: 'POST',
      headers: { 'x-engine-secret': 'wrong_secret' },
      body: { nodeId: 't1', status: 'success' },
    });
    assert.equal(badInternal.status, 401);

    const stepRes = await request(baseUrl, `/internal/executions/${execId}/steps`, {
      method: 'POST',
      headers: { 'x-engine-secret': process.env.ENGINE_INTERNAL_SECRET },
      body: {
        nodeId: 't1',
        status: 'success',
        input: { orderId: 42 },
        output: { triggeredBy: 'manual', orderId: 42 },
        duration: 12,
      },
    });
    assert.equal(stepRes.status, 200);
    assert.equal(stepRes.data.nodeId, 't1');

    const completeRes = await request(baseUrl, `/internal/executions/${execId}/complete`, {
      method: 'PATCH',
      headers: { 'x-engine-secret': process.env.ENGINE_INTERNAL_SECRET },
      body: {
        status: 'success',
        durationMs: 48,
        output: { a1: { delivered: true } },
        steps: [
          {
            nodeId: 'a1',
            status: 'success',
            input: { triggeredBy: 'manual' },
            output: { delivered: true },
            duration: 36,
          },
        ],
      },
    });
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.data.status, 'success');
    assert.equal(completeRes.data.steps.length, 2);

    const wfExecs = await request(baseUrl, `/workflows/${wfId}/executions`, {
      token: user1Token,
    });
    assert.equal(wfExecs.status, 200);
    assert.ok(wfExecs.data.some((row) => row.id === execId && row.status === 'success'));

    const stepsList = await request(baseUrl, `/executions/${execId}/steps`, {
      token: user1Token,
    });
    assert.equal(stepsList.status, 200);
    assert.deepEqual(
      stepsList.data.map((s) => s.nodeId),
      ['t1', 'a1']
    );

    const forbiddenHistory = await request(baseUrl, `/executions/${execId}/steps`, {
      token: user2Token,
    });
    assert.equal(forbiddenHistory.status, 403);
  });
});
