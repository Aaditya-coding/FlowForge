import { describe, it, expect } from 'vitest';
import {
  PALETTE_TYPES,
  WorkflowGraphSchema,
  AgentNodeConfigSchema,
  validateWorkflowGraph,
} from '../src/schemas/workflowGraphSchema.js';
import {
  createDefaultUserAgentScope,
  canAccessWorkflow,
  canUseTool,
} from '../src/auth/agentPermissions.js';

describe('B2 WorkflowGraphSchema & AgentNodeConfigSchema', () => {
  it('exposes exactly 14 palette node types', () => {
    expect(PALETTE_TYPES).toHaveLength(14);
  });

  it('validates a well-formed React Flow graph with trigger, agent, and action nodes', () => {
    const validGraph = {
      nodes: [
        {
          id: 'node-1',
          type: 'trigger',
          position: { x: 100, y: 150 },
          data: {
            label: 'Webhook Trigger',
            paletteType: 'webhook_trigger',
            config: { path: '/incoming-lead' },
          },
        },
        {
          id: 'node-2',
          type: 'agent',
          position: { x: 400, y: 150 },
          data: {
            label: 'Lead Qualifier Agent',
            paletteType: 'ai_agent',
            config: {
              prompt: 'Summarize the incoming lead and classify urgency.',
              model: 'gemini-2.5-flash',
              temperature: 0.4,
            },
          },
        },
        {
          id: 'node-3',
          type: 'action',
          position: { x: 700, y: 150 },
          data: {
            label: 'Notify Sales Slack',
            paletteType: 'slack_message',
            config: { channel: '#sales-leads' },
          },
        },
      ],
      edges: [
        { id: 'edge-1-2', source: 'node-1', target: 'node-2' },
        { id: 'edge-2-3', source: 'node-2', target: 'node-3', animated: true },
      ],
    };

    const parsed = validateWorkflowGraph(validGraph);
    expect(parsed.nodes).toHaveLength(3);
    expect(parsed.edges).toHaveLength(2);
  });

  it('rejects a node with an unknown paletteType', () => {
    const invalidPaletteGraph = {
      nodes: [
        {
          id: 'node-1',
          type: 'action',
          position: { x: 0, y: 0 },
          data: {
            label: 'Unknown Node',
            paletteType: 'bitcoin_miner',
            config: {},
          },
        },
      ],
      edges: [],
    };

    const result = WorkflowGraphSchema.safeParse(invalidPaletteGraph);
    expect(result.success).toBe(false);
  });

  it('rejects an agent node with an empty prompt or out-of-range temperature', () => {
    const badAgentConfig = AgentNodeConfigSchema.safeParse({
      prompt: '',
      model: 'gemini-2.5-flash',
      temperature: 2.5,
    });
    expect(badAgentConfig.success).toBe(false);

    const graphWithBadAgent = {
      nodes: [
        {
          id: 'agent-1',
          type: 'agent',
          position: { x: 50, y: 50 },
          data: {
            label: 'Broken Agent',
            paletteType: 'ai_agent',
            config: {
              prompt: '',
              model: 'gemini-2.5-flash',
              temperature: -0.5,
            },
          },
        },
      ],
      edges: [],
    };

    const graphResult = WorkflowGraphSchema.safeParse(graphWithBadAgent);
    expect(graphResult.success).toBe(false);
  });

  it('rejects edges referencing non-existent source or target node IDs', () => {
    const danglingEdgeGraph = {
      nodes: [
        {
          id: 'node-1',
          type: 'trigger',
          position: { x: 0, y: 0 },
          data: {
            label: 'Manual Start',
            paletteType: 'manual_trigger',
            config: {},
          },
        },
      ],
      edges: [
        {
          id: 'edge-broken',
          source: 'node-1',
          target: 'node-999',
        },
      ],
    };

    const result = WorkflowGraphSchema.safeParse(danglingEdgeGraph);
    expect(result.success).toBe(false);
  });

  it('rejects duplicate node IDs in the same workflow graph', () => {
    const duplicateNodeGraph = {
      nodes: [
        {
          id: 'dup-id',
          type: 'trigger',
          position: { x: 0, y: 0 },
          data: { label: 'First', paletteType: 'manual_trigger', config: {} },
        },
        {
          id: 'dup-id',
          type: 'action',
          position: { x: 200, y: 0 },
          data: { label: 'Second', paletteType: 'http_request', config: {} },
        },
      ],
      edges: [],
    };

    const result = WorkflowGraphSchema.safeParse(duplicateNodeGraph);
    expect(result.success).toBe(false);
  });
});

describe('UserAgentScope permissions', () => {
  it('enforces workflow and tool access per user', () => {
    const scope = createDefaultUserAgentScope(
      'user-123',
      ['wf-abc'],
      ['llm_prompt', 'http_request']
    );

    expect(canAccessWorkflow(scope, 'wf-abc')).toBe(true);
    expect(canAccessWorkflow(scope, 'wf-other')).toBe(false);
    expect(canUseTool(scope, 'http_request')).toBe(true);
    expect(canUseTool(scope, 'database_query')).toBe(false);
  });
});