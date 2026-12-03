const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { randomUUID } = require('node:crypto');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'flowforge_test_secret';

const db = require('../config/db');
const app = require('../server');
const { generateToken } = require('../utils/tokenHelper');

function createInMemoryWorkflowDb() {
  const rows = [];

  return {
    rows,
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();

      if (normalized.startsWith('SELECT') && normalized.includes('WHERE user_id = $1')) {
        const [userId] = params;
        const filtered = rows
          .filter((row) => String(row.user_id) === String(userId))
          .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
        return { rows: filtered.map((r) => ({ ...r })) };
      }

      if (normalized.startsWith('SELECT') && normalized.includes('WHERE id = $1')) {
        const [id] = params;
        const found = rows.find((row) => row.id === id);
        return { rows: found ? [{ ...found }] : [] };
      }

      if (normalized.startsWith('INSERT INTO workflows')) {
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
        const inserted = {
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
        rows.push(inserted);
        return { rows: [{ ...inserted }] };
      }

      if (normalized.startsWith('UPDATE workflows')) {
        const [
          name,
          description,
          status,
          triggerType,
          schedule,
          errorHandling,
          nodesJson,
          edgesJson,
          id,
          userId,
        ] = params;
        const index = rows.findIndex(
          (row) => row.id === id && String(row.user_id) === String(userId)
        );
        if (index < 0) return { rows: [] };
        const updated = {
          ...rows[index],
          name,
          description,
          status,
          trigger_type: triggerType,
          schedule,
          error_handling: errorHandling,
          nodes: JSON.parse(nodesJson),
          edges: JSON.parse(edgesJson),
          updated_at: new Date(),
        };
        rows[index] = updated;
        return { rows: [{ ...updated }] };
      }

      if (normalized.startsWith('DELETE FROM workflows')) {
        const [id, userId] = params;
        const index = rows.findIndex(
          (row) => row.id === id && String(row.user_id) === String(userId)
        );
        if (index >= 0) {
          rows.splice(index, 1);
        }
        return { rows: [] };
      }

      throw new Error(`Unexpected SQL in test: ${normalized}`);
    },
  };
}

async function request(baseUrl, path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  return { status: res.status, data };
}

test('Workflow CRUD routes enforce auth, validation, and per-user ownership', async (t) => {
  const originalQuery = db.query;
  const mockDb = createInMemoryWorkflowDb();
  db.query = mockDb.query.bind(mockDb);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(async () => {
    db.query = originalQuery;
    await new Promise((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  });

  const user1Token = generateToken({ id: 1, name: 'Jayesh', email: 'jayesh@test.com' });
  const user2Token = generateToken({ id: 2, name: 'Other', email: 'other@test.com' });

  await t.test('rejects unauthenticated requests with 401', async () => {
    const res = await request(baseUrl, '/workflows');
    assert.equal(res.status, 401);
  });

  await t.test('validates POST /workflows payload and returns 400 on bad inputs', async () => {
    const missingName = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: { name: '   ', nodes: [], edges: [] },
    });
    assert.equal(missingName.status, 400);

    const badNodes = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: { name: 'Valid Name', nodes: 'not-an-array', edges: [] },
    });
    assert.equal(badNodes.status, 400);

    const badStatus = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: { name: 'Valid Name', status: 'archived', nodes: [], edges: [] },
    });
    assert.equal(badStatus.status, 400);
  });

  let createdId;

  await t.test('creates, lists, reads, updates, isolates, and deletes workflows', async () => {
    const createRes = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: {
        name: 'Order Sync',
        description: 'Syncs orders to CRM',
        status: 'draft',
        trigger: 'Webhook trigger',
        nodes: [{ id: 'n1', type: 'trigger', label: 'Webhook', position: { x: 0, y: 0 }, config: {} }],
        edges: [],
      },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.userId, '1');
    assert.equal(createRes.data.name, 'Order Sync');
    assert.equal(createRes.data.trigger, 'Webhook trigger');
    assert.equal(createRes.data.schedule, 'Trigger controlled');
    assert.equal(createRes.data.errorHandling, 'Stop and notify');
    assert.equal(createRes.data.nodes.length, 1);
    createdId = createRes.data.id;

    const listUser1 = await request(baseUrl, '/workflows', { token: user1Token });
    assert.equal(listUser1.status, 200);
    assert.equal(listUser1.data.length, 1);
    assert.equal(listUser1.data[0].id, createdId);

    const listUser2 = await request(baseUrl, '/workflows', { token: user2Token });
    assert.equal(listUser2.status, 200);
    assert.equal(listUser2.data.length, 0);

    const invalidUuid = await request(baseUrl, '/workflows/not-a-uuid', { token: user1Token });
    assert.equal(invalidUuid.status, 400);

    const missingWorkflow = await request(baseUrl, `/workflows/${randomUUID()}`, { token: user1Token });
    assert.equal(missingWorkflow.status, 404);

    const forbiddenGet = await request(baseUrl, `/workflows/${createdId}`, { token: user2Token });
    assert.equal(forbiddenGet.status, 403);

    const ownerGet = await request(baseUrl, `/workflows/${createdId}`, { token: user1Token });
    assert.equal(ownerGet.status, 200);
    assert.equal(ownerGet.data.id, createdId);

    const forbiddenUpdate = await request(baseUrl, `/workflows/${createdId}`, {
      method: 'PUT',
      token: user2Token,
      body: { name: 'Hijacked' },
    });
    assert.equal(forbiddenUpdate.status, 403);

    const updateRes = await request(baseUrl, `/workflows/${createdId}`, {
      method: 'PUT',
      token: user1Token,
      body: { name: 'Order Sync v2', status: 'active' },
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.name, 'Order Sync v2');
    assert.equal(updateRes.data.status, 'active');
    assert.equal(updateRes.data.nodes.length, 1);

    const forbiddenDelete = await request(baseUrl, `/workflows/${createdId}`, {
      method: 'DELETE',
      token: user2Token,
    });
    assert.equal(forbiddenDelete.status, 403);

    const deleteRes = await request(baseUrl, `/workflows/${createdId}`, {
      method: 'DELETE',
      token: user1Token,
    });
    assert.equal(deleteRes.status, 200);
    assert.deepEqual(deleteRes.data, { message: 'Workflow deleted successfully' });

    const afterDelete = await request(baseUrl, `/workflows/${createdId}`, { token: user1Token });
    assert.equal(afterDelete.status, 404);
  });

  await t.test('validates node (x, y) positions and edge handle metadata', async () => {
    const missingPosition = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: {
        name: 'Layoutless Graph',
        nodes: [{ id: 'n1', type: 'trigger', label: 'Manual' }],
        edges: [],
      },
    });
    assert.equal(missingPosition.status, 400);

    const nonNumericPosition = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: {
        name: 'Bad Coords Graph',
        nodes: [{ id: 'n1', type: 'trigger', label: 'Manual', position: { x: '100', y: 40 } }],
        edges: [],
      },
    });
    assert.equal(nonNumericPosition.status, 400);

    const badEdgeHandle = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: {
        name: 'Bad Edge Handle',
        nodes: [
          { id: 'n1', type: 'trigger', label: 'Manual', position: { x: 20, y: 40 } },
          { id: 'n2', type: 'action', label: 'Slack', position: { x: 260, y: 40 } },
        ],
        edges: [{ id: 'e1', source: 'n1', target: 'n2', sourceHandle: 123 }],
      },
    });
    assert.equal(badEdgeHandle.status, 400);
  });

  await t.test('persists updated node (x, y) positions and reconnected edge handles across sessions', async () => {
    const createRes = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: {
        name: 'B3 Canvas Layout Workflow',
        status: 'draft',
        trigger: 'Webhook',
        nodes: [
          { id: 'n1', type: 'trigger', label: 'Webhook', position: { x: 80, y: 180 }, config: {} },
          { id: 'n2', type: 'condition', label: 'Urgent?', position: { x: 320, y: 180 }, config: {} },
          { id: 'n3', type: 'action', label: 'Slack Alert', position: { x: 560, y: 120 }, config: {} },
        ],
        edges: [
          { id: 'e1', source: 'n1', target: 'n2' },
          { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'true', condition: 'True' },
        ],
      },
    });
    assert.equal(createRes.status, 201);
    const workflowId = createRes.data.id;

    // Simulate dragging nodes to new snapped/panned coordinates and reconnecting edge to false handle + new node
    const updateRes = await request(baseUrl, `/workflows/${workflowId}`, {
      method: 'PUT',
      token: user1Token,
      body: {
        nodes: [
          { id: 'n1', type: 'trigger', label: 'Webhook', position: { x: -40, y: 160 }, config: {} },
          { id: 'n2', type: 'condition', label: 'Urgent?', position: { x: 220, y: 200 }, config: {} },
          { id: 'n3', type: 'action', label: 'Slack Alert', position: { x: 500, y: 260 }, config: {} },
        ],
        edges: [
          { id: 'e1', source: 'n1', target: 'n2' },
          {
            id: 'e2',
            source: 'n2',
            target: 'n3',
            sourceHandle: 'false',
            targetHandle: 'input',
            condition: 'False',
          },
        ],
      },
    });
    assert.equal(updateRes.status, 200);

    // Simulate reload in a fresh session via GET /workflows/:id and GET /workflows
    const fetched = await request(baseUrl, `/workflows/${workflowId}`, { token: user1Token });
    assert.equal(fetched.status, 200);
    assert.deepEqual(
      fetched.data.nodes.map((node) => ({ id: node.id, position: node.position })),
      [
        { id: 'n1', position: { x: -40, y: 160 } },
        { id: 'n2', position: { x: 220, y: 200 } },
        { id: 'n3', position: { x: 500, y: 260 } },
      ]
    );
    assert.deepEqual(fetched.data.edges[1], {
      id: 'e2',
      source: 'n2',
      target: 'n3',
      sourceHandle: 'false',
      targetHandle: 'input',
      condition: 'False',
    });

    const listed = await request(baseUrl, '/workflows', { token: user1Token });
    assert.equal(listed.status, 200);
    assert.deepEqual(listed.data[0].nodes[0].position, { x: -40, y: 160 });
  });

  await t.test('validates B5 condition operator and expression syntax on save', async () => {
    const badOperator = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: {
        name: 'Bad Condition Operator',
        nodes: [
          {
            id: 'c1',
            type: 'condition',
            label: 'Check amount',
            position: { x: 100, y: 100 },
            config: { field: 'payload.amount', operator: 'regex_magic', value: '100' },
          },
        ],
        edges: [],
      },
    });
    assert.equal(badOperator.status, 400);

    const badSyntax = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: {
        name: 'Bad Condition Expression',
        nodes: [
          {
            id: 'c1',
            type: 'condition',
            label: 'Broken syntax',
            position: { x: 100, y: 100 },
            config: { expression: 'payload.amount === (((' },
          },
        ],
        edges: [],
      },
    });
    assert.equal(badSyntax.status, 400);

    const validCondition = await request(baseUrl, '/workflows', {
      method: 'POST',
      token: user1Token,
      body: {
        name: 'Valid Condition Workflow',
        nodes: [
          { id: 't1', type: 'trigger', label: 'Manual', position: { x: 40, y: 100 }, config: {} },
          {
            id: 'c1',
            type: 'condition',
            label: 'High value?',
            position: { x: 260, y: 100 },
            config: {
              field: 'payload.amount',
              operator: 'greater_than',
              value: '100',
              expression: 'payload.amount > 100',
            },
          },
        ],
        edges: [{ id: 'e1', source: 't1', target: 'c1' }],
      },
    });
    assert.equal(validCondition.status, 201);
    assert.equal(validCondition.data.nodes[1].config.operator, 'greater_than');
  });
});
