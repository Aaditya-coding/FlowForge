const db = require('../config/db');
const { executionQueueClient } = require('../config/queue');
const {
  initSseHeaders,
  subscribeAndRelayChannel,
  writeSseFrame,
} = require('../utils/executionStream');
const {
  findOwnedWorkflow,
  mapWorkflowRow,
  UUID_REGEX,
  WORKFLOW_COLUMNS,
} = require('./workflowController');

const EXECUTION_COLUMNS =
  'id, workflow_id, user_id, status, trigger_type, trigger_payload, output, error, duration_ms, started_at, completed_at';
const STEP_COLUMNS =
  'id, execution_id, node_id, status, input, output, error, duration, retry_count, started_at, completed_at';
const VALID_STEP_STATUSES = new Set(['running', 'success', 'failed', 'retrying', 'skipped']);
const VALID_EXECUTION_FINAL_STATUSES = new Set(['success', 'failed']);

const parseJsonValue = (value, fallback = null) => {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }
  return value;
};

const toIsoTimestamp = (value) => {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : value;
};

const mapExecutionStepRow = (row) => ({
  id: row.id,
  executionId: row.execution_id,
  nodeId: row.node_id,
  status: row.status,
  input: parseJsonValue(row.input, null),
  output: parseJsonValue(row.output, null),
  error: row.error ?? undefined,
  duration: Number(row.duration ?? 0),
  durationMs: Number(row.duration ?? 0),
  retryCount: Number(row.retry_count ?? 0),
  startedAt: toIsoTimestamp(row.started_at),
  completedAt: toIsoTimestamp(row.completed_at),
});

const mapExecutionRow = (row, steps = []) => ({
  id: row.id,
  executionId: row.id,
  workflowId: row.workflow_id,
  userId: String(row.user_id),
  status: row.status,
  triggerType: row.trigger_type,
  triggerPayload: parseJsonValue(row.trigger_payload, {}),
  output: parseJsonValue(row.output, null),
  error: row.error ?? undefined,
  durationMs: Number(row.duration_ms ?? 0),
  startedAt: toIsoTimestamp(row.started_at),
  completedAt: toIsoTimestamp(row.completed_at),
  steps,
});

const findOwnedExecution = async (executionId, userId, res) => {
  if (!UUID_REGEX.test(executionId)) {
    res.status(400).json({ message: 'Invalid execution ID format.' });
    return null;
  }

  const result = await db.query(
    `SELECT ${EXECUTION_COLUMNS} FROM executions WHERE id = $1`,
    [executionId]
  );

  if (result.rows.length === 0) {
    res.status(404).json({ message: 'Execution not found.' });
    return null;
  }

  const execution = result.rows[0];
  if (String(execution.user_id) !== String(userId)) {
    res.status(403).json({ message: 'Forbidden: You do not have access to this execution.' });
    return null;
  }

  return execution;
};

const loadStepsByExecutionIds = async (executionIds) => {
  if (!executionIds.length) return new Map();

  const result = await db.query(
    `SELECT ${STEP_COLUMNS} FROM execution_steps WHERE execution_id = ANY($1::uuid[]) ORDER BY started_at ASC, id ASC`,
    [executionIds]
  );

  const grouped = new Map();
  for (const row of result.rows) {
    const mapped = mapExecutionStepRow(row);
    const list = grouped.get(mapped.executionId) ?? [];
    list.push(mapped);
    grouped.set(mapped.executionId, list);
  }
  return grouped;
};

const upsertStepRecord = async (executionId, step) => {
  const result = await db.query(
    `INSERT INTO execution_steps (
      execution_id,
      node_id,
      status,
      input,
      output,
      error,
      duration,
      retry_count,
      started_at,
      completed_at
    ) VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8, COALESCE($9::timestamp, CURRENT_TIMESTAMP), $10::timestamp)
    ON CONFLICT (execution_id, node_id) DO UPDATE SET
      status = EXCLUDED.status,
      input = COALESCE(EXCLUDED.input, execution_steps.input),
      output = COALESCE(EXCLUDED.output, execution_steps.output),
      error = EXCLUDED.error,
      duration = EXCLUDED.duration,
      retry_count = EXCLUDED.retry_count,
      completed_at = COALESCE(EXCLUDED.completed_at, execution_steps.completed_at)
    RETURNING ${STEP_COLUMNS}`,
    [
      executionId,
      String(step.nodeId),
      step.status,
      step.input !== undefined ? JSON.stringify(step.input) : null,
      step.output !== undefined ? JSON.stringify(step.output) : null,
      step.error ?? null,
      Math.max(0, Math.round(Number(step.duration ?? step.durationMs ?? 0))),
      Math.max(0, Math.round(Number(step.retryCount ?? step.retry_count ?? 0))),
      step.startedAt ?? null,
      step.completedAt ?? null,
    ]
  );

  return mapExecutionStepRow(result.rows[0]);
};

const resolveTriggerTypeForWorkflow = (workflow, requestedTriggerType) => {
  if (typeof requestedTriggerType === 'string' && requestedTriggerType.trim()) {
    return requestedTriggerType.trim().toLowerCase();
  }
  const lower = String(workflow.trigger_type || '').toLowerCase();
  if (lower.includes('webhook')) return 'webhook';
  if (lower.includes('schedule') || lower.includes('cron')) return 'schedule';
  return 'manual';
};

const enqueueWorkflowRun = async (workflowRow, { triggerType, triggerPayload }) => {
  const workflow = mapWorkflowRow(workflowRow);
  const insertResult = await db.query(
    `INSERT INTO executions (
      workflow_id,
      user_id,
      status,
      trigger_type,
      trigger_payload,
      started_at
    ) VALUES ($1, $2, 'running', $3, $4::jsonb, CURRENT_TIMESTAMP)
    RETURNING ${EXECUTION_COLUMNS}`,
    [
      workflowRow.id,
      workflowRow.user_id,
      triggerType,
      JSON.stringify(triggerPayload ?? {}),
    ]
  );

  const executionRow = insertResult.rows[0];

  try {
    await executionQueueClient.enqueueExecution({
      executionId: executionRow.id,
      workflowId: workflow.id,
      ownerId: String(workflowRow.user_id),
      triggerType,
      triggerPayload: triggerPayload ?? {},
      workflow,
    });
  } catch (queueError) {
    const message = `Failed to enqueue execution job: ${
      queueError instanceof Error ? queueError.message : 'Queue unavailable'
    }`;
    await db.query(
      `UPDATE executions
       SET status = 'failed', error = $1, completed_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [message, executionRow.id]
    );
    const err = new Error(message);
    err.statusCode = 503;
    throw err;
  }

  return mapExecutionRow(executionRow, []);
};

// POST /workflows/:id/execute
const executeWorkflow = async (req, res) => {
  try {
    const workflowRow = await findOwnedWorkflow(req.params.id, req.user.id, res);
    if (!workflowRow) return;

    const nodes = Array.isArray(workflowRow.nodes) ? workflowRow.nodes : [];
    if (nodes.length === 0) {
      return res.status(400).json({ message: 'Workflow has no nodes to execute.' });
    }
    if (!nodes.some((node) => node.type === 'trigger')) {
      return res.status(400).json({ message: 'Workflow must contain at least one trigger node.' });
    }

    const triggerType = resolveTriggerTypeForWorkflow(workflowRow, req.body?.triggerType);
    const triggerPayload =
      req.body && typeof req.body.payload === 'object' && req.body.payload !== null
        ? req.body.payload
        : {};

    const execution = await enqueueWorkflowRun(workflowRow, { triggerType, triggerPayload });
    return res.status(202).json(execution);
  } catch (error) {
    console.error('ExecuteWorkflow error:', error);
    return res
      .status(error.statusCode || 500)
      .json({ message: error.message || 'Server error while starting workflow execution.' });
  }
};

const logWebhookEvent = async ({ workflowId, userId, method, statusCode, executionId = null, payload }) => {
  try {
    await db.query(
      `INSERT INTO webhook_events (
        workflow_id,
        user_id,
        method,
        status_code,
        execution_id,
        payload
      ) VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        workflowId,
        userId,
        String(method || 'POST').toUpperCase(),
        statusCode,
        executionId,
        JSON.stringify(payload ?? {}),
      ]
    );
  } catch (logError) {
    console.warn('Webhook event log warning:', logError instanceof Error ? logError.message : logError);
  }
};

// POST /webhooks/:workflowId (inbound webhook trigger endpoint)
const handleInboundWebhook = async (req, res) => {
  try {
    const { workflowId } = req.params;
    if (!UUID_REGEX.test(workflowId)) {
      return res.status(400).json({ message: 'Invalid workflow ID format.' });
    }

    const result = await db.query(
      `SELECT ${WORKFLOW_COLUMNS} FROM workflows WHERE id = $1`,
      [workflowId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Workflow not found.' });
    }

    const workflowRow = result.rows[0];
    const triggerPayload =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? req.body
        : { raw: req.body ?? null };

    if (workflowRow.status === 'paused') {
      await logWebhookEvent({
        workflowId: workflowRow.id,
        userId: workflowRow.user_id,
        method: req.method,
        statusCode: 409,
        payload: triggerPayload,
      });
      return res.status(409).json({ message: 'Workflow is paused and not accepting webhooks.' });
    }

    const nodes = Array.isArray(workflowRow.nodes) ? workflowRow.nodes : [];
    const webhookNode = nodes.find(
      (node) =>
        node.type === 'trigger' &&
        (String(node.label || '').toLowerCase().includes('webhook') ||
          Boolean(node.config && typeof node.config.path === 'string'))
    );
    if (!webhookNode) {
      await logWebhookEvent({
        workflowId: workflowRow.id,
        userId: workflowRow.user_id,
        method: req.method,
        statusCode: 400,
        payload: triggerPayload,
      });
      return res.status(400).json({ message: 'Workflow does not configure a webhook trigger.' });
    }

    const expectedSecret = webhookNode.config?.secret;
    if (typeof expectedSecret === 'string' && expectedSecret.length > 0) {
      const providedSecret = req.headers['x-webhook-secret'];
      if (providedSecret !== expectedSecret) {
        await logWebhookEvent({
          workflowId: workflowRow.id,
          userId: workflowRow.user_id,
          method: req.method,
          statusCode: 401,
          payload: triggerPayload,
        });
        return res.status(401).json({ message: 'Unauthorized: Invalid webhook secret.' });
      }
    }

    try {
      const execution = await enqueueWorkflowRun(workflowRow, {
        triggerType: 'webhook',
        triggerPayload,
      });

      await logWebhookEvent({
        workflowId: workflowRow.id,
        userId: workflowRow.user_id,
        method: req.method,
        statusCode: 202,
        executionId: execution.id,
        payload: triggerPayload,
      });

      return res.status(202).json({
        message: 'Webhook accepted and workflow queued for execution.',
        executionId: execution.id,
        workflowId: execution.workflowId,
        status: execution.status,
        triggerType: execution.triggerType,
        startedAt: execution.startedAt,
      });
    } catch (enqueueErr) {
      await logWebhookEvent({
        workflowId: workflowRow.id,
        userId: workflowRow.user_id,
        method: req.method,
        statusCode: enqueueErr.statusCode || 500,
        payload: triggerPayload,
      });
      throw enqueueErr;
    }
  } catch (error) {
    console.error('InboundWebhook error:', error);
    return res
      .status(error.statusCode || 500)
      .json({ message: error.message || 'Server error while handling inbound webhook.' });
  }
};

// GET /workflows/:id/webhooks/events (A4 recent inbound webhook event log)
const listWebhookEvents = async (req, res) => {
  try {
    const workflowRow = await findOwnedWorkflow(req.params.id, req.user.id, res);
    if (!workflowRow) return;

    const result = await db.query(
      `SELECT id, workflow_id, user_id, method, status_code, execution_id, payload, received_at
       FROM webhook_events
       WHERE workflow_id = $1 AND user_id = $2
       ORDER BY received_at DESC
       LIMIT 20`,
      [workflowRow.id, req.user.id]
    );

    return res.status(200).json(
      result.rows.map((row) => ({
        id: row.id,
        receivedAt: toIsoTimestamp(row.received_at),
        method: row.method,
        statusCode: Number(row.status_code),
        ...(row.execution_id ? { executionId: row.execution_id } : {}),
        payload: parseJsonValue(row.payload, {}),
      }))
    );
  } catch (error) {
    console.error('ListWebhookEvents error:', error);
    return res.status(500).json({ message: 'Server error while listing webhook events.' });
  }
};

// GET /executions
const listExecutions = async (req, res) => {
  try {
    const workflowId = req.query.workflowId;
    if (workflowId !== undefined && !UUID_REGEX.test(String(workflowId))) {
      return res.status(400).json({ message: 'Invalid workflowId query parameter.' });
    }

    const result = workflowId
      ? await db.query(
          `SELECT ${EXECUTION_COLUMNS} FROM executions WHERE user_id = $1 AND workflow_id = $2 ORDER BY started_at DESC`,
          [req.user.id, workflowId]
        )
      : await db.query(
          `SELECT ${EXECUTION_COLUMNS} FROM executions WHERE user_id = $1 ORDER BY started_at DESC`,
          [req.user.id]
        );

    const stepsByExecution = await loadStepsByExecutionIds(result.rows.map((row) => row.id));
    return res
      .status(200)
      .json(result.rows.map((row) => mapExecutionRow(row, stepsByExecution.get(row.id) ?? [])));
  } catch (error) {
    console.error('ListExecutions error:', error);
    return res.status(500).json({ message: 'Server error while listing executions.' });
  }
};

// GET /workflows/:id/executions
const listWorkflowExecutions = async (req, res) => {
  try {
    const workflowRow = await findOwnedWorkflow(req.params.id, req.user.id, res);
    if (!workflowRow) return;

    const result = await db.query(
      `SELECT ${EXECUTION_COLUMNS} FROM executions WHERE workflow_id = $1 AND user_id = $2 ORDER BY started_at DESC`,
      [workflowRow.id, req.user.id]
    );

    const stepsByExecution = await loadStepsByExecutionIds(result.rows.map((row) => row.id));
    return res
      .status(200)
      .json(result.rows.map((row) => mapExecutionRow(row, stepsByExecution.get(row.id) ?? [])));
  } catch (error) {
    console.error('ListWorkflowExecutions error:', error);
    return res.status(500).json({ message: 'Server error while listing workflow executions.' });
  }
};

// GET /executions/:id
const getExecutionById = async (req, res) => {
  try {
    const executionRow = await findOwnedExecution(req.params.id, req.user.id, res);
    if (!executionRow) return;

    const stepsResult = await db.query(
      `SELECT ${STEP_COLUMNS} FROM execution_steps WHERE execution_id = $1 ORDER BY started_at ASC, id ASC`,
      [executionRow.id]
    );

    return res
      .status(200)
      .json(mapExecutionRow(executionRow, stepsResult.rows.map(mapExecutionStepRow)));
  } catch (error) {
    console.error('GetExecutionById error:', error);
    return res.status(500).json({ message: 'Server error while fetching execution.' });
  }
};

// GET /executions/:id/steps
const listExecutionSteps = async (req, res) => {
  try {
    const executionRow = await findOwnedExecution(req.params.id, req.user.id, res);
    if (!executionRow) return;

    const stepsResult = await db.query(
      `SELECT ${STEP_COLUMNS} FROM execution_steps WHERE execution_id = $1 ORDER BY started_at ASC, id ASC`,
      [executionRow.id]
    );

    return res.status(200).json(stepsResult.rows.map(mapExecutionStepRow));
  } catch (error) {
    console.error('ListExecutionSteps error:', error);
    return res.status(500).json({ message: 'Server error while fetching execution steps.' });
  }
};

// POST /internal/executions/:id/steps
const reportExecutionStep = async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ message: 'Invalid execution ID format.' });
    }

    const { nodeId, status } = req.body || {};
    if (typeof nodeId !== 'string' || !nodeId.trim()) {
      return res.status(400).json({ message: 'Step nodeId is required.' });
    }
    if (!VALID_STEP_STATUSES.has(status)) {
      return res.status(400).json({ message: 'Invalid step status.' });
    }

    const execExists = await db.query('SELECT id FROM executions WHERE id = $1', [id]);
    if (execExists.rows.length === 0) {
      return res.status(404).json({ message: 'Execution not found.' });
    }

    const step = await upsertStepRecord(id, req.body);
    return res.status(200).json(step);
  } catch (error) {
    console.error('ReportExecutionStep error:', error);
    return res.status(500).json({ message: 'Server error while recording execution step.' });
  }
};

// PATCH /internal/executions/:id/complete
const completeExecution = async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ message: 'Invalid execution ID format.' });
    }

    const { status, output, error, durationMs, completedAt, steps } = req.body || {};
    if (!VALID_EXECUTION_FINAL_STATUSES.has(status)) {
      return res.status(400).json({ message: "Final execution status must be 'success' or 'failed'." });
    }

    const updateResult = await db.query(
      `UPDATE executions
       SET status = $1,
           output = $2::jsonb,
           error = $3,
           duration_ms = $4,
           completed_at = COALESCE($5::timestamp, CURRENT_TIMESTAMP)
       WHERE id = $6
       RETURNING ${EXECUTION_COLUMNS}`,
      [
        status,
        output !== undefined ? JSON.stringify(output) : null,
        error ?? null,
        Math.max(0, Math.round(Number(durationMs ?? 0))),
        completedAt ?? null,
        id,
      ]
    );

    if (updateResult.rows.length === 0) {
      return res.status(404).json({ message: 'Execution not found.' });
    }

    if (Array.isArray(steps)) {
      for (const step of steps) {
        if (step && typeof step.nodeId === 'string' && VALID_STEP_STATUSES.has(step.status)) {
          await upsertStepRecord(id, step);
        }
      }
    }

    const finalSteps = (
      await db.query(
        `SELECT ${STEP_COLUMNS} FROM execution_steps WHERE execution_id = $1 ORDER BY started_at ASC, id ASC`,
        [id]
      )
    ).rows.map(mapExecutionStepRow);

    return res.status(200).json(mapExecutionRow(updateResult.rows[0], finalSteps));
  } catch (error) {
    console.error('CompleteExecution error:', error);
    return res.status(500).json({ message: 'Server error while completing execution.' });
  }
};

// GET /executions/:id/stream (A5 real-time SSE relay via Redis Pub/Sub)
const streamExecutionEvents = async (req, res) => {
  try {
    const executionRow = await findOwnedExecution(req.params.id, req.user.id, res);
    if (!executionRow) return;

    if (executionRow.status === 'success' || executionRow.status === 'failed') {
      initSseHeaders(res);
      writeSseFrame(res, 'execution:completed', {
        event: 'execution:completed',
        executionId: executionRow.id,
        workflowId: executionRow.workflow_id,
        ownerId: String(executionRow.user_id),
        status: executionRow.status,
        durationMs: Number(executionRow.duration_ms ?? 0),
        output: parseJsonValue(executionRow.output, null),
        ...(executionRow.error ? { error: executionRow.error } : {}),
        timestamp: toIsoTimestamp(executionRow.completed_at) || new Date().toISOString(),
      });
      return res.end();
    }

    await subscribeAndRelayChannel({
      req,
      res,
      channel: `flowforge:execution:${executionRow.id}`,
      userId: req.user.id,
      closeOnComplete: true,
    });
  } catch (error) {
    console.error('StreamExecutionEvents error:', error);
    if (!res.headersSent) {
      return res.status(500).json({ message: 'Server error while streaming execution events.' });
    }
    if (!res.writableEnded) {
      res.end();
    }
  }
};

// GET /executions/stream (A5 user-wide execution SSE relay)
const streamUserExecutions = async (req, res) => {
  try {
    await subscribeAndRelayChannel({
      req,
      res,
      channel: `flowforge:user:${req.user.id}:executions`,
      userId: req.user.id,
      closeOnComplete: false,
    });
  } catch (error) {
    console.error('StreamUserExecutions error:', error);
    if (!res.headersSent) {
      return res.status(500).json({ message: 'Server error while streaming user executions.' });
    }
    if (!res.writableEnded) {
      res.end();
    }
  }
};

module.exports = {
  executeWorkflow,
  handleInboundWebhook,
  listWebhookEvents,
  listExecutions,
  listWorkflowExecutions,
  getExecutionById,
  listExecutionSteps,
  streamExecutionEvents,
  streamUserExecutions,
  reportExecutionStep,
  completeExecution,
  findOwnedExecution,
  parseJsonValue,
  toIsoTimestamp,
};
