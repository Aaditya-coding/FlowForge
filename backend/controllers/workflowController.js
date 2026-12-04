const db = require('../config/db');
const jsonata = require('jsonata');
const { CONDITION_OPERATORS } = require('../config/registry');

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

/**
 * Validates B5 condition node syntax (structured rules and JSONata expression) on save.
 */
const validateConditionNodeConfig = (node) => {
  if (node.type !== 'condition') return { valid: true };

  const config = isPlainObject(node.config) ? node.config : {};
  if (config.strategy !== undefined || Object.keys(config).length === 0) {
    return { valid: true };
  }

  const hasOperator = config.operator !== undefined;
  const hasField = config.field !== undefined;

  if (hasOperator) {
    if (typeof config.operator !== 'string' || !VALID_CONDITION_OPERATORS.has(config.operator)) {
      return {
        error: `Condition node '${node.id}' uses unsupported operator '${config.operator}'.`,
      };
    }
  }

  if (hasField && (typeof config.field !== 'string' || config.field.trim().length === 0)) {
    return {
      error: `Condition node '${node.id}' requires a non-empty variable field path.`,
    };
  }

  if (hasOperator && !hasField) {
    return {
      error: `Condition node '${node.id}' requires a variable field when an operator is selected.`,
    };
  }

  if (config.expression !== undefined) {
    if (typeof config.expression !== 'string') {
      return { error: `Condition expression on node '${node.id}' must be a string.` };
    }
    const trimmed = config.expression.trim();
    if (!trimmed) {
      if (!hasField || !hasOperator) {
        return {
          error: `Condition node '${node.id}' must include a non-empty expression or structured rule.`,
        };
      }
      return { valid: true };
    }
    try {
      jsonata(trimmed);
    } catch (err) {
      return {
        error: `Invalid condition syntax on node '${node.id}': ${
          err instanceof Error ? err.message : 'Syntax error'
        }`,
      };
    }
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

    return res.status(201).json(mapWorkflowRow(result.rows[0]));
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

    return res.status(200).json(mapWorkflowRow(result.rows[0]));
  } catch (error) {
    console.error('UpdateWorkflow error:', error);
    return res.status(500).json({ message: 'Server error while updating workflow.' });
  }
};

// 5. Delete an existing workflow owned by the authenticated user
const deleteWorkflow = async (req, res) => {
  try {
    const existing = await findOwnedWorkflow(req.params.id, req.user.id, res);
    if (!existing) return;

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
  deleteWorkflow,
  findOwnedWorkflow,
  mapWorkflowRow,
  UUID_REGEX,
  WORKFLOW_COLUMNS,
};
