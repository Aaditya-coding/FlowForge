const db = require('../config/db');
const { executionQueueClient, scheduleQueueClient } = require('../config/queue');
const {
  DEFAULT_TIMEZONE,
  extractScheduleConfigFromWorkflow,
  getNextCronRun,
  isValidCronExpression,
  isValidTimezone,
} = require('../utils/cronHelper');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SCHEDULE_COLUMNS =
  'id, workflow_id, user_id, cron, timezone, enabled, next_run_at, last_run_at, created_at, updated_at';

const toIso = (val) => (val instanceof Date ? val.toISOString() : val ?? null);

const mapScheduleRow = (row) => ({
  id: row.id,
  workflowId: row.workflow_id,
  userId: String(row.user_id),
  cron: row.cron,
  timezone: row.timezone || DEFAULT_TIMEZONE,
  enabled: Boolean(row.enabled),
  nextRunAt: toIso(row.next_run_at),
  lastRunAt: toIso(row.last_run_at),
  createdAt: toIso(row.created_at),
  updatedAt: toIso(row.updated_at),
});

async function findOwnedWorkflowRow(workflowId, userId, res) {
  if (!UUID_REGEX.test(workflowId)) {
    res.status(400).json({ message: 'Invalid workflow ID format.' });
    return null;
  }
  const result = await db.query(
    'SELECT id, user_id, name, description, status, trigger_type, schedule, error_handling, nodes, edges, created_at, updated_at FROM workflows WHERE id = $1',
    [workflowId]
  );
  if (result.rows.length === 0) {
    res.status(404).json({ message: 'Workflow not found.' });
    return null;
  }
  const workflow = result.rows[0];
  if (String(workflow.user_id) !== String(userId)) {
    res.status(403).json({ message: 'Forbidden: You do not have access to this workflow.' });
    return null;
  }
  return workflow;
}

async function upsertScheduleRecord({ workflowId, userId, cron, timezone = DEFAULT_TIMEZONE, enabled = true, workflowStatus = 'draft' }) {
  const nextRun = enabled ? getNextCronRun(cron, timezone) : null;
  const result = await db.query(
    `INSERT INTO schedules (workflow_id, user_id, cron, timezone, enabled, next_run_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (workflow_id) DO UPDATE SET
       cron = EXCLUDED.cron,
       timezone = EXCLUDED.timezone,
       enabled = EXCLUDED.enabled,
       next_run_at = EXCLUDED.next_run_at,
       updated_at = NOW()
     RETURNING ${SCHEDULE_COLUMNS}`,
    [workflowId, userId, cron, timezone, enabled, nextRun]
  );

  try {
    await scheduleQueueClient.syncWorkflowSchedule({
      workflowId,
      userId,
      cron,
      timezone,
      enabled,
      status: workflowStatus,
    });
  } catch (err) {
    console.warn('Schedule queue sync warning:', err instanceof Error ? err.message : err);
  }

  return mapScheduleRow(result.rows[0]);
}

/**
 * Syncs `schedules` table and BullMQ repeatable job when a workflow is created or updated.
 */
async function syncWorkflowScheduleOnSave(workflowRow) {
  const scheduleConfig = extractScheduleConfigFromWorkflow(workflowRow);
  if (!scheduleConfig) {
    return null;
  }

  return upsertScheduleRecord({
    workflowId: workflowRow.id,
    userId: workflowRow.user_id,
    cron: scheduleConfig.cron,
    timezone: scheduleConfig.timezone,
    enabled: scheduleConfig.enabled,
    workflowStatus: workflowRow.status,
  });
}

/**
 * Pauses or resumes BullMQ repeatable schedule jobs when workflow status changes (A8/A3).
 */
async function syncWorkflowScheduleOnStatusChange(workflowRow) {
  const existing = await db.query(
    `SELECT ${SCHEDULE_COLUMNS} FROM schedules WHERE workflow_id = $1`,
    [workflowRow.id]
  );

  if (existing.rows.length > 0) {
    const row = existing.rows[0];
    const shouldBeEnabled = Boolean(row.enabled);
    const nextRun = shouldBeEnabled && workflowRow.status === 'active'
      ? getNextCronRun(row.cron, row.timezone)
      : row.next_run_at;

    await db.query(
      'UPDATE schedules SET next_run_at = $1, updated_at = NOW() WHERE id = $2',
      [nextRun, row.id]
    );

    try {
      await scheduleQueueClient.syncWorkflowSchedule({
        workflowId: workflowRow.id,
        userId: workflowRow.user_id,
        cron: row.cron,
        timezone: row.timezone,
        enabled: shouldBeEnabled,
        status: workflowRow.status,
      });
    } catch (err) {
      console.warn('Schedule status sync warning:', err instanceof Error ? err.message : err);
    }

    return mapScheduleRow({ ...row, next_run_at: nextRun });
  }

  return syncWorkflowScheduleOnSave(workflowRow);
}

// GET /schedules
const listSchedules = async (req, res) => {
  try {
    const result = await db.query(
      `SELECT ${SCHEDULE_COLUMNS} FROM schedules WHERE user_id = $1 ORDER BY updated_at DESC`,
      [req.user.id]
    );
    return res.status(200).json(result.rows.map(mapScheduleRow));
  } catch (error) {
    console.error('ListSchedules error:', error);
    return res.status(500).json({ message: 'Server error while listing schedules.' });
  }
};

// GET /workflows/:id/schedule
const getWorkflowSchedule = async (req, res) => {
  try {
    const workflow = await findOwnedWorkflowRow(req.params.id, req.user.id, res);
    if (!workflow) return;

    const result = await db.query(
      `SELECT ${SCHEDULE_COLUMNS} FROM schedules WHERE workflow_id = $1 AND user_id = $2`,
      [workflow.id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Schedule not found for this workflow.' });
    }
    return res.status(200).json(mapScheduleRow(result.rows[0]));
  } catch (error) {
    console.error('GetWorkflowSchedule error:', error);
    return res.status(500).json({ message: 'Server error while fetching schedule.' });
  }
};

// PUT / POST /workflows/:id/schedule
const upsertWorkflowSchedule = async (req, res) => {
  try {
    const workflow = await findOwnedWorkflowRow(req.params.id, req.user.id, res);
    if (!workflow) return;

    const { cron, timezone = DEFAULT_TIMEZONE, enabled = true } = req.body || {};
    if (!isValidCronExpression(cron)) {
      return res.status(400).json({ message: 'Invalid 5-field cron expression.' });
    }
    if (!isValidTimezone(timezone)) {
      return res.status(400).json({ message: 'Invalid IANA timezone identifier.' });
    }
    if (typeof enabled !== 'boolean') {
      return res.status(400).json({ message: 'Schedule enabled must be a boolean.' });
    }

    await db.query(
      `UPDATE workflows SET trigger_type = 'Schedule', schedule = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 AND user_id = $3`,
      [cron.trim(), workflow.id, req.user.id]
    );

    const saved = await upsertScheduleRecord({
      workflowId: workflow.id,
      userId: req.user.id,
      cron: cron.trim(),
      timezone: timezone.trim(),
      enabled,
      workflowStatus: workflow.status,
    });

    return res.status(req.method === 'POST' ? 201 : 200).json(saved);
  } catch (error) {
    console.error('UpsertWorkflowSchedule error:', error);
    return res.status(500).json({ message: 'Server error while saving schedule.' });
  }
};

// DELETE /workflows/:id/schedule
const deleteWorkflowSchedule = async (req, res) => {
  try {
    const workflow = await findOwnedWorkflowRow(req.params.id, req.user.id, res);
    if (!workflow) return;

    await scheduleQueueClient.removeWorkflowSchedule(workflow.id);
    await db.query('DELETE FROM schedules WHERE workflow_id = $1 AND user_id = $2', [
      workflow.id,
      req.user.id,
    ]);

    return res.status(200).json({ message: 'Schedule deleted successfully' });
  } catch (error) {
    console.error('DeleteWorkflowSchedule error:', error);
    return res.status(500).json({ message: 'Server error while deleting schedule.' });
  }
};

// PATCH /schedules/:id
const updateScheduleById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ message: 'Invalid schedule ID format.' });
    }

    const found = await db.query(`SELECT ${SCHEDULE_COLUMNS} FROM schedules WHERE id = $1`, [id]);
    if (found.rows.length === 0) {
      return res.status(404).json({ message: 'Schedule not found.' });
    }
    const existing = found.rows[0];
    if (String(existing.user_id) !== String(req.user.id)) {
      return res.status(403).json({ message: 'Forbidden: You do not have access to this schedule.' });
    }

    const nextCron = req.body?.cron !== undefined ? String(req.body.cron).trim() : existing.cron;
    const nextTimezone =
      req.body?.timezone !== undefined ? String(req.body.timezone).trim() : existing.timezone;
    const nextEnabled =
      req.body?.enabled !== undefined ? req.body.enabled : Boolean(existing.enabled);

    if (!isValidCronExpression(nextCron)) {
      return res.status(400).json({ message: 'Invalid 5-field cron expression.' });
    }
    if (!isValidTimezone(nextTimezone)) {
      return res.status(400).json({ message: 'Invalid IANA timezone identifier.' });
    }
    if (typeof nextEnabled !== 'boolean') {
      return res.status(400).json({ message: 'Schedule enabled must be a boolean.' });
    }

    const wfRes = await db.query('SELECT status FROM workflows WHERE id = $1', [existing.workflow_id]);
    const workflowStatus = wfRes.rows[0]?.status ?? 'draft';

    const saved = await upsertScheduleRecord({
      workflowId: existing.workflow_id,
      userId: req.user.id,
      cron: nextCron,
      timezone: nextTimezone,
      enabled: nextEnabled,
      workflowStatus,
    });

    return res.status(200).json(saved);
  } catch (error) {
    console.error('UpdateScheduleById error:', error);
    return res.status(500).json({ message: 'Server error while updating schedule.' });
  }
};

// DELETE /schedules/:id
const deleteScheduleById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ message: 'Invalid schedule ID format.' });
    }

    const found = await db.query(`SELECT ${SCHEDULE_COLUMNS} FROM schedules WHERE id = $1`, [id]);
    if (found.rows.length === 0) {
      return res.status(404).json({ message: 'Schedule not found.' });
    }
    const existing = found.rows[0];
    if (String(existing.user_id) !== String(req.user.id)) {
      return res.status(403).json({ message: 'Forbidden: You do not have access to this schedule.' });
    }

    await scheduleQueueClient.removeWorkflowSchedule(existing.workflow_id);
    await db.query('DELETE FROM schedules WHERE id = $1 AND user_id = $2', [id, req.user.id]);

    return res.status(200).json({ message: 'Schedule deleted successfully' });
  } catch (error) {
    console.error('DeleteScheduleById error:', error);
    return res.status(500).json({ message: 'Server error while deleting schedule.' });
  }
};

/**
 * Triggered by BullMQ repeatable schedule worker to enqueue a `scheduled` workflow execution.
 */
async function handleScheduledTick({ workflowId }) {
  const wfRes = await db.query(
    'SELECT id, user_id, name, description, status, trigger_type, schedule, error_handling, nodes, edges, updated_at FROM workflows WHERE id = $1',
    [workflowId]
  );
  if (wfRes.rows.length === 0) return;
  const workflowRow = wfRes.rows[0];
  if (workflowRow.status !== 'active') return;

  const schedRes = await db.query(
    `SELECT ${SCHEDULE_COLUMNS} FROM schedules WHERE workflow_id = $1`,
    [workflowId]
  );
  const schedRow = schedRes.rows[0];
  if (schedRow && !schedRow.enabled) return;

  const cron = schedRow?.cron ?? workflowRow.schedule;
  const timezone = schedRow?.timezone ?? DEFAULT_TIMEZONE;
  const nextRun = cron ? getNextCronRun(cron, timezone) : null;

  if (schedRow) {
    await db.query(
      'UPDATE schedules SET last_run_at = NOW(), next_run_at = $1, updated_at = NOW() WHERE id = $2',
      [nextRun, schedRow.id]
    );
  }

  const triggerPayload = {
    scheduled: true,
    cron,
    timezone,
    firedAt: new Date().toISOString(),
  };

  const execRes = await db.query(
    `INSERT INTO executions (workflow_id, user_id, status, trigger_type, trigger_payload, started_at)
     VALUES ($1, $2, 'running', 'scheduled', $3::jsonb, CURRENT_TIMESTAMP)
     RETURNING id`,
    [workflowRow.id, workflowRow.user_id, JSON.stringify(triggerPayload)]
  );
  const executionId = execRes.rows[0].id;

  await executionQueueClient.enqueueExecution({
    executionId,
    workflowId: workflowRow.id,
    ownerId: String(workflowRow.user_id),
    triggerType: 'scheduled',
    triggerPayload,
    workflow: {
      id: workflowRow.id,
      userId: String(workflowRow.user_id),
      name: workflowRow.name,
      description: workflowRow.description ?? '',
      status: workflowRow.status,
      trigger: workflowRow.trigger_type,
      schedule: workflowRow.schedule,
      errorHandling: workflowRow.error_handling,
      nodes: Array.isArray(workflowRow.nodes) ? workflowRow.nodes : [],
      edges: Array.isArray(workflowRow.edges) ? workflowRow.edges : [],
      updatedAt: toIso(workflowRow.updated_at),
    },
  });
}

module.exports = {
  listSchedules,
  getWorkflowSchedule,
  upsertWorkflowSchedule,
  deleteWorkflowSchedule,
  updateScheduleById,
  deleteScheduleById,
  syncWorkflowScheduleOnSave,
  syncWorkflowScheduleOnStatusChange,
  handleScheduledTick,
  mapScheduleRow,
};
