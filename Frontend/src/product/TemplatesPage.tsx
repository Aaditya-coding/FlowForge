import { useMemo, useState } from "react";
import {
  ArrowRight,
  Bot,
  Box,
  Check,
  ExternalLink,
  GitBranch,
  Link2,
  MousePointerClick,
  Play,
  Plus,
  Search,
  Sparkles,
  Webhook,
  X,
} from "lucide-react";
import { Link, useNavigate } from "react-router";
import { getExecutions } from "../api/executions";
import { cloneTemplate, getRecommendedTemplates, getTemplates } from "../api/templates";
import { getWorkflows } from "../api/workflows";
import type { NodeType, Template, TemplateRecommendation } from "../api/types";
import { AppPageHeader, EmptyState, ErrorState, LoadingState } from "./components";
import { useApi } from "./useApi";

const categories = [
  "All",
  "Support",
  "Marketing",
  "Operations",
  "Students",
  "Developers",
  "AI",
] as const;

export function TemplatesPage() {
  const navigate = useNavigate();
  const resource = useApi(async () => {
    const [templates, workflows, executions] = await Promise.all([
      getTemplates(),
      getWorkflows().catch(() => []),
      getExecutions().catch(() => []),
    ]);
    const recommendations = await getRecommendedTemplates(workflows, executions, templates).catch(
      (): TemplateRecommendation[] => [],
    );
    return { templates, recommendations };
  }, []);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<(typeof categories)[number]>("All");
  const [phase, setPhase] = useState<"all" | "1" | "2" | "3">("all");
  const [preview, setPreview] = useState<Template | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const templatesList = resource.data?.templates ?? [];
  const recommendations = resource.data?.recommendations ?? [];
  const filtered = useMemo(
    () =>
      templatesList.filter(
        (template) =>
          (template.name.toLowerCase().includes(query.toLowerCase()) ||
            template.description.toLowerCase().includes(query.toLowerCase()) ||
            template.tags.some((tag) => tag.toLowerCase().includes(query.toLowerCase()))) &&
          (category === "All" || template.category === category) &&
          (phase === "all" || template.phase === Number(phase)),
      ),
    [category, phase, query, templatesList],
  );

  const useTemplate = async (template: Template) => {
    setCreating(true);
    setError("");
    try {
      const workflow = await cloneTemplate(template.id, template);
      navigate(`/app/workflows/${workflow.id}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create this draft.");
      setCreating(false);
    }
  };

  return (
    <>
      <AppPageHeader
        eyebrow="Starting points"
        title="Templates"
        description="Start with a visible, editable pattern and shape it around the way your team works."
      />
      <section className="template-controls" aria-label="Template filters">
        <div>
          <label className="product-search">
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search templates and tags…"
            />
          </label>
          <label className="template-phase-filter">
            Phase
            <select
              value={phase}
              onChange={(event) => setPhase(event.target.value as typeof phase)}
            >
              <option value="all">All phases</option>
              <option value="1">Phase 1 · Core</option>
              <option value="2">Phase 2 · Resilience</option>
              <option value="3">Phase 3 · AI</option>
            </select>
          </label>
        </div>
        <div className="template-category-chips">
          {categories.map((item) => (
            <button
              className={category === item ? "active" : ""}
              onClick={() => setCategory(item)}
              key={item}
            >
              {item}
            </button>
          ))}
        </div>
      </section>
      {error && <div className="product-inline-error">{error}</div>}
      {recommendations.length > 0 && (
        <section className="template-recommendations" aria-label="Recommended templates">
          <header>
            <Sparkles size={14} />
            <strong>Recommended for you</strong>
            <small>Based on your workflows and execution history</small>
          </header>
          <div>
            {recommendations.map((rec) => {
              const target = templatesList.find((t) => t.id === rec.templateId);
              if (!target) return null;
              return (
                <button
                  type="button"
                  key={rec.templateId}
                  onClick={() => setPreview(target)}
                >
                  <div>
                    <strong>{rec.name}</strong>
                    <small>{Math.round(rec.score * 100)}% match</small>
                  </div>
                  <span>{rec.reason}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      {resource.loading ? (
        <LoadingState label="Loading sample templates…" />
      ) : resource.error ? (
        <ErrorState message={resource.error} retry={resource.reload} />
      ) : !templatesList.length ? (
        <EmptyState
          title="No templates available."
          text="Sample starting points will appear here when they are ready."
        />
      ) : !filtered.length ? (
        <EmptyState
          title="No templates match"
          text="Try another category, phase, or a broader search."
          action={
            <button
              className="product-button product-button-secondary"
              onClick={() => {
                setQuery("");
                setCategory("All");
                setPhase("all");
              }}
            >
              Clear filters
            </button>
          }
        />
      ) : (
        <div className="template-library-grid">
          {filtered.map((template) => (
            <button
              className="template-library-card"
              onClick={() => setPreview(template)}
              key={template.id}
            >
              <WorkflowMiniDiagram template={template} />
              <div className="template-card-content">
                <header>
                  <span>{template.category}</span>
                  <PhaseChip phase={template.phase} />
                </header>
                <h2 className="display">{template.name}</h2>
                <p>{template.description}</p>
                <div className="template-tags">
                  {template.tags.map((tag) => (
                    <span key={tag}>{tag}</span>
                  ))}
                </div>
                <footer>
                  <span>{template.nodeCount} nodes</span>
                  <b>
                    Preview <ArrowRight size={13} />
                  </b>
                </footer>
              </div>
            </button>
          ))}
        </div>
      )}

      <section className="template-describe-own">
        <span>
          <Sparkles />
        </span>
        <div>
          <PhaseChip phase={3} />
          <h2 className="display">Describe your own</h2>
          <p>
            Tell the AI assistant what should happen and start with an editable generated graph.
          </p>
        </div>
        <Link
          to="/app/workflows/new?ai=1&prompt=Build%20an%20automation%20that%20"
          className="product-button product-button-primary"
        >
          Open AI builder
          <ArrowRight size={14} />
        </Link>
      </section>

      {preview && (
        <TemplatePreviewModal
          template={preview}
          creating={creating}
          close={() => {
            setPreview(null);
            setError("");
          }}
          useTemplate={() => void useTemplate(preview)}
        />
      )}
    </>
  );
}

function WorkflowMiniDiagram({ template }: { template: Template }) {
  return (
    <div
      className="template-mini-diagram"
      aria-label={`${template.nodeCount}-node workflow preview`}
    >
      {template.steps.slice(0, 5).map((step, index) => (
        <div key={`${step.label}-${index}`}>
          {index > 0 && <i />}
          <span>
            <TemplateNodeIcon type={step.type} />
          </span>
        </div>
      ))}
    </div>
  );
}

function PhaseChip({ phase }: { phase: 1 | 2 | 3 }) {
  return <small className={`template-phase-chip phase-${phase}`}>Phase {phase}</small>;
}

function TemplatePreviewModal({
  template,
  creating,
  close,
  useTemplate,
}: {
  template: Template;
  creating: boolean;
  close: () => void;
  useTemplate: () => void;
}) {
  return (
    <div
      className="template-modal-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && close()}
    >
      <section
        className="template-preview-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="template-preview-title"
      >
        <header>
          <div>
            <span>{template.category}</span>
            <h2 id="template-preview-title" className="display">
              {template.name}
            </h2>
            <p>{template.description}</p>
          </div>
          <PhaseChip phase={template.phase} />
          <button onClick={close} aria-label="Close preview">
            <X />
          </button>
        </header>
        <div className="template-preview-body">
          <TemplateCanvas template={template} />
          <aside>
            <section>
              <h3 className="display">Workflow steps</h3>
              <ol>
                {template.steps.map((step, index) => (
                  <li key={`${step.label}-${index}`}>
                    <span>
                      <TemplateNodeIcon type={step.type} />
                    </span>
                    <div>
                      <small>Step {index + 1}</small>
                      <strong>{step.label}</strong>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
            <section className="template-connections">
              <h3 className="display">Required connections</h3>
              {template.connections.map((connection) => (
                <div key={connection}>
                  <Link2 />
                  <span>
                    <strong>{connection}</strong>
                    <small>Connect after creating the draft</small>
                  </span>
                  <Check />
                </div>
              ))}
            </section>
          </aside>
        </div>
        <footer>
          <Link to="/docs/tutorials">
            View in docs <ExternalLink size={13} />
          </Link>
          <div>
            <button className="product-button product-button-secondary" onClick={close}>
              Cancel
            </button>
            <button
              className="product-button product-button-primary"
              onClick={useTemplate}
              disabled={creating}
            >
              <Plus size={14} />
              {creating ? "Creating draft…" : "Use this template"}
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}

function TemplateCanvas({ template }: { template: Template }) {
  return (
    <section className="template-preview-canvas" aria-label="Read-only template canvas">
      <header>
        <span>Read-only canvas</span>
        <small>{template.trigger}</small>
      </header>
      <div>
        <svg viewBox="0 0 900 300" aria-hidden="true">
          {template.steps.slice(1).map((_, index) => (
            <path
              d={`M ${125 + index * 170} 150 C ${165 + index * 170} 150, ${190 + index * 170} 150, ${225 + index * 170} 150`}
              key={index}
            />
          ))}
        </svg>
        {template.steps.map((step, index) => (
          <article
            style={{ left: 45 + index * 170, top: step.type === "condition" ? 105 : 125 }}
            key={`${step.label}-${index}`}
          >
            <span>
              <TemplateNodeIcon type={step.type} />
            </span>
            <small>{step.type}</small>
            <strong>{step.label}</strong>
            <i />
            <i />
          </article>
        ))}
      </div>
    </section>
  );
}

function TemplateNodeIcon({ type }: { type: NodeType }) {
  const Icon =
    type === "trigger"
      ? Webhook
      : type === "condition"
        ? GitBranch
        : type === "agent"
          ? Bot
          : type === "api"
            ? Box
            : type === "action"
              ? Play
              : MousePointerClick;
  return <Icon size={14} />;
}
