import { z } from 'zod';
import {
  createDefaultUserAgentScope,
  type UserAgentScope,
} from '../auth/agentPermissions.js';
import { aiConfig, getGeminiClient } from '../config/geminiClient.js';

export const UserHistoryWorkflowSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  trigger: z.string().default('Manual'),
  status: z.string().default('active'),
  nodeTypes: z.array(z.string()).default([]),
  labels: z.array(z.string()).default([]),
});

export type UserHistoryWorkflow = z.infer<typeof UserHistoryWorkflowSchema>;

export const UserHistoryExecutionSchema = z.object({
  workflowId: z.string().min(1),
  status: z.string(),
  triggerType: z.string().optional(),
});

export type UserHistoryExecution = z.infer<typeof UserHistoryExecutionSchema>;

export const TemplateCandidateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().default(''),
  category: z.string().default('Operations'),
  trigger: z.string().default('Webhook'),
  tags: z.array(z.string()).default([]),
  stepTypes: z.array(z.string()).default([]),
});

export type TemplateCandidate = z.infer<typeof TemplateCandidateSchema>;

export const TemplateRecommendationSchema = z.object({
  templateId: z.string().min(1),
  name: z.string().min(1),
  score: z.number().min(0).max(1),
  reason: z.string().min(1),
  source: z.enum(['gemini', 'heuristic']),
});

export type TemplateRecommendation = z.infer<typeof TemplateRecommendationSchema>;

export interface RecommendTemplatesInput {
  userId: string;
  scope?: UserAgentScope;
  workflows: UserHistoryWorkflow[];
  executions: UserHistoryExecution[];
  templates: TemplateCandidate[];
  limit?: number;
  useGemini?: boolean;
}

/**
 * Ranks workflow templates deterministically from a user's workflow graph shapes and execution outcomes.
 */
export function scoreTemplatesFromHistory(
  workflows: UserHistoryWorkflow[],
  executions: UserHistoryExecution[],
  templates: TemplateCandidate[],
  limit = 3
): TemplateRecommendation[] {
  if (templates.length === 0 || limit <= 0) return [];

  const triggerCounts = new Map<string, number>();
  const nodeTypeCounts = new Map<string, number>();
  const tokens = new Set<string>();

  for (const wf of workflows) {
    const trig = wf.trigger.toLowerCase();
    triggerCounts.set(trig, (triggerCounts.get(trig) ?? 0) + 1);
    for (const nt of wf.nodeTypes) {
      const normalized = nt.toLowerCase();
      nodeTypeCounts.set(normalized, (nodeTypeCounts.get(normalized) ?? 0) + 1);
    }
    for (const text of [wf.name, ...wf.labels]) {
      for (const word of text.toLowerCase().split(/[^a-z0-9]+/)) {
        if (word.length >= 3) tokens.add(word);
      }
    }
  }

  let failedExecutions = 0;
  let scheduledExecutions = 0;
  let webhookExecutions = 0;
  for (const exec of executions) {
    if (exec.status === 'failed') failedExecutions += 1;
    if (exec.triggerType === 'scheduled' || exec.triggerType === 'schedule') {
      scheduledExecutions += 1;
    }
    if (exec.triggerType === 'webhook') webhookExecutions += 1;
  }

  const scored = templates.map((template, index) => {
    let rawScore = 0.2;
    const reasons: string[] = [];

    const trigKey = template.trigger.toLowerCase();
    const matchedTriggerCount = triggerCounts.get(trigKey) ?? 0;
    if (
      matchedTriggerCount > 0 ||
      (trigKey.includes('webhook') && webhookExecutions > 0) ||
      (trigKey.includes('schedule') && scheduledExecutions > 0)
    ) {
      rawScore += 0.28;
      reasons.push(`matches your frequent ${template.trigger} workflows`);
    }

    const stepOverlap = template.stepTypes.filter(
      (type) => (nodeTypeCounts.get(type.toLowerCase()) ?? 0) > 0
    );
    if (stepOverlap.length > 0) {
      rawScore += Math.min(0.25, stepOverlap.length * 0.1);
      reasons.push(`uses ${Array.from(new Set(stepOverlap)).join(', ')} steps`);
    }

    const templateText =
      `${template.name} ${template.description} ${template.category} ${template.tags.join(' ')}`.toLowerCase();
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

    // Small deterministic tiebreaker prioritizing earlier templates when user has no history yet
    const normalizedScore = Number(
      Math.min(0.99, rawScore + Math.max(0, 0.05 - index * 0.005)).toFixed(3)
    );

    const reasonText =
      reasons.length > 0
        ? `Recommended because it ${reasons.join(' and ')}.`
        : `Starter ${template.category} template using a ${template.trigger} trigger.`;

    return TemplateRecommendationSchema.parse({
      templateId: template.id,
      name: template.name,
      score: normalizedScore,
      reason: reasonText,
      source: 'heuristic',
    });
  });

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Recommends relevant workflow templates for a user based on workflow & execution history (A7).
 * Uses Gemini when configured with a valid API key, falling back deterministically otherwise.
 */
export async function recommendTemplatesForUser(
  input: RecommendTemplatesInput
): Promise<TemplateRecommendation[]> {
  const scope =
    input.scope ??
    createDefaultUserAgentScope(
      input.userId,
      input.workflows.map((wf) => wf.id)
    );

  if (scope.userId !== input.userId) {
    throw new Error('UserAgentScope userId mismatch during template recommendation.');
  }

  const workflows = z.array(UserHistoryWorkflowSchema).parse(input.workflows);
  const executions = z.array(UserHistoryExecutionSchema).parse(input.executions);
  const templates = z.array(TemplateCandidateSchema).parse(input.templates);
  const limit = input.limit ?? 3;

  const heuristic = scoreTemplatesFromHistory(workflows, executions, templates, limit);
  const apiKey = aiConfig.geminiApiKey.trim();

  if (
    input.useGemini === false ||
    !apiKey ||
    apiKey === 'your_gemini_api_key_here' ||
    heuristic.length === 0
  ) {
    return heuristic;
  }

  try {
    const client = getGeminiClient();
    const response = await client.models.generateContent({
      model: aiConfig.geminiModel,
      contents: [
        'Given the user workflow history and available templates, return ONLY a JSON array of up to ' +
          `${limit} items sorted most-relevant first with shape: ` +
          '[{"templateId":"...","score":0.92,"reason":"concise 1-sentence reason"}].',
        JSON.stringify({
          userWorkflows: workflows.slice(0, 12),
          recentExecutions: executions.slice(0, 20),
          templates: templates.map((t) => ({
            id: t.id,
            name: t.name,
            category: t.category,
            trigger: t.trigger,
            tags: t.tags,
            description: t.description,
          })),
        }),
      ].join('\n'),
    });

    const rawText = (response.text ?? '').replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed: unknown = JSON.parse(rawText);
    if (!Array.isArray(parsed)) return heuristic;

    const byId = new Map(templates.map((t) => [t.id, t]));
    const refined: TemplateRecommendation[] = [];

    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const tmpl = byId.get(String(obj.templateId ?? ''));
      if (!tmpl) continue;
      refined.push(
        TemplateRecommendationSchema.parse({
          templateId: tmpl.id,
          name: tmpl.name,
          score: typeof obj.score === 'number' ? Math.min(1, Math.max(0, obj.score)) : 0.85,
          reason: String(obj.reason || `Recommended for your ${tmpl.category} automation flow.`),
          source: 'gemini',
        })
      );
      if (refined.length >= limit) break;
    }

    return refined.length > 0 ? refined : heuristic;
  } catch {
    return heuristic;
  }
}
