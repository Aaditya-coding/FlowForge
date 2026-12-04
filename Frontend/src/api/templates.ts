import { ApiRequestError, apiRequest, mockDelay, readUserStorage, writeUserStorage } from "./client";
import type { Execution, Template, TemplateRecommendation, Workflow } from "./types";
import { saveWorkflow } from "./workflows";
import { templateStore } from "./mock-data";

const CUSTOM_TEMPLATES_SCOPE = "custom_templates";

function isUnavailable(reason: unknown): boolean {
  return reason instanceof ApiRequestError && (reason.status === 404 || reason.status === 501);
}

export async function getTemplates(): Promise<Template[]> {
  const localCustom = readUserStorage<Template[]>(CUSTOM_TEMPLATES_SCOPE, () => []);
  try {
    const remote = await apiRequest<Template[]>("/templates");
    return [...localCustom, ...remote];
  } catch (reason) {
    if (!isUnavailable(reason)) throw reason;
    return mockDelay([...localCustom, ...structuredClone(templateStore)], 120);
  }
}

export async function createTemplate(input: Omit<Template, "id">): Promise<Template> {
  try {
    return await apiRequest<Template>("/templates", {
      method: "POST",
      body: JSON.stringify(input),
    });
  } catch (reason) {
    if (!isUnavailable(reason)) throw reason;
    const saved: Template = {
      ...input,
      id: `tmpl_${Date.now()}`,
    };
    const existing = readUserStorage<Template[]>(CUSTOM_TEMPLATES_SCOPE, () => []);
    writeUserStorage(CUSTOM_TEMPLATES_SCOPE, [saved, ...existing]);
    return saved;
  }
}

export async function cloneTemplate(id: string, fallbackTemplate?: Template): Promise<Workflow> {
  try {
    return await apiRequest<Workflow>(`/templates/${encodeURIComponent(id)}/clone`, {
      method: "POST",
    });
  } catch (reason) {
    if (!isUnavailable(reason) || !fallbackTemplate) throw reason;
    const stamp = Date.now();
    if (fallbackTemplate.definition) {
      return saveWorkflow(
        {
          id: `wf_${stamp}`,
          name: fallbackTemplate.name,
          description: fallbackTemplate.description,
          status: "draft",
          trigger: fallbackTemplate.trigger,
          nodes: structuredClone(fallbackTemplate.definition.nodes),
          edges: structuredClone(fallbackTemplate.definition.edges),
          updatedAt: new Date().toISOString(),
        },
        true,
      );
    }

    const nodes = fallbackTemplate.steps.map((step, index) => ({
      id: `node_${stamp}_${index}`,
      type: step.type,
      label: step.label,
      position: { x: 80 + index * 230, y: step.type === "condition" ? 130 : 180 },
      config:
        step.type === "api"
          ? { method: "GET", url: "" }
          : step.type === "condition"
            ? { field: "payload.status", operator: "equals", value: "ready", expression: "payload.status = 'ready'" }
            : step.type === "agent"
              ? { prompt: "Configure AI instructions" }
              : {},
    }));
    const edges = nodes.slice(1).map((node, index) => ({
      id: `edge_${stamp}_${index}`,
      source: nodes[index].id,
      target: node.id,
      ...(fallbackTemplate.steps[index].type === "condition"
        ? { sourceHandle: "true", condition: "True" }
        : {}),
    }));
    return saveWorkflow(
      {
        id: `wf_${stamp}`,
        name: fallbackTemplate.name,
        description: fallbackTemplate.description,
        status: "draft",
        trigger: fallbackTemplate.trigger,
        nodes,
        edges,
        updatedAt: new Date().toISOString(),
      },
      true,
    );
  }
}

/**
 * Mirrors A7 AI history-based template relevance scoring locally when backend recommendation API is unavailable.
 */
export async function getRecommendedTemplates(
  workflows: Workflow[],
  executions: Execution[],
  templates: Template[],
): Promise<TemplateRecommendation[]> {
  try {
    return await apiRequest<TemplateRecommendation[]>("/templates/recommended");
  } catch (reason) {
    if (!isUnavailable(reason)) throw reason;
    const triggerSet = new Set(workflows.map((w) => w.trigger.toLowerCase()));
    const nodeTypes = new Set(workflows.flatMap((w) => w.nodes.map((n) => n.type.toLowerCase())));
    const hasFailures = executions.some((e) => e.status === "failed");

    return templates
      .map((template, index) => {
        let score = 0.25 + Math.max(0, 0.05 - index * 0.005);
        const reasons: string[] = [];

        if (triggerSet.has(template.trigger.toLowerCase())) {
          score += 0.28;
          reasons.push(`matches your frequent ${template.trigger} workflows`);
        }
        const sharedSteps = template.steps
          .map((s) => s.type)
          .filter((t) => nodeTypes.has(t.toLowerCase()));
        if (sharedSteps.length > 0) {
          score += 0.22;
          reasons.push(`builds on ${Array.from(new Set(sharedSteps)).join(", ")} steps you use`);
        }
        if (
          hasFailures &&
          `${template.name} ${template.description} ${template.tags.join(" ")}`
            .toLowerCase()
            .match(/retry|alert|error|monitor/)
        ) {
          score += 0.24;
          reasons.push("adds resilience for recent failed executions");
        }

        return {
          templateId: template.id,
          name: template.name,
          score: Number(Math.min(0.99, score).toFixed(2)),
          reason: reasons.length
            ? `AI pick: ${reasons.join(" and ")}.`
            : `Recommended starter in ${template.category}.`,
          source: "heuristic" as const,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  }
}
