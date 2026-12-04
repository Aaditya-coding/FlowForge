const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { EventEmitter } = require('node:events');
const { randomUUID } = require('node:crypto');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'flowforge_test_secret';
process.env.ENGINE_INTERNAL_SECRET =
  process.env.ENGINE_INTERNAL_SECRET || 'flowforge_test_internal_secret';

const db = require('../config/db');
const { executionQueueClient, scheduleQueueClient } = require('../config/queue');
const { connectorDeps, resetConnectorRateLimiter } = require('../controllers/apiConnectorController');
const { templateAiBridge } = require('../controllers/templateController');
const { handleScheduledTick } = require('../controllers/scheduleController');
const { streamDeps } = require('../utils/executionStream');
const { decryptPayload } = require('../utils/cryptoHelper');
const app = require('../server');
const { generateToken } = require('../utils/tokenHelper');

function createInMemoryASeriesDb() {
  const workflows = [];
  const executions = [];
  const steps = [];
  const credentials = [];
  const schedules = [];
  const webhookEvents = [];
  const templates = [
    {
      id: '10000000-0000-4000-8000-000000000001',
      user_id: null,
      name: 'Support request triage',
      description: 'Classify urgency and route each request to the right queue.',
      category: 'Support',
      phase: 3,
      trigger_type: 'Inbound webhook',
      node_count: 5,
      tags: ['AI', 'Routing', 'SLA'],
      steps: [
        { label: 'Receive request', type: 'trigger' },
        { label: 'Classify urgency', type: 'agent' },
        { label: 'Urgent?', type: 'condition' },
        { label: 'Alert support', type: 'action' },
        { label: 'Log request', type: 'action' },
      ],
      connections: ['Support form', 'Team messaging'],
      definition: null,
      is_public: true,
      created_at: new Date(),
    },
    {
      id: '10000000-0000-4000-8000-000000000008',
      user_id: null,
      name: 'API health monitor',
      description: 'Check an endpoint and alert the team when reliability drops.',
      category: 'Developers',
      phase: 2,
      trigger_type: 'Schedule',
      node_count: 4,
      tags: ['API', 'Monitoring', 'Retry'],
      steps: [
        { label: 'Every five minutes', type: 'trigger' },
        { label: 'Check endpoint', type: 'api' },
        { label: 'Healthy?', type: 'condition' },
        { label: 'Alert developers', type: 'action' },
      ],
      connections: ['HTTP endpoint', 'Team messaging'],
      definition: null,
      is_public: true,
      created_at: new Date(),
    },
  ];

  return {
    workflows,
    executions,
    steps,
    credentials,
    schedules,
    webhookEvents,
    templates,
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();

      // --- WORKFLOWS ---
      if (normalized.startsWith('SELECT id, name, trigger_type, status, nodes FROM workflows WHERE user_id = $1')) {
        const [userId] = params;
        return {
          rows: workflows
            .filter((w) => String(w.user_id) === String(userId))
            .map((w) => ({ ...w })),
        };
      }

      if (normalized.startsWith('SELECT') && normalized.includes('FROM workflows WHERE user_id = $1')) {
        const [userId] = params;
        return {
          rows: workflows
            .filter((w) => String(w.user_id) === String(userId))
            .sort((a, b) => b.updated_at.getTime() - a.updated_at.getTime())
            .map((w) => ({ ...w })),
        };
      }

      if (normalized.startsWith('SELECT') && normalized.includes('FROM workflows WHERE id = $1')) {
        const [id] = params;
        const found = workflows.find((w) => w.id === id);
        return { rows: found ? [{ ...found }] : [] };
      }

      if (normalized.startsWith('INSERT INTO workflows')) {
        if (normalized.includes("VALUES ($1, $2, $3, 'draft'")) {
          // Template clone or duplicate
          if (params.length === 8) {
            const [userId, name, description, triggerType, schedule, errorHandling, nodesJson, edgesJson] =
              params;
            const now = new Date();
            const row = {
              id: randomUUID(),
              user_id: userId,
              name,
              description,
              status: 'draft',
              trigger_type: triggerType,
              schedule,
              error_handling: errorHandling,
              nodes: JSON.parse(nodesJson),
              edges: JSON.parse(edgesJson),
              created_at: now,
              updated_at: now,
            };
            workflows.push(row);
            return { rows: [{ ...row }] };
          }
          const [userId, name, description, triggerType, nodesJson, edgesJson] = params;
          const now = new Date();
          const row = {
            id: randomUUID(),
            user_id: userId,
            name,
            description,
            status: 'draft',
            trigger_type: triggerType,
            schedule: 'Trigger controlled',
            error_handling: 'Stop and notify',
            nodes: JSON.parse(nodesJson),
            edges: JSON.parse(edgesJson),
            created_at: now,
            updated_at: now,
          };
          workflows.push(row);
          return { rows: [{ ...row }] };
        }

        const [
          userId,
          name,
          description,
          status,
          triggerType,
          schedule,
          errorHandling,
          nodesJson,
          edgesJson,
        ] = params;
        const now = new Date();
        const row = {
          id: randomUUID(),
          user_id: userId,
          name,
          description,
          status,
          trigger_type: triggerType,
          schedule,
          error_handling: errorHandling,
          nodes: JSON.parse(nodesJson),
          edges: JSON.parse(edgesJson),
          created_at: now,
          updated_at: now,
        };
        workflows.push(row);
        return { rows: [{ ...row }] };
      }

      if (normalized.startsWith('UPDATE workflows SET status = $1')) {
        const [status, id, userId] = params;
        const wf = workflows.find((w) => w.id === id && String(w.user_id) === String(userId));
        if (!wf) return { rows: [] };
        wf.status = status;
        wf.updated_at = new Date();
        return { rows: [{ ...wf }] };
      }

      if (normalized.startsWith("UPDATE workflows SET trigger_type = 'Schedule'")) {
        const [schedule, id, userId] = params;
        const wf = workflows.find((w) => w.id === id && String(w.user_id) === String(userId));
        if (!wf) return { rows: [] };
        wf.trigger_type = 'Schedule';
        wf.schedule = schedule;
        wf.updated_at = new Date();
        return { rows: [{ ...wf }] };
      }

      if (normalized.startsWith('UPDATE workflows SET name = $1')) {
        const [name, description, status, triggerType, schedule, errorHandling, nodesJson, edgesJson, id, userId] =
          params;
        const wf = workflows.find((w) => w.id === id && String(w.user_id) === String(userId));
        if (!wf) return { rows: [] };
        Object.assign(wf, {
          name,
          description,
          status,
          trigger_type: triggerType,
          schedule,
          error_handling: errorHandling,
          nodes: JSON.parse(nodesJson),
          edges: JSON.parse(edgesJson),
          updated_at: new Date(),
        });
        return { rows: [{ ...wf }] };
      }

      if (normalized.startsWith('DELETE FROM workflows')) {
        const [id, userId] = params;
        const idx = workflows.findIndex((w) => w.id === id && String(w.user_id) === String(userId));
        if (idx >= 0) {
          workflows.splice(idx, 1);
          for (let i = executions.length - 1; i >= 0; i -= 1) {
            if (executions[i].workflow_id === id) executions.splice(i, 1);
          }
          for (let i = schedules.length - 1; i >= 0; i -= 1) {
            if (schedules[i].workflow_id === id) schedules.splice(i, 1);
          }
          for (let i = webhookEvents.length - 1; i >= 0; i -= 1) {
            if (webhookEvents[i].workflow_id === id) webhookEvents.splice(i, 1);
          }
        }
        return { rows: [] };
      }

      // --- CREDENTIALS ---
      if (normalized.startsWith('SELECT') && normalized.includes('FROM credentials WHERE user_id = $1')) {
        const [userId] = params;
        return {
          rows: credentials
            .filter((c) => String(c.user_id) === String(userId))
            .map((c) => ({ ...c })),
        };
      }

      if (normalized.startsWith('SELECT') && normalized.includes('FROM credentials WHERE id = $1')) {
        const [id] = params;
        const found = credentials.find((c) => c.id === id);
        return { rows: found ? [{ ...found }] : [] };
      }

      if (normalized.startsWith('INSERT INTO credentials')) {
        const [userId, name, authType, encryptedPayload] = params;
        const row = {
          id: randomUUID(),
          user_id: userId,
          name,
          auth_type: authType,
          encrypted_payload: encryptedPayload,
          created_at: new Date(),
        };
        credentials.push(row);
        return { rows: [{ ...row }] };
      }

      if (normalized.startsWith('UPDATE credentials')) {
        const [name, authType, encryptedPayload, id, userId] = params;
        const row = credentials.find((c) => c.id === id && String(c.user_id) === String(userId));
        if (!row) return { rows: [] };
        row.name = name;
        row.auth_type = authType;
        row.encrypted_payload = encryptedPayload;
        return { rows: [{ ...row }] };
      }

      if (normalized.startsWith('DELETE FROM credentials')) {
        const [id, userId] = params;
        const idx = credentials.findIndex((c) => c.id === id && String(c.user_id) === String(userId));
        if (idx >= 0) credentials.splice(idx, 1);
        return { rows: [] };
      }

      // --- SCHEDULES ---
      if (normalized.startsWith('INSERT INTO schedules')) {
        const [workflowId, userId, cron, timezone, enabled, nextRunAt] = params;
        const existing = schedules.find((s) => s.workflow_id === workflowId);
        const now = new Date();
        if (existing) {
          Object.assign(existing, {
            cron,
            timezone,
            enabled,
            next_run_at: nextRunAt,
            updated_at: now,
          });
          return { rows: [{ ...existing }] };
        }
        const row = {
          id: randomUUID(),
          workflow_id: workflowId,
          user_id: userId,
          cron,
          timezone,
          enabled,
          next_run_at: nextRunAt,
          last_run_at: null,
          created_at: now,
          updated_at: now,
        };
        schedules.push(row);
        return { rows: [{ ...row }] };
      }

      if (normalized.startsWith('SELECT') && normalized.includes('FROM schedules WHERE workflow_id = $1 AND user_id = $2')) {
        const [workflowId, userId] = params;
        const found = schedules.find(
          (s) => s.workflow_id === workflowId && String(s.user_id) === String(userId)
        );
        return { rows: found ? [{ ...found }] : [] };
      }

      if (normalized.startsWith('SELECT') && normalized.includes('FROM schedules WHERE workflow_id = $1')) {
        const [workflowId] = params;
        const found = schedules.find((s) => s.workflow_id === workflowId);
        return { rows: found ? [{ ...found }] : [] };
      }

      if (normalized.startsWith('SELECT') && normalized.includes('FROM schedules WHERE user_id = $1')) {
        const [userId] = params;
        return {
          rows: schedules.filter((s) => String(s.user_id) === String(userId)).map((s) => ({ ...s })),
        };
      }

      if (normalized.startsWith('SELECT') && normalized.includes('FROM schedules WHERE id = $1')) {
        const [id] = params;
        const found = schedules.find((s) => s.id === id);
        return { rows: found ? [{ ...found }] : [] };
      }

      if (normalized.startsWith('UPDATE schedules SET last_run_at = NOW()')) {
        const [nextRunAt, id] = params;
        const row = schedules.find((s) => s.id === id);
        if (row) {
          row.last_run_at = new Date();
          row.next_run_at = nextRunAt;
          row.updated_at = new Date();
        }
        return { rows: row ? [{ ...row }] : [] };
      }

      if (normalized.startsWith('UPDATE schedules SET next_run_at = $1')) {
        const [nextRunAt, id] = params;
        const row = schedules.find((s) => s.id === id);
        if (row) {
          row.next_run_at = nextRunAt;
          row.updated_at = new Date();
        }
        return { rows: row ? [{ ...row }] : [] };
      }

      if (normalized.startsWith('DELETE FROM schedules WHERE workflow_id = $1')) {
        const [workflowId, userId] = params;
        const idx = schedules.findIndex(
          (s) => s.workflow_id === workflowId && String(s.user_id) === String(userId)
        );
        if (idx >= 0) schedules.splice(idx, 1);
        return { rows: [] };
      }

      if (normalized.startsWith('DELETE FROM schedules WHERE id = $1')) {
        const [id, userId] = params;
        const idx = schedules.findIndex((s) => s.id === id && String(s.user_id) === String(userId));
        if (idx >= 0) schedules.splice(idx, 1);
        return { rows: [] };
      }

      // --- WEBHOOK EVENTS ---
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

      if (normalized.includes('FROM webhook_events WHERE workflow_id = $1 AND user_id = $2')) {
        const [workflowId, userId] = params;
        return {
          rows: webhookEvents
            .filter((e) => e.workflow_id === workflowId && String(e.user_id) === String(userId))
            .sort((a, b) => b.received_at.getTime() - a.received_at.getTime())
            .slice(0, 20)
            .map((e) => ({ ...e })),
        };
      }

      // --- TEMPLATES ---
      if (normalized.includes('FROM templates WHERE is_public = true OR user_id = $1')) {
        const [userId] = params;
        return {
          rows: templates
            .filter((t) => t.is_public || String(t.user_id) === String(userId))
            .map((t) => ({ ...t })),
        };
      }

      if (normalized.includes('FROM templates WHERE id = $1')) {
        const [id] = params;
        const found = templates.find((t) => t.id === id);
        return { rows: found ? [{ ...found }] : [] };
      }

      if (normalized.startsWith('INSERT INTO templates')) {
        const [
          userId,
          name,
          description,
          category,
          phase,
          triggerType,
          nodeCount,
          tags,
          stepsJson,
          connectionsJson,
          definitionJson,
          isPublic,
        ] = params;
        const row = {
          id: randomUUID(),
          user_id: userId,
          name,
          description,
          category,
          phase,
          trigger_type: triggerType,
          node_count: nodeCount,
          tags,
          steps: JSON.parse(stepsJson),
          connections: JSON.parse(connectionsJson),
          definition: definitionJson ? JSON.parse(definitionJson) : null,
          is_public: isPublic,
          created_at: new Date(),
        };
        templates.push(row);
        return { rows: [{ ...row }] };
      }

      // --- EXECUTIONS & STEPS ---
      if (normalized.startsWith('INSERT INTO executions')) {
        const [workflowId, userId, triggerType, triggerPayloadJson] =
          params.length === 4
            ? params
            : [params[0], params[1], 'scheduled', params[2]];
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
          started_at: new Date(),
          completed_at: null,
        };
        executions.push(row);
        return { rows: [{ ...row }] };
      }

      if (normalized.includes('FROM executions WHERE user_id = $1 ORDER BY started_at DESC LIMIT 50')) {
        const [userId] = params;
        return {
          rows: executions
            .filter((e) => String(e.user_id) === String(userId))
            .slice(0, 50)
            .map((e) => ({ ...e })),
        };
      }

      if (normalized.includes('FROM executions WHERE workflow_id = $1 AND user_id = $2')) {
        const [workflowId, userId] = params;
        return {
          rows: executions
            .filter((e) => e.workflow_id === workflowId && String(e.user_id) === String(userId))
            .map((e) => ({ ...e })),
        };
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
        const idx = steps.findIndex((s) => s.execution_id === executionId && s.node_id === nodeId);
        const existing = idx >= 0 ? steps[idx] : null;
        const row = {
          id: existing ? existing.id : randomUUID(),
          execution_id: executionId,
          node_id: nodeId,
          status,
          input: inputJson ? JSON.parse(inputJson) : existing ? existing.input : null,
          output: outputJson ? JSON.parse(outputJson) : existing ? existing.output : null,
          error,
          duration,
          retry_count: retryCount,
          started_at: existing ? existing.started_at : startedAt ? new Date(startedAt) : new Date(),
          completed_at: completedAt ? new Date(completedAt) : existing ? existing.completed_at : null,
        };
        if (idx >= 0) steps[idx] = row;
        else steps.push(row);
        return { rows: [{ ...row }] };
      }

      if (normalized.includes('FROM execution_steps WHERE execution_id = $1')) {
        const [id] = params;
        return { rows: steps.filter((s) => s.execution_id === id).map((s) => ({ ...s })) };
      }

      throw new Error(`Unexpected SQL in A-series test: ${normalized}`);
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

test('A1-A8 Backend Capabilities', async (t) => {
  const originalQuery = db.query;
  const originalEnqueue = executionQueueClient.enqueueExecution;
  const originalSyncSchedule = scheduleQueueClient.syncWorkflowSchedule;
  const originalRemoveSchedule = scheduleQueueClient.removeWorkflowSchedule;
  const originalFetch = connectorDeps.fetchImpl;
  const originalDnsLookup = connectorDeps.dnsLookup;
  const originalRateMax = connectorDeps.rateLimitMax;
  const originalRecommend = templateAiBridge.recommend;
  const originalCreateSubscriber = streamDeps.createSubscriber;

  const mockDb = createInMemoryASeriesDb();
  const queuedExecutions = [];
  const scheduleActions = [];

  db.query = mockDb.query.bind(mockDb);
  executionQueueClient.enqueueExecution = async (jobData) => {
    queuedExecutions.push(jobData);
    return { id: jobData.executionId };
  };
  scheduleQueueClient.syncWorkflowSchedule = async (opts) => {
    scheduleActions.push({ op: 'sync', ...opts });
    return { active: Boolean(opts.enabled) && opts.status === 'active' };
  };
  scheduleQueueClient.removeWorkflowSchedule = async (workflowId) => {
    scheduleActions.push({ op: 'remove', workflowId });
    return { active: false };
  };

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(async () => {
    db.query = originalQuery;
    executionQueueClient.enqueueExecution = originalEnqueue;
    scheduleQueueClient.syncWorkflowSchedule = originalSyncSchedule;
    scheduleQueueClient.removeWorkflowSchedule = originalRemoveSchedule;
    connectorDeps.fetchImpl = originalFetch;
    connectorDeps.dnsLookup = originalDnsLookup;
    connectorDeps.rateLimitMax = originalRateMax;
    templateAiBridge.recommend = originalRecommend;
    streamDeps.createSubscriber = originalCreateSubscriber;
    resetConnectorRateLimiter();
    await new Promise((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  });

  const user1Token = generateToken({ id: 1, name: 'Pawni', email: 'pawni@test.com' });
  const user2Token = generateToken({ id: 2, name: 'Aditya', email: 'aditya@test.com' });

  await t.test('A1: Credentials vault encrypts with AES-256-GCM and never leaks plaintext secrets', async () => {
    const created = await request(baseUrl, '/credentials', {
      method: 'POST',
      token: user1Token,
      body: { name: 'CRM Bearer Token', authType: 'bearer', token: 'super_secret_token_42' },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.name, 'CRM Bearer Token');
    assert.equal(created.data.authType, 'bearer');
    assert.equal(created.data.hasSecret, true);
    assert.equal(created.data.token, undefined);
    assert.equal(created.data.encrypted_payload, undefined);

    // Verify stored payload in DB is encrypted and decryptable
    assert.equal(mockDb.credentials.length, 1);
    assert.ok(!mockDb.credentials[0].encrypted_payload.includes('super_secret_token_42'));
    assert.deepEqual(decryptPayload(mockDb.credentials[0].encrypted_payload), {
      type: 'bearer',
      token: 'super_secret_token_42',
    });

    const listRes = await request(baseUrl, '/credentials', { token: user1Token });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.length, 1);
    assert.equal(listRes.data[0].token, undefined);

    const forbidden = await request(baseUrl, `/credentials/${created.data.id}`, {
      token: user2Token,
    });
    assert.equal(forbidden.status, 403);
  });

  await t.test('A1: Test connection & internal runtime proxy enforce SSRF, rate limits, and credential resolution', async () => {
    resetConnectorRateLimiter();
    connectorDeps.dnsLookup = async (hostname) => {
      if (hostname === 'rebind.example') return [{ address: '127.0.0.1', family: 4 }];
      return [{ address: '93.184.216.34', family: 4 }];
    };

    const ssrfLocal = await request(baseUrl, '/api-connector/test', {
      method: 'POST',
      token: user1Token,
      body: { method: 'GET', url: 'http://127.0.0.1:8000/secret' },
    });
    assert.equal(ssrfLocal.status, 400);
    assert.equal(ssrfLocal.data.ok, false);

    const ssrfMeta = await request(baseUrl, '/api-connector/test', {
      method: 'POST',
      token: user1Token,
      body: { method: 'GET', url: 'http://169.254.169.254/latest/meta-data' },
    });
    assert.equal(ssrfMeta.status, 400);

    const ssrfDnsRebind = await request(baseUrl, '/api-connector/test', {
      method: 'POST',
      token: user1Token,
      body: { method: 'GET', url: 'https://rebind.example/admin' },
    });
    assert.equal(ssrfDnsRebind.status, 400);

    const outboundCalls = [];
    connectorDeps.fetchImpl = async (url, init) => {
      outboundCalls.push({ url: String(url), init });
      return new Response(JSON.stringify({ ok: true, id: 'lead_99' }), {
        status: 201,
        headers: { 'content-type': 'application/json', 'x-upstream': 'crm' },
      });
    };

    const credId = mockDb.credentials[0].id;
    const testRes = await request(baseUrl, '/api-connector/test', {
      method: 'POST',
      token: user1Token,
      body: {
        method: 'POST',
        url: 'https://api.example.com/leads',
        headers: [{ key: 'X-Custom', value: 'yes', enabled: true }],
        bodyType: 'form-data',
        formData: [{ key: 'email', value: 'ada@test.com', enabled: true }],
        auth: { type: 'bearer', credentialId: credId },
      },
    });
    assert.equal(testRes.status, 200);
    assert.equal(testRes.data.ok, true);
    assert.equal(testRes.data.status, 201);
    assert.equal(testRes.data.viaConnector, true);
    assert.deepEqual(testRes.data.data, { ok: true, id: 'lead_99' });
    assert.equal(outboundCalls[0].init.headers.Authorization, 'Bearer super_secret_token_42');
    assert.equal(outboundCalls[0].init.body, 'email=ada%40test.com');

    // Internal runtime proxy
    const badInternal = await request(baseUrl, '/internal/http-connector/execute', {
      method: 'POST',
      headers: { 'x-engine-secret': 'bad' },
      body: { method: 'GET', url: 'https://api.example.com/ping' },
    });
    assert.equal(badInternal.status, 401);

    const proxyRes = await request(baseUrl, '/internal/http-connector/execute', {
      method: 'POST',
      headers: { 'x-engine-secret': process.env.ENGINE_INTERNAL_SECRET },
      body: {
        method: 'POST',
        url: 'https://api.example.com/status',
        bodyType: 'form-data',
        body: 'source=engine&ok=true',
        credentialId: credId,
      },
    });
    assert.equal(proxyRes.status, 200);
    assert.equal(proxyRes.data.viaConnector, true);
    assert.equal(proxyRes.data.status, 201);
    assert.equal(proxyRes.data.headers['x-upstream'], 'crm');
    assert.equal(outboundCalls.at(-1).init.body, 'source=engine&ok=true');

    // Rate limit check
    connectorDeps.rateLimitMax = 1;
    resetConnectorRateLimiter();
    await request(baseUrl, '/api-connector/test', {
      method: 'POST',
      token: user1Token,
      body: { method: 'GET', url: 'https://api.example.com/1' },
    });
    const rateLimited = await request(baseUrl, '/api-connector/test', {
      method: 'POST',
      token: user1Token,
      body: { method: 'GET', url: 'https://api.example.com/2' },
    });
    assert.equal(rateLimited.status, 429);
    connectorDeps.rateLimitMax = 30;
  });

  await t.test('A2: Validates nested AND/OR ruleGroups and Switch/Case condition nodes', async () => {
    const invalidRuleGroup = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: {
        name: 'Bad RuleGroup',
        nodes: [
          {
            id: 'c1',
            type: 'condition',
            label: 'Bad Group',
            position: { x: 100, y: 100 },
            config: {
              ruleGroup: {
                combinator: 'xor',
                rules: [{ field: 'payload.x', operator: 'equals', value: '1' }],
              },
            },
          },
        ],
        edges: [],
      },
    });
    assert.equal(invalidRuleGroup.status, 400);

    const invalidSwitch = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: {
        name: 'Bad Switch',
        nodes: [
          {
            id: 'c1',
            type: 'condition',
            label: 'Empty Switch',
            position: { x: 100, y: 100 },
            config: { mode: 'switch', cases: [] },
          },
        ],
        edges: [],
      },
    });
    assert.equal(invalidSwitch.status, 400);

    const simpleWithNullComplexFields = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: {
        name: 'Simple Condition With Nulls',
        nodes: [
          {
            id: 'c1',
            type: 'condition',
            label: 'Simple Check',
            position: { x: 100, y: 100 },
            config: {
              mode: 'simple',
              field: 'payload.status',
              operator: 'equals',
              value: 'ready',
              cases: null,
              ruleGroup: null,
            },
          },
        ],
        edges: [],
      },
    });
    assert.equal(simpleWithNullComplexFields.status, 201);

    const validComplex = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: {
        name: 'Complex Routing',
        nodes: [
          { id: 't1', type: 'trigger', label: 'Manual', position: { x: 40, y: 120 }, config: {} },
          {
            id: 'c1',
            type: 'condition',
            label: 'Nested Group',
            position: { x: 260, y: 120 },
            config: {
              ruleGroup: {
                combinator: 'or',
                rules: [
                  {
                    combinator: 'and',
                    rules: [
                      { field: 'payload.plan', operator: 'equals', value: 'enterprise' },
                      { field: 'payload.seats', operator: 'greater_or_equal', value: '10' },
                    ],
                  },
                  { expression: 'payload.vip = true' },
                ],
              },
            },
          },
          {
            id: 'c2',
            type: 'condition',
            label: 'Tier Switch',
            position: { x: 480, y: 120 },
            config: {
              mode: 'switch',
              defaultHandle: 'standard',
              cases: [
                {
                  id: 'case_vip',
                  label: 'VIP',
                  handle: 'vip',
                  field: 'payload.tier',
                  operator: 'equals',
                  value: 'gold',
                },
              ],
            },
          },
        ],
        edges: [
          { id: 'e1', source: 't1', target: 'c1' },
          { id: 'e2', source: 'c1', target: 'c2', sourceHandle: 'true', condition: 'True' },
        ],
      },
    });
    assert.equal(validComplex.status, 201);
    assert.equal(validComplex.data.nodes[2].config.mode, 'switch');
  });

  await t.test('A3 & A8: Schedule CRUD, sync on save/status/delete, duplicate, and scheduled tick', async () => {
    scheduleActions.length = 0;

    const scheduledWf = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: {
        name: 'Daily Digest',
        status: 'active',
        trigger: 'Schedule',
        nodes: [
          {
            id: 's1',
            type: 'trigger',
            label: 'Schedule',
            position: { x: 60, y: 120 },
            config: { cron: '*/5 * * * *', timezone: 'Asia/Kolkata', enabled: true },
          },
        ],
        edges: [],
      },
    });
    assert.equal(scheduledWf.status, 201);
    const wfId = scheduledWf.data.id;
    assert.equal(mockDb.schedules.length, 1);
    assert.ok(mockDb.schedules[0].next_run_at instanceof Date);
    assert.equal(scheduleActions.at(-1).op, 'sync');
    assert.equal(scheduleActions.at(-1).cron, '*/5 * * * *');
    assert.equal(scheduleActions.at(-1).timezone, 'Asia/Kolkata');

    // A8: Pause via PATCH /workflows/:id/status removes BullMQ repeatable job
    const pausedRes = await request(baseUrl, `/workflows/${wfId}/status`, {
      method: 'PATCH',
      token: user1Token,
      body: { status: 'paused' },
    });
    assert.equal(pausedRes.status, 200);
    assert.equal(pausedRes.data.status, 'paused');
    assert.equal(scheduleActions.at(-1).op, 'sync');
    assert.equal(scheduleActions.at(-1).status, 'paused');

    // Resume via PATCH /workflows/:id/status
    const resumedRes = await request(baseUrl, `/workflows/${wfId}/status`, {
      method: 'PATCH',
      token: user1Token,
      body: { status: 'active' },
    });
    assert.equal(resumedRes.status, 200);
    assert.equal(resumedRes.data.status, 'active');

    // Trigger scheduled tick directly
    await handleScheduledTick({ workflowId: wfId });
    assert.equal(queuedExecutions.at(-1).triggerType, 'scheduled');
    assert.ok(mockDb.schedules[0].last_run_at instanceof Date);

    // Schedule CRUD endpoints
    const badCron = await request(baseUrl, `/workflows/${wfId}/schedule`, {
      method: 'PUT',
      token: user1Token,
      body: { cron: 'not a cron', timezone: 'UTC', enabled: true },
    });
    assert.equal(badCron.status, 400);

    const updatedSched = await request(baseUrl, `/workflows/${wfId}/schedule`, {
      method: 'PUT',
      token: user1Token,
      body: { cron: '0 9 * * 1-5', timezone: 'UTC', enabled: true },
    });
    assert.equal(updatedSched.status, 200);
    assert.equal(updatedSched.data.cron, '0 9 * * 1-5');

    const schedList = await request(baseUrl, '/schedules', { token: user1Token });
    assert.equal(schedList.status, 200);
    assert.equal(schedList.data.length, 1);

    // A8: Duplicate creates draft copy with zero execution history
    const dupRes = await request(baseUrl, `/workflows/${wfId}/duplicate`, {
      method: 'POST',
      token: user1Token,
    });
    assert.equal(dupRes.status, 201);
    assert.notEqual(dupRes.data.id, wfId);
    assert.equal(dupRes.data.name, 'Daily Digest copy');
    assert.equal(dupRes.data.status, 'draft');

    const dupExecs = await request(baseUrl, `/workflows/${dupRes.data.id}/executions`, {
      token: user1Token,
    });
    assert.equal(dupExecs.status, 200);
    assert.equal(dupExecs.data.length, 0);

    // A8: Delete removes BullMQ repeatable job & cascade-deletes executions/schedules
    const delRes = await request(baseUrl, `/workflows/${wfId}`, {
      method: 'DELETE',
      token: user1Token,
    });
    assert.equal(delRes.status, 200);
    assert.ok(scheduleActions.some((a) => a.op === 'remove' && a.workflowId === wfId));
    assert.equal(mockDb.schedules.filter((s) => s.workflow_id === wfId).length, 0);
  });

  await t.test('A4: Inbound webhooks log every call to webhook_events and expose recent event log', async () => {
    const wf = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: {
        name: 'Webhook Logger',
        status: 'active',
        trigger: 'Webhook',
        nodes: [
          {
            id: 'w1',
            type: 'trigger',
            label: 'Webhook',
            position: { x: 40, y: 120 },
            config: { path: '/hook', secret: 'my_secret' },
          },
        ],
        edges: [],
      },
    });
    const wfId = wf.data.id;

    // Unauthorized call is logged with 401
    const unauthCall = await request(baseUrl, `/webhooks/${wfId}`, {
      method: 'POST',
      body: { event: 'bad.secret' },
    });
    assert.equal(unauthCall.status, 401);

    // Authorized call is logged with 202 + executionId
    const okCall = await request(baseUrl, `/webhooks/${wfId}`, {
      method: 'POST',
      headers: { 'x-webhook-secret': 'my_secret' },
      body: { event: 'order.paid', total: 199 },
    });
    assert.equal(okCall.status, 202);

    const eventsRes = await request(baseUrl, `/workflows/${wfId}/webhooks/events`, {
      token: user1Token,
    });
    assert.equal(eventsRes.status, 200);
    assert.equal(eventsRes.data.length, 2);
    assert.equal(eventsRes.data[0].statusCode, 202);
    assert.equal(eventsRes.data[0].executionId, okCall.data.executionId);
    assert.equal(eventsRes.data[1].statusCode, 401);

    const forbiddenEvents = await request(baseUrl, `/workflows/${wfId}/webhooks/events`, {
      token: user2Token,
    });
    assert.equal(forbiddenEvents.status, 403);
  });

  await t.test('A5 & A6: Retry config + retrying step count storage + SSE Redis Pub/Sub relay', async () => {
    const wf = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: {
        name: 'Retry & Stream Flow',
        status: 'active',
        nodes: [
          { id: 't1', type: 'trigger', label: 'Manual', position: { x: 40, y: 100 }, config: {} },
          {
            id: 'a1',
            type: 'api',
            label: 'Flaky API',
            position: { x: 260, y: 100 },
            config: {
              method: 'GET',
              url: 'https://api.example.com/flaky',
              retryOnFailure: true,
              maxRetries: 3,
              backoffStrategy: 'exponential',
              retryDelayMs: 250,
              retryOnErrors: 'timeout,503',
            },
          },
        ],
        edges: [{ id: 'e1', source: 't1', target: 'a1' }],
      },
    });
    assert.equal(wf.status, 201);
    assert.equal(wf.data.nodes[1].config.maxRetries, 3);
    assert.equal(wf.data.nodes[1].config.backoffStrategy, 'exponential');

    const execRes = await request(baseUrl, `/workflows/${wf.data.id}/execute`, {
      method: 'POST',
      token: user1Token,
    });
    assert.equal(execRes.status, 202);
    const execId = execRes.data.id;

    // A6: Report retrying step -> retry_count stored
    const retryStepRes = await request(baseUrl, `/internal/executions/${execId}/steps`, {
      method: 'POST',
      headers: { 'x-engine-secret': process.env.ENGINE_INTERNAL_SECRET },
      body: {
        nodeId: 'a1',
        status: 'retrying',
        error: 'HTTP 503',
        duration: 120,
        retryCount: 2,
      },
    });
    assert.equal(retryStepRes.status, 200);
    assert.equal(retryStepRes.data.status, 'retrying');
    assert.equal(retryStepRes.data.retryCount, 2);

    const stepsCheck = await request(baseUrl, `/executions/${execId}/steps`, {
      token: user1Token,
    });
    assert.equal(stepsCheck.status, 200);
    assert.equal(stepsCheck.data[0].retryCount, 2);

    // A5: SSE authorization & Redis Pub/Sub relay
    const unauthSse = await fetch(`${baseUrl}/executions/${execId}/stream`);
    assert.equal(unauthSse.status, 401);

    const forbiddenSse = await fetch(`${baseUrl}/executions/${execId}/stream`, {
      headers: { Authorization: `Bearer ${user2Token}` },
    });
    assert.equal(forbiddenSse.status, 403);

    class FakeRedisSubscriber extends EventEmitter {
      async subscribe(channel) {
        this.subscribedChannel = channel;
        setImmediate(() => {
          this.emit(
            'message',
            channel,
            JSON.stringify({
              event: 'node:retrying',
              executionId: execId,
              workflowId: wf.data.id,
              ownerId: '1',
              nodeId: 'a1',
              attempt: 2,
              timestamp: new Date().toISOString(),
            })
          );
          // Event for another owner must be filtered out
          this.emit(
            'message',
            channel,
            JSON.stringify({
              event: 'node:completed',
              executionId: execId,
              workflowId: wf.data.id,
              ownerId: '999',
              nodeId: 'a1',
              timestamp: new Date().toISOString(),
            })
          );
          this.emit(
            'message',
            channel,
            JSON.stringify({
              event: 'execution:completed',
              executionId: execId,
              workflowId: wf.data.id,
              ownerId: '1',
              status: 'success',
              durationMs: 420,
              timestamp: new Date().toISOString(),
            })
          );
        });
      }
      async unsubscribe() {}
      async quit() {}
    }

    streamDeps.createSubscriber = () => new FakeRedisSubscriber();

    const sseRes = await fetch(
      `${baseUrl}/executions/${execId}/stream?token=${encodeURIComponent(user1Token)}`
    );
    assert.equal(sseRes.status, 200);
    assert.ok(sseRes.headers.get('content-type').includes('text/event-stream'));
    const sseBody = await sseRes.text();
    assert.ok(sseBody.includes('event: node:retrying'));
    assert.ok(sseBody.includes('event: execution:completed'));
    assert.ok(!sseBody.includes('"ownerId":"999"'));
  });

  await t.test('A7: Templates CRUD, clone into draft workflow, and AI recommendations', async () => {
    const listRes = await request(baseUrl, '/templates', { token: user1Token });
    assert.equal(listRes.status, 200);
    assert.ok(listRes.data.length >= 2);

    const createTmpl = await request(baseUrl, '/templates', {
      method: 'POST',
      token: user1Token,
      body: {
        name: 'Custom Alert Flow',
        description: 'Sends alert on webhook failure',
        category: 'Developers',
        phase: 2,
        trigger: 'Webhook',
        tags: ['Alert', 'Retry'],
        steps: [
          { label: 'Incoming alert', type: 'trigger' },
          { label: 'Notify team', type: 'action' },
        ],
        connections: ['Webhook', 'Slack'],
        isPublic: false,
      },
    });
    assert.equal(createTmpl.status, 201);
    assert.equal(createTmpl.data.name, 'Custom Alert Flow');

    // User 2 cannot see or clone User 1's private template
    const listUser2 = await request(baseUrl, '/templates', { token: user2Token });
    assert.ok(!listUser2.data.some((tmpl) => tmpl.id === createTmpl.data.id));

    const forbiddenClone = await request(baseUrl, `/templates/${createTmpl.data.id}/clone`, {
      method: 'POST',
      token: user2Token,
    });
    assert.equal(forbiddenClone.status, 403);

    const cloned = await request(baseUrl, `/templates/${createTmpl.data.id}/clone`, {
      method: 'POST',
      token: user1Token,
    });
    assert.equal(cloned.status, 201);
    assert.equal(cloned.data.status, 'draft');
    assert.equal(cloned.data.name, 'Custom Alert Flow');
    assert.equal(cloned.data.nodes.length, 2);
    assert.equal(cloned.data.edges.length, 1);

    const recsRes = await request(baseUrl, '/templates/recommended', { token: user1Token });
    assert.equal(recsRes.status, 200);
    assert.ok(Array.isArray(recsRes.data));
    assert.ok(recsRes.data.length > 0);
    assert.ok(recsRes.data[0].templateId);
    assert.ok(typeof recsRes.data[0].score === 'number');
    assert.ok(recsRes.data[0].reason);
    assert.ok(['heuristic', 'gemini'].includes(recsRes.data[0].source));
  });
});
