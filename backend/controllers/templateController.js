const path = require('path');
const { pathToFileURL } = require('url');
const db = require('../config/db');
const { mapWorkflowRow, UUID_REGEX, WORKFLOW_COLUMNS } = require('./workflowController');

const TEMPLATE_COLUMNS =
  'id, user_id, name, description, category, phase, trigger_type, node_count, tags, steps, connections, definition, is_public, created_at';

const parseJson = (value, fallback) => {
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

const toIso = (val) => (val instanceof Date ? val.toISOString() : val ?? null);

const mapTemplateRow = (row) => {
  const steps = parseJson(row.steps, []);
  const connections = parseJson(row.connections, []);
  const definition = parseJson(row.definition, null);
  return {
    id: row.id,
    ...(row.user_id !== null && row.user_id !== undefined ? { userId: String(row.user_id) } : {}),
    name: row.name,
    description: row.description ?? '',
    category: row.category ?? 'Operations',
    phase: Number(row.phase ?? 2),
    nodeCount: Number(row.node_count ?? (Array.isArray(steps) ? steps.length : 0)),
    tags: Array.isArray(row.tags) ? row.tags : [],
    trigger: row.trigger_type ?? 'Manual trigger',
    steps: Array.isArray(steps) ? steps : [],
    connections: Array.isArray(connections) ? connections : [],
    ...(definition ? { definition } : {}),
    isPublic: Boolean(row.is_public),
    createdAt: toIso(row.created_at),
  };
};

/**
 * Fallback deterministic scorer matching `@flowforge/ai`'s `scoreTemplatesFromHistory`
 * when `@flowforge/ai` has not been compiled to `ai/dist/index.js` in standalone backend runs.
 */
function fallbackRecommendTemplates({ workflows, executions, templates, limit = 3 }) {
  if (!Array.isArray(templates) || templates.length === 0 || limit <= 0) return [];

  const triggerCounts = new Map();
  const nodeTypeCounts = new Map();
  const tokens = new Set();

  for (const wf of workflows) {
    const trig = String(wf.trigger || '').toLowerCase();
    triggerCounts.set(trig, (triggerCounts.get(trig) ?? 0) + 1);
    for (const nt of wf.nodeTypes || []) {
      const normalized = String(nt).toLowerCase();
      nodeTypeCounts.set(normalized, (nodeTypeCounts.get(normalized) ?? 0) + 1);
    }
    for (const text of [wf.name, ...(wf.labels || [])]) {
      for (const word of String(text || '').toLowerCase().split(/[^a-z0-9]+/)) {
        if (word.length >= 3) tokens.add(word);
      }
    }
  }

  let failedExecutions = 0;
  let scheduledExecutions = 0;
  let webhookExecutions = 0;
  for (const exec of executions) {
    if (exec.status === 'failed') failedExecutions += 1;
    if (exec.triggerType === 'scheduled' || exec.triggerType === 'schedule') scheduledExecutions += 1;
    if (exec.triggerType === 'webhook') webhookExecutions += 1;
  }

  return templates
    .map((template, index) => {
      let rawScore = 0.2;
      const reasons = [];
      const trigKey = String(template.trigger || '').toLowerCase();

      if (
        (triggerCounts.get(trigKey) ?? 0) > 0 ||
        (trigKey.includes('webhook') && webhookExecutions > 0) ||
        (trigKey.includes('schedule') && scheduledExecutions > 0)
      ) {
        rawScore += 0.28;
        reasons.push(`matches your frequent ${template.trigger} workflows`);
      }

      const stepOverlap = (template.stepTypes || []).filter(
        (type) => (nodeTypeCounts.get(String(type).toLowerCase()) ?? 0) > 0
      );
      if (stepOverlap.length > 0) {
        rawScore += Math.min(0.25, stepOverlap.length * 0.1);
        reasons.push(`uses ${Array.from(new Set(stepOverlap)).join(', ')} steps`);
      }

      const templateText = `${template.name} ${template.description} ${template.category} ${(template.tags || []).join(' ')}`.toLowerCase();
      const matchedKeywords = Array.from(tokens).filter((tok) => templateText.includes(tok));
      if (matchedKeywords.length > 0) {
        rawScore += Math.min(0.2, matchedKeywords.length * 0.08);
        reasons.push(`aligns with your ${matchedKeywords.slice(0, 2).join(' & ')} workflows`);
      }

      if (
        failedExecutions > 0 &&
        (templateText.includes('retry') ||
          templateText.includes('alert') ||
          templateText.includes('error') ||
          templateText.includes('monitor'))
      ) {
        rawScore += 0.25;
        reasons.push(
          `helps harden reliability after ${failedExecutions} failed run${failedExecutions === 1 ? '' : 's'}`
        );
      }

      const score = Number(Math.min(0.99, rawScore + Math.max(0, 0.05 - index * 0.005)).toFixed(3));
      const reason = reasons.length
        ? `Recommended because it ${reasons.join(' and ')}.`
        : `Starter ${template.category} template using a ${template.trigger} trigger.`;

      return {
        templateId: template.id,
        name: template.name,
        score,
        reason,
        source: 'heuristic',
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

const templateAiBridge = {
  async recommend(input) {
    try {
      const aiEntry = path.resolve(__dirname, '../../ai/dist/index.js');
      const aiModule = await import(pathToFileURL(aiEntry).href);
      if (typeof aiModule.recommendTemplatesForUser === 'function') {
        return await aiModule.recommendTemplatesForUser(input);
      }
    } catch {
      // Fall back to local deterministic scorer when @flowforge/ai dist is not built yet.
    }
    return fallbackRecommendTemplates(input);
  },
};

function buildNodesAndEdgesFromTemplate(templateRow) {
  const definition = parseJson(templateRow.definition, null);
  if (
    definition &&
    typeof definition === 'object' &&
    Array.isArray(definition.nodes) &&
    definition.nodes.length > 0
  ) {
    return {
      nodes: JSON.parse(JSON.stringify(definition.nodes)),
      edges: Array.isArray(definition.edges) ? JSON.parse(JSON.stringify(definition.edges)) : [],
    };
  }

  const steps = parseJson(templateRow.steps, []);
  const nodes = (Array.isArray(steps) ? steps : []).map((step, index) => {
    const type = step?.type || (index === 0 ? 'trigger' : 'action');
    const label = step?.label || `Step ${index + 1}`;
    let config = {};
    if (type === 'api') {
      config = { method: 'GET', url: '' };
    } else if (type === 'condition') {
      config = {
        field: 'payload.status',
        operator: 'equals',
        value: 'ready',
        expression: "payload.status = 'ready'",
      };
    } else if (type === 'agent') {
      config = { prompt: 'Configure AI instructions' };
    }

    return {
      id: `node_${index + 1}`,
      type,
      label,
      position: { x: 80 + index * 230, y: type === 'condition' ? 130 : 180 },
      config,
    };
  });

  const edges = nodes.slice(1).map((node, index) => ({
    id: `edge_${index + 1}`,
    source: nodes[index].id,
    target: node.id,
    ...(nodes[index].type === 'condition'
      ? { sourceHandle: 'true', condition: 'True' }
      : {}),
  }));

  return { nodes, edges };
}

// GET /templates
const listTemplates = async (req, res) => {
  try {
    const result = await db.query(
      `SELECT ${TEMPLATE_COLUMNS}
       FROM templates
       WHERE is_public = true OR user_id = $1
       ORDER BY (user_id = $1) DESC NULLS LAST, created_at ASC`,
      [req.user.id]
    );

    return res.status(200).json(result.rows.map(mapTemplateRow));
  } catch (error) {
    console.error('ListTemplates error:', error);
    return res.status(500).json({ message: 'Server error while listing templates.' });
  }
};

// POST /templates
const createTemplate = async (req, res) => {
  try {
    const body = req.body || {};
    const {
      name,
      description = '',
      category = 'Operations',
      phase = 2,
      nodeCount,
      node_count: nodeCountSnake,
      tags = [],
      trigger,
      trigger_type: triggerTypeSnake,
      steps = [],
      connections = [],
      definition = null,
      isPublic,
      is_public: isPublicSnake,
    } = body;

    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ message: 'Template name must be a non-empty string.' });
    }
    if (!Array.isArray(steps)) {
      return res.status(400).json({ message: 'Template steps must be an array.' });
    }
    if (!Array.isArray(tags)) {
      return res.status(400).json({ message: 'Template tags must be an array.' });
    }
    if (!Array.isArray(connections)) {
      return res.status(400).json({ message: 'Template connections must be an array.' });
    }
    if (
      definition !== null &&
      definition !== undefined &&
      (typeof definition !== 'object' ||
        Array.isArray(definition) ||
        !Array.isArray(definition.nodes) ||
        !Array.isArray(definition.edges))
    ) {
      return res
        .status(400)
        .json({ message: 'Template definition must be an object with nodes and edges arrays.' });
    }

    const resolvedPhase = Number.isInteger(Number(phase)) && [1, 2, 3].includes(Number(phase))
      ? Number(phase)
      : 2;
    const resolvedTrigger =
      typeof (trigger ?? triggerTypeSnake) === 'string' && (trigger ?? triggerTypeSnake).trim()
        ? String(trigger ?? triggerTypeSnake).trim()
        : 'Manual trigger';
    const resolvedNodeCount =
      nodeCount ?? nodeCountSnake ?? (definition?.nodes?.length || steps.length || 0);
    const resolvedIsPublic = Boolean(isPublic ?? isPublicSnake ?? false);

    const result = await db.query(
      `INSERT INTO templates (
        user_id,
        name,
        description,
        category,
        phase,
        trigger_type,
        node_count,
        tags,
        steps,
        connections,
        definition,
        is_public
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11::jsonb, $12)
      RETURNING ${TEMPLATE_COLUMNS}`,
      [
        req.user.id,
        name.trim(),
        String(description ?? ''),
        String(category || 'Operations'),
        resolvedPhase,
        resolvedTrigger,
        Math.max(0, Math.round(Number(resolvedNodeCount) || 0)),
        tags.map((t) => String(t)),
        JSON.stringify(steps),
        JSON.stringify(connections),
        definition ? JSON.stringify(definition) : null,
        resolvedIsPublic,
      ]
    );

    return res.status(201).json(mapTemplateRow(result.rows[0]));
  } catch (error) {
    console.error('CreateTemplate error:', error);
    return res.status(500).json({ message: 'Server error while creating template.' });
  }
};

// POST /templates/:id/clone
const cloneTemplate = async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ message: 'Invalid template ID format.' });
    }

    const found = await db.query(`SELECT ${TEMPLATE_COLUMNS} FROM templates WHERE id = $1`, [id]);
    if (found.rows.length === 0) {
      return res.status(404).json({ message: 'Template not found.' });
    }

    const templateRow = found.rows[0];
    if (!templateRow.is_public && String(templateRow.user_id) !== String(req.user.id)) {
      return res.status(403).json({ message: 'Forbidden: You do not have access to this template.' });
    }

    const { nodes, edges } = buildNodesAndEdgesFromTemplate(templateRow);

    const created = await db.query(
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
      ) VALUES ($1, $2, $3, 'draft', $4, 'Trigger controlled', 'Stop and notify', $5::jsonb, $6::jsonb)
      RETURNING ${WORKFLOW_COLUMNS}`,
      [
        req.user.id,
        templateRow.name,
        templateRow.description ?? '',
        templateRow.trigger_type ?? 'Manual trigger',
        JSON.stringify(nodes),
        JSON.stringify(edges),
      ]
    );

    return res.status(201).json(mapWorkflowRow(created.rows[0]));
  } catch (error) {
    console.error('CloneTemplate error:', error);
    return res.status(500).json({ message: 'Server error while cloning template.' });
  }
};

// GET /templates/recommended
const getRecommendedTemplates = async (req, res) => {
  try {
    const [wfResult, execResult, tmplResult] = await Promise.all([
      db.query(
        'SELECT id, name, trigger_type, status, nodes FROM workflows WHERE user_id = $1 ORDER BY updated_at DESC',
        [req.user.id]
      ),
      db.query(
        'SELECT workflow_id, status, trigger_type FROM executions WHERE user_id = $1 ORDER BY started_at DESC LIMIT 50',
        [req.user.id]
      ),
      db.query(
        `SELECT ${TEMPLATE_COLUMNS} FROM templates WHERE is_public = true OR user_id = $1 ORDER BY created_at ASC`,
        [req.user.id]
      ),
    ]);

    const workflows = wfResult.rows.map((row) => {
      const nodes = Array.isArray(row.nodes) ? row.nodes : [];
      return {
        id: row.id,
        name: row.name,
        trigger: row.trigger_type || 'Manual',
        status: row.status || 'active',
        nodeTypes: nodes.map((n) => String(n?.type || 'action')),
        labels: nodes.map((n) => String(n?.label || '')).filter(Boolean),
      };
    });

    const executions = execResult.rows.map((row) => ({
      workflowId: row.workflow_id,
      status: row.status,
      ...(row.trigger_type ? { triggerType: row.trigger_type } : {}),
    }));

    const templates = tmplResult.rows.map((row) => {
      const steps = parseJson(row.steps, []);
      return {
        id: row.id,
        name: row.name,
        description: row.description ?? '',
        category: row.category ?? 'Operations',
        trigger: row.trigger_type ?? 'Webhook',
        tags: Array.isArray(row.tags) ? row.tags : [],
        stepTypes: (Array.isArray(steps) ? steps : []).map((s) => String(s?.type || 'action')),
      };
    });

    const recommendations = await templateAiBridge.recommend({
      userId: String(req.user.id),
      workflows,
      executions,
      templates,
      limit: 3,
    });

    return res.status(200).json(recommendations);
  } catch (error) {
    console.error('GetRecommendedTemplates error:', error);
    return res.status(500).json({ message: 'Server error while recommending templates.' });
  }
};

module.exports = {
  listTemplates,
  createTemplate,
  cloneTemplate,
  getRecommendedTemplates,
  templateAiBridge,
  mapTemplateRow,
};
