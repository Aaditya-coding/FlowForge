import { describe, expect, it } from 'vitest';
import {
  recommendTemplatesForUser,
  scoreTemplatesFromHistory,
  type TemplateCandidate,
} from '../src/recommendations/templateRecommender.js';

const sampleTemplates: TemplateCandidate[] = [
  {
    id: 'tmpl_digest',
    name: 'Weekly analytics summary email',
    description: 'Summarizes weekly runs and sends email digest on schedule.',
    category: 'Operations',
    trigger: 'Schedule',
    tags: ['schedule', 'email', 'reporting'],
    stepTypes: ['trigger', 'action'],
  },
  {
    id: 'tmpl_webhook_retry',
    name: 'Resilient API Webhook & Slack Alert',
    description: 'Receives webhook payloads, calls external API with retry error alerting.',
    category: 'Developers',
    trigger: 'Webhook',
    tags: ['webhook', 'api', 'retry', 'alert', 'slack'],
    stepTypes: ['trigger', 'api', 'condition', 'action'],
  },
  {
    id: 'tmpl_ai_triage',
    name: 'Support Ticket Classifier',
    description: 'AI classification and triage for incoming tickets.',
    category: 'Support',
    trigger: 'Webhook',
    tags: ['ai', 'support'],
    stepTypes: ['trigger', 'agent', 'condition', 'action'],
  },
];

describe('A7 Template Recommendation Service', () => {
  it('ranks templates based on user triggers, node types, and recent execution failures', () => {
    const recs = scoreTemplatesFromHistory(
      [
        {
          id: 'wf_1',
          name: 'Order webhook alert pipeline',
          trigger: 'Webhook',
          status: 'active',
          nodeTypes: ['trigger', 'api', 'condition', 'action'],
          labels: ['Webhook', 'HTTP / API request', 'Slack alert'],
        },
      ],
      [{ workflowId: 'wf_1', status: 'failed', triggerType: 'webhook' }],
      sampleTemplates,
      2
    );

    expect(recs).toHaveLength(2);
    expect(recs[0].templateId).toBe('tmpl_webhook_retry');
    expect(recs[0].source).toBe('heuristic');
    expect(recs[0].reason).toContain('Webhook');
    expect(recs[0].reason).toContain('failed');
  });

  it('returns starter recommendations cleanly when user has no workflow history', async () => {
    const recs = await recommendTemplatesForUser({
      userId: 'user_42',
      workflows: [],
      executions: [],
      templates: sampleTemplates,
      useGemini: false,
    });

    expect(recs).toHaveLength(3);
    expect(recs[0].reason.length).toBeGreaterThan(10);
  });

  it('rejects mismatched UserAgentScope ownership', async () => {
    await expect(
      recommendTemplatesForUser({
        userId: 'user_42',
        scope: {
          userId: 'user_other',
          allowedWorkflowIds: [],
          allowedTools: ['llm_prompt'],
          rateLimitPerMinute: 30,
        },
        workflows: [],
        executions: [],
        templates: sampleTemplates,
        useGemini: false,
      })
    ).rejects.toThrow(/mismatch/);
  });
});
