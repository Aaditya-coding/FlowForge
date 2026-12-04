const db = require('../config/db');
const jsonata = require('jsonata');
const { CONDITION_OPERATORS } = require('../config/registry');
const { scheduleQueueClient } = require('../config/queue');
const {
  syncWorkflowScheduleOnSave,
  syncWorkflowScheduleOnStatusChange,
} = require('./scheduleController');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_STATUSES = new Set(['draft', 'active', 'paused']);
const VALID_CONDITION_OPERATORS = new Set(CONDITION_OPERATORS);
const WORKFLOW_COLUMNS =
  'id, user_id, name, description, status, trigger_type, schedule, error_handling, nodes, edges, created_at, updated_at';

/**
 * Maps a PostgreSQL workflows row to the Shared B2 Contract payload.
 */
const mapWorkflowRow = (row) => ({
  id: row.id,
  userId: String(row.user_id),
  name: row.name,
  description: row.description ?? '',
  status: row.status,
  trigger: row.trigger_type,
  schedule: row.schedule,
  errorHandling: row.error_handling,
  nodes: Array.isArray(row.nodes) ? row.nodes : [],
  edges: Array.isArray(row.edges) ? row.edges : [],
  updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
});

/**
 * Validates UUID format and checks workflow existence and ownership.
 * Sends 400/404/403 directly and returns null if checks fail.
 */
const findOwnedWorkflow = async (id, userId, res) => {
  if (!UUID_REGEX.test(id)) {
    res.status(400).json({ message: 'Invalid workflow ID format.' });
    return null;
  }

  const result = await db.query(
    `SELECT ${WORKFLOW_COLUMNS} FROM workflows WHERE id = $1`,
    [id]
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
};

/**
 * Checks whether a value is a non-null plain JSON object.
 */
const isPlainObject = (value) => Boolean(value && typeof value === 'object' && !Array.isArray(value));

const VALID_COMBINATORS = new Set(['and', 'or']);
const VALID_BACKOFF_STRATEGIES = new Set(['exponential', 'fixed', 'none']);

const validateSingleConditionRule = (rule, nodeId, { requireCondition = false } = {}) => {
  if (!isPlainObject(rule)) {
    return { error: `Condition rule on node '${nodeId}' must be an object.` };
  }

  const hasOperator = rule.operator !== undefined;
  const hasField = rule.field !== undefined;

  if (hasOperator) {
    if (typeof rule.operator !== 'string' || !VALID_CONDITION_OPERATORS.has(rule.operator)) {
      return {
        error: `Condition node '${nodeId}' uses unsupported operator '${rule.operator}'.`,
      };
    }
  }

  if (hasField && (typeof rule.field !== 'string' || rule.field.trim().length === 0)) {
    return {
      error: `Condition node '${nodeId}' requires a non-empty variable field path.`,
    };
  }

  if (hasOperator && !hasField) {
    return {
      error: `Condition node '${nodeId}' requires a variable field when an operator is selected.`,
    };
  }

  let hasNonEmptyExpression = false;
  if (rule.expression !== undefined) {
    if (typeof rule.expression !== 'string') {
      return { error: `Condition expression on node '${nodeId}' must be a string.` };
    }
    const trimmed = rule.expression.trim();
    if (!trimmed) {
      if (!hasField || !hasOperator) {
        return {
          error: `Condition node '${nodeId}' must include a non-empty expression or structured rule.`,
        };
      }
      return { valid: true };
    }
    try {
      jsonata(trimmed);
      hasNonEmptyExpression = true;
    } catch (err) {
      return {
        error: `Invalid condition syntax on node '${nodeId}': ${
          err instanceof Error ? err.message : 'Syntax error'
        }`,
      };
    }
  }

  if (requireCondition && !hasField && !hasNonEmptyExpression) {
    return {
      error: `Condition rule on node '${nodeId}' must specify a field or expression.`,
    };
  }

  return { valid: true };
};

const validateConditionRuleGroup = (group, nodeId, depth = 0) => {
  if (depth > 10) {
    return { error: `Condition ruleGroup on node '${nodeId}' exceeds maximum nesting depth.` };
  }
  if (!isPlainObject(group)) {
    return { error: `Condition ruleGroup on node '${nodeId}' must be an object.` };
  }
  if (typeof group.combinator !== 'string' || !VALID_COMBINATORS.has(group.combinator)) {
    return {
      error: `Condition ruleGroup on node '${nodeId}' must specify combinator 'and' or 'or'.`,
    };
  }
  if (!Array.isArray(group.rules) || group.rules.length === 0) {
    return {
      error: `Condition ruleGroup on node '${nodeId}' must contain a non-empty rules array.`,
    };
  }

  for (const item of group.rules) {
    if (isPlainObject(item) && ('combinator' in item || Array.isArray(item.rules))) {
      const nested = validateConditionRuleGroup(item, nodeId, depth + 1);
      if (nested.error) return nested;
    } else {
      const ruleResult = validateSingleConditionRule(item, nodeId, { requireCondition: true });
      if (ruleResult.error) return ruleResult;
    }
  }

  return { valid: true };
};

/**
 * Validates B5 and A2 condition node syntax (structured rules, nested ruleGroups, switch/case routes, and JSONata).
 */
const validateConditionNodeConfig = (node) => {
  if (node.type !== 'condition') return { valid: true };

  const config = isPlainObject(node.config) ? node.config : {};
  if (config.strategy !== undefined || Object.keys(config).length === 0) {
    return { valid: true };
  }

  if (config.mode === 'switch' || (config.cases !== undefined && config.cases !== null)) {
    if (!Array.isArray(config.cases) || config.cases.length === 0) {
      return {
        error: `Switch condition node '${node.id}' must define a non-empty cases array.`,
      };
    }
    if (
      config.defaultHandle !== undefined &&
      (typeof config.defaultHandle !== 'string' || config.defaultHandle.trim().length === 0)
    ) {
      return {
        error: `Switch condition node '${node.id}' defaultHandle must be a non-empty string.`,
      };
    }

    for (const candidate of config.cases) {
      if (!isPlainObject(candidate)) {
        return { error: `Each switch case on node '${node.id}' must be an object.` };
      }
      const handle = candidate.handle ?? candidate.id ?? candidate.label;
      if (typeof handle !== 'string' || handle.trim().length === 0) {
        return {
          error: `Each switch case on node '${node.id}' must specify a non-empty handle, id, or label.`,
        };
      }
      if (candidate.handle !== undefined && (typeof candidate.handle !== 'string' || !candidate.handle.trim())) {
        return {
          error: `Switch case handle on node '${node.id}' must be a non-empty string.`,
        };
      }

      if (candidate.ruleGroup !== undefined) {
        const groupRes = validateConditionRuleGroup(candidate.ruleGroup, node.id);
        if (groupRes.error) return groupRes;
      } else if (candidate.rules !== undefined) {
        const groupRes = validateConditionRuleGroup(
          { combinator: candidate.combinator ?? 'and', rules: candidate.rules },
          node.id
        );
        if (groupRes.error) return groupRes;
      } else {
        const ruleRes = validateSingleConditionRule(candidate, node.id, { requireCondition: true });
        if (ruleRes.error) return ruleRes;
      }
    }

    return { valid: true };
  }

  if (config.mode === 'group' || (config.ruleGroup !== undefined && config.ruleGroup !== null)) {
    const groupRes = validateConditionRuleGroup(config.ruleGroup, node.id);
    if (groupRes.error) return groupRes;
    if (config.expression !== undefined && typeof config.expression === 'string' && config.expression.trim()) {
      try {
        jsonata(config.expression.trim());
      } catch (err) {
        return {
          error: `Invalid condition syntax on node '${node.id}': ${
            err instanceof Error ? err.message : 'Syntax error'
          }`,
        };
      }
    }
    return { valid: true };
  }

  return validateSingleConditionRule(config, node.id);
};

/**
 * Validates optional A6 per-node retry policy fields while preserving all config attributes.
 */
const validateNodeRetryConfig = (node) => {
  const config = isPlainObject(node.config) ? node.config : null;
  if (!config) return { valid: true };

  if (config.retryOnFailure !== undefined && typeof config.retryOnFailure !== 'boolean') {
    return { error: `Node '${node.id}' retryOnFailure must be a boolean.` };
  }
  if (
    config.maxRetries !== undefined &&
    (typeof config.maxRetries !== 'number' || !Number.isFinite(config.maxRetries) || config.maxRetries < 0)
  ) {
    return { error: `Node '${node.id}' maxRetries must be a non-negative number.` };
  }
  if (
    config.retryDelayMs !== undefined &&
    (typeof config.retryDelayMs !== 'number' || !Number.isFinite(config.retryDelayMs) || config.retryDelayMs < 0)
  ) {
    return { error: `Node '${node.id}' retryDelayMs must be a non-negative number.` };
  }
  if (
    config.backoffStrategy !== undefined &&
    (typeof config.backoffStrategy !== 'string' ||
      !VALID_BACKOFF_STRATEGIES.has(config.backoffStrategy.toLowerCase()))
  ) {
    return {
      error: `Node '${node.id}' backoffStrategy must be 'exponential', 'fixed', or 'none'.`,
    };
  }
  if (
    config.retryOnErrors !== undefined &&
    typeof config.retryOnErrors !== 'string' &&
    !Array.isArray(config.retryOnErrors)
  ) {
    return { error: `Node '${node.id}' retryOnErrors must be a string or string array.` };
  }

  return { valid: true };
};

/**
 * Validates and normalizes workflow nodes so every node persists valid numeric (x, y) layout coordinates.
 */
const validateNodesLayout = (nodes) => {
  if (!Array.isArray(nodes)) {
    return { error: 'Nodes must be an array.' };
  }

  const sanitizedNodes = [];
  for (const node of nodes) {
    if (!isPlainObject(node) || typeof node.id !== 'string' || node.id.trim().length === 0) {
      return { error: 'Each node must be an object with a non-empty string id.' };
    }

    if (
      !isPlainObject(node.position) ||
      typeof node.position.x !== 'number' ||
      !Number.isFinite(node.position.x) ||
      typeof node.position.y !== 'number' ||
      !Number.isFinite(node.position.y)
    ) {
      return {
        error: 'Each node must include a valid position with numeric x and y coordinates.',
      };
    }

    const conditionValidation = validateConditionNodeConfig(node);
    if (conditionValidation.error) {
      return { error: conditionValidation.error };
    }

    const retryValidation = validateNodeRetryConfig(node);
    if (retryValidation.error) {
      return { error: retryValidation.error };
    }

    sanitizedNodes.push({
      ...node,
      position: {
        x: node.position.x,
        y: node.position.y,
      },
    });
  }

  return { nodes: sanitizedNodes };
};

/**
 * Validates workflow edges and optional React Flow handle metadata before JSONB persistence.
 */
const validateEdgesPayload = (edges) => {
  if (!Array.isArray(edges)) {
    return { error: 'Edges must be an array.' };
  }

  for (const edge of edges) {
    if (
      !isPlainObject(edge) ||
      typeof edge.id !== 'string' ||
      edge.id.trim().length === 0 ||
      typeof edge.source !== 'string' ||
      edge.source.trim().length === 0 ||
      typeof edge.target !== 'string' ||
      edge.target.trim().length === 0
    ) {
      return { error: 'Each edge must be an object with non-empty string id, source, and target.' };
    }

    const optionalFields = [edge.sourceHandle, edge.targetHandle, edge.condition];
    if (optionalFields.some((val) => val !== undefined && val !== null && typeof val !== 'string')) {
      return {
        error: 'Edge sourceHandle, targetHandle, and condition must be strings when provided.',
      };
    }
  }

  return { edges };
};

/**
 * Validates workflow request body fields for create and update handlers.
 */
const validateWorkflowPayload = (body, { isCreate }) => {
  if (!isPlainObject(body)) {
    return { error: 'Request body must be a JSON object.' };
  }

  const {
    name,
    description,
    status,
    trigger,
    trigger_type: triggerTypeSnake,
    schedule,
    errorHandling,
    error_handling: errorHandlingSnake,
    nodes,
    edges,
  } = body;

  if (isCreate || name !== undefined) {
    if (typeof name !== 'string' || name.trim().length === 0) {
      return { error: 'Workflow name must be a non-empty string.' };
    }
  }

  if (status !== undefined && (typeof status !== 'string' || !VALID_STATUSES.has(status))) {
    return { error: "Status must be one of 'draft', 'active', or 'paused'." };
  }

  let validatedNodes = nodes;
  if (nodes !== undefined) {
    const nodeResult = validateNodesLayout(nodes);
    if (nodeResult.error) return { error: nodeResult.error };
    validatedNodes = nodeResult.nodes;
  }

  let validatedEdges = edges;
  if (edges !== undefined) {
    const edgeResult = validateEdgesPayload(edges);
    if (edgeResult.error) return { error: edgeResult.error };
    validatedEdges = edgeResult.edges;
  }

  const resolvedTrigger = trigger !== undefined ? trigger : triggerTypeSnake;
  if (resolvedTrigger !== undefined && typeof resolvedTrigger !== 'string') {
    return { error: 'Trigger must be a string.' };
  }

  if (description !== undefined && typeof description !== 'string') {
    return { error: 'Description must be a string.' };
  }

  if (schedule !== undefined && typeof schedule !== 'string') {
    return { error: 'Schedule must be a string.' };
  }

  const resolvedErrorHandling =
    errorHandling !== undefined ? errorHandling : errorHandlingSnake;
  if (resolvedErrorHandling !== undefined && typeof resolvedErrorHandling !== 'string') {
    return { error: 'Error handling must be a string.' };
  }

  return {
    data: {
      name: name !== undefined ? name.trim() : undefined,
      description,
      status,
      trigger: resolvedTrigger,
      schedule,
      errorHandling: resolvedErrorHandling,
      nodes: validatedNodes,
      edges: validatedEdges,
    },
  };
};

// 1. List workflows owned by the authenticated user
const listWorkflows = async (req, res) => {
  try {
    const result = await db.query(
      `SELECT ${WORKFLOW_COLUMNS} FROM workflows WHERE user_id = $1 ORDER BY updated_at DESC`,
      [req.user.id]
    );

    return res.status(200).json(result.rows.map(mapWorkflowRow));
  } catch (error) {
    console.error('ListWorkflows error:', error);
    return res.status(500).json({ message: 'Server error while listing workflows.' });
  }
};

// 2. Get a single workflow by ID (user-scoped)
const getWorkflowById = async (req, res) => {
  try {
    const workflow = await findOwnedWorkflow(req.params.id, req.user.id, res);
    if (!workflow) return;

    return res.status(200).json(mapWorkflowRow(workflow));
  } catch (error) {
    console.error('GetWorkflowById error:', error);
    return res.status(500).json({ message: 'Server error while fetching workflow.' });
  }
};

// 3. Create a new workflow for the authenticated user
const createWorkflow = async (req, res) => {
  try {
    const { error, data } = validateWorkflowPayload(req.body, { isCreate: true });
    if (error) {
      return res.status(400).json({ message: error });
    }

    const result = await db.query(
      `INSERT INTO workflows (
        user_id,
        name,
        description,
        status,
        trigger_type,
        schedule,
        error_handling,
        nodes,
        edges
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
      RETURNING ${WORKFLOW_COLUMNS}`,
      [
        req.user.id,
        data.name,
        data.description ?? '',
        data.status ?? 'draft',
        data.trigger ?? 'Manual trigger',
        data.schedule ?? 'Trigger controlled',
        data.errorHandling ?? 'Stop and notify',
        JSON.stringify(data.nodes ?? []),
        JSON.stringify(data.edges ?? []),
      ]
    );

    const savedRow = result.rows[0];
    await syncWorkflowScheduleOnSave(savedRow);

    return res.status(201).json(mapWorkflowRow(savedRow));
  } catch (error) {
    console.error('CreateWorkflow error:', error);
    return res.status(500).json({ message: 'Server error while creating workflow.' });
  }
};

// 4. Update an existing workflow owned by the authenticated user
const updateWorkflow = async (req, res) => {
  try {
    const existing = await findOwnedWorkflow(req.params.id, req.user.id, res);
    if (!existing) return;

    const { error, data } = validateWorkflowPayload(req.body, { isCreate: false });
    if (error) {
      return res.status(400).json({ message: error });
    }

    const result = await db.query(
      `UPDATE workflows
       SET name = $1,
           description = $2,
           status = $3,
           trigger_type = $4,
           schedule = $5,
           error_handling = $6,
           nodes = $7::jsonb,
           edges = $8::jsonb,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $9 AND user_id = $10
       RETURNING ${WORKFLOW_COLUMNS}`,
      [
        data.name ?? existing.name,
        data.description ?? existing.description ?? '',
        data.status ?? existing.status,
        data.trigger ?? existing.trigger_type,
        data.schedule ?? existing.schedule,
        data.errorHandling ?? existing.error_handling,
        JSON.stringify(data.nodes ?? (Array.isArray(existing.nodes) ? existing.nodes : [])),
        JSON.stringify(data.edges ?? (Array.isArray(existing.edges) ? existing.edges : [])),
        existing.id,
        req.user.id,
      ]
    );

    const updatedRow = result.rows[0];
    await syncWorkflowScheduleOnSave(updatedRow);

    return res.status(200).json(mapWorkflowRow(updatedRow));
  } catch (error) {
    console.error('UpdateWorkflow error:', error);
    return res.status(500).json({ message: 'Server error while updating workflow.' });
  }
};

// 5. Update workflow status (A8: active / paused / draft) and sync BullMQ schedule
const updateWorkflowStatus = async (req, res) => {
  try {
    const existing = await findOwnedWorkflow(req.params.id, req.user.id, res);
    if (!existing) return;

    const { status } = req.body || {};
    if (typeof status !== 'string' || !VALID_STATUSES.has(status)) {
      return res.status(400).json({ message: "Status must be one of 'draft', 'active', or 'paused'." });
    }

    const result = await db.query(
      `UPDATE workflows
       SET status = $1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND user_id = $3
       RETURNING ${WORKFLOW_COLUMNS}`,
      [status, existing.id, req.user.id]
    );

    const updatedRow = result.rows[0];
    await syncWorkflowScheduleOnStatusChange(updatedRow);

    return res.status(200).json(mapWorkflowRow(updatedRow));
  } catch (error) {
    console.error('UpdateWorkflowStatus error:', error);
    return res.status(500).json({ message: 'Server error while updating workflow status.' });
  }
};

// 6. Deep-clone an owned workflow into a fresh draft with zero execution history (A8)
const duplicateWorkflow = async (req, res) => {
  try {
    const existing = await findOwnedWorkflow(req.params.id, req.user.id, res);
    if (!existing) return;

    const clonedNodes = JSON.parse(
      JSON.stringify(Array.isArray(existing.nodes) ? existing.nodes : [])
    );
    const clonedEdges = JSON.parse(
      JSON.stringify(Array.isArray(existing.edges) ? existing.edges : [])
    );

    const result = await db.query(
      `INSERT INTO workflows (
        user_id,
        name,
        description,
        status,
        trigger_type,
        schedule,
        error_handling,
        nodes,
        edges
      ) VALUES ($1, $2, $3, 'draft', $4, $5, $6, $7::jsonb, $8::jsonb)
      RETURNING ${WORKFLOW_COLUMNS}`,
      [
        req.user.id,
        `${existing.name} copy`,
        existing.description ?? '',
        existing.trigger_type ?? 'Manual trigger',
        existing.schedule ?? 'Trigger controlled',
        existing.error_handling ?? 'Stop and notify',
        JSON.stringify(clonedNodes),
        JSON.stringify(clonedEdges),
      ]
    );

    return res.status(201).json(mapWorkflowRow(result.rows[0]));
  } catch (error) {
    console.error('DuplicateWorkflow error:', error);
    return res.status(500).json({ message: 'Server error while duplicating workflow.' });
  }
};

// 7. Delete an existing workflow owned by the authenticated user (A8)
const deleteWorkflow = async (req, res) => {
  try {
    const existing = await findOwnedWorkflow(req.params.id, req.user.id, res);
    if (!existing) return;

    await scheduleQueueClient.removeWorkflowSchedule(existing.id);

    await db.query('DELETE FROM workflows WHERE id = $1 AND user_id = $2', [
      existing.id,
      req.user.id,
    ]);

    return res.status(200).json({ message: 'Workflow deleted successfully' });
  } catch (error) {
    console.error('DeleteWorkflow error:', error);
    return res.status(500).json({ message: 'Server error while deleting workflow.' });
  }
};

module.exports = {
  listWorkflows,
  getWorkflowById,
  createWorkflow,
  updateWorkflow,
  updateWorkflowStatus,
  duplicateWorkflow,
  deleteWorkflow,
  findOwnedWorkflow,
  mapWorkflowRow,
  UUID_REGEX,
  WORKFLOW_COLUMNS,
};
