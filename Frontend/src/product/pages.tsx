import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Activity,
  ArrowRight,
  BarChart3,
  CalendarClock,
  Check,
  CheckSquare,
  Clock3,
  Copy,
  Grid2X2,
  List,
  MousePointerClick,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  WandSparkles,
  Webhook,
  Workflow as WorkflowIcon,
  X,
} from "lucide-react";
import { Link, useNavigate } from "react-router";
import { getAnalytics } from "../api/analytics";
import { getExecutions } from "../api/executions";
import { getTemplates } from "../api/templates";
import {
  deleteWorkflow,
  duplicateWorkflow,
  getWorkflows,
  runWorkflow,
  saveWorkflow,
  updateWorkflowStatus,
} from "../api/workflows";
import type { Analytics, Execution, Template, Workflow, WorkflowStatus } from "../api/types";
import {
  AppPageHeader,
  EmptyState,
  ErrorState,
  formatDate,
  formatDuration,
  LoadingState,
  NodeGlyph,
  StatusBadge,
} from "./components";
import { useAuth } from "./AuthContext";
import { useApi } from "./useApi";

type DashboardData = {
  workflows: Workflow[];
  executions: Execution[];
  templates: Template[];
  analytics: Analytics;
};

export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState("");
  const [toggleError, setToggleError] = useState("");
  const resource = useApi<DashboardData>(async () => {
    const [workflows, executions, templates, analytics] = await Promise.all([
      getWorkflows(),
      getExecutions(),
      getTemplates(),
      getAnalytics(),
    ]);
    return { workflows, executions, templates, analytics };
  }, []);
  if (resource.loading) return <LoadingState label="Loading your command center…" />;
  if (resource.error) return <ErrorState message={resource.error} retry={resource.reload} />;
  if (!resource.data || !resource.data.workflows.length) {
    return (
      <section className="dashboard-first-run">
        <div className="dashboard-empty-illustration" aria-hidden="true">
          <span>
            <WorkflowIcon />
          </span>
          <i />
          <span>
            <Sparkles />
          </span>
          <i />
          <span>
            <Play />
          </span>
        </div>
        <span className="product-sample-label">Your workspace</span>
        <h1 className="display">Build your first workflow</h1>
        <p>Connect a trigger to a few clear steps, run it, and see every outcome in one place.</p>
        <div>
          <Link className="product-button product-button-primary" to="/app/workflows/new">
            <Plus size={15} />
            New workflow
          </Link>
          <Link className="product-button product-button-secondary" to="/docs/quick-start">
            Read the quick start <ArrowRight size={14} />
          </Link>
        </div>
      </section>
    );
  }
  const { workflows, executions, templates, analytics } = resource.data;
  const activeWorkflows = workflows.filter((item) => item.status === "active").length;
  const todayDate = new Date().toISOString().slice(0, 10);
  const runsToday = executions.filter((item) => item.startedAt.startsWith(todayDate)).length;
  const failedRuns = executions.filter((item) => item.status === "failed").length;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const submitPrompt = (event: FormEvent) => {
    event.preventDefault();
    if (!prompt.trim()) return;
    navigate(`/app/workflows/new?ai=1&prompt=${encodeURIComponent(prompt.trim())}`);
  };
  const toggleWorkflow = async (workflow: Workflow) => {
    setToggleError("");
    const updated = {
      ...workflow,
      status: workflow.status === "active" ? "paused" : "active",
    } as Workflow;
    resource.setData({
      ...resource.data!,
      workflows: workflows.map((item) => (item.id === workflow.id ? updated : item)),
    });
    try {
      await updateWorkflowStatus(workflow.id, updated.status, updated);
    } catch (reason) {
      resource.setData({ ...resource.data!, workflows });
      setToggleError(
        reason instanceof Error ? reason.message : "Could not update workflow status.",
      );
    }
  };
  return (
    <>
      <AppPageHeader
        eyebrow="Workspace overview"
        title={`${greeting}, ${user?.name.split(" ")[0] ?? "there"}`}
        description="Your automations are healthy. Here’s what has been happening across the workspace."
        action={
          <Link className="product-button product-button-primary" to="/app/workflows/new">
            <Plus size={15} />
            New workflow
          </Link>
        }
      />
      <section className="product-stat-grid" aria-label="Workspace summary">
        <Metric
          icon={WorkflowIcon}
          label="Active workflows"
          value={String(activeWorkflows)}
          note={`${workflows.length} total workflows`}
          points={analytics.dailyRuns.map((_, index) =>
            Math.max(0, activeWorkflows - Math.floor((analytics.dailyRuns.length - index - 1) / 3)),
          )}
        />
        <Metric
          icon={Activity}
          label="Runs today"
          value={String(runsToday)}
          note="Across all active workflows"
          points={analytics.dailyRuns.map((day) => day.success + day.failed)}
        />
        <Metric
          icon={BarChart3}
          label="Success rate"
          value={`${analytics.successRate}%`}
          note="Last 7 days"
          points={analytics.dailyRuns.map((day) =>
            day.success + day.failed ? (day.success / (day.success + day.failed)) * 100 : 100,
          )}
        />
        <Metric
          icon={Clock3}
          label="Failed runs"
          value={String(failedRuns)}
          note="Last 7 days"
          points={analytics.dailyRuns.map((day) => day.failed)}
          tone="failed"
        />
      </section>
      <section className="product-panel dashboard-executions">
        <PanelHeading title="Recent executions" to="/app/executions" />
        <div className="product-table-wrap dashboard-table-wrap">
          <table className="product-table dashboard-table">
            <thead>
              <tr>
                <th>Workflow</th>
                <th>Status</th>
                <th>Trigger</th>
                <th>Duration</th>
                <th>Started</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {executions.slice(0, 6).map((execution, index) => {
                const workflow = workflows.find((item) => item.id === execution.workflowId);
                return (
                  <tr
                    key={execution.id}
                    onClick={() => navigate(`/app/executions/${execution.id}`)}
                  >
                    <td>
                      <Link to={`/app/executions/${execution.id}`}>
                        <strong>{workflow?.name ?? "Unknown workflow"}</strong>
                        <small>{execution.id}</small>
                      </Link>
                    </td>
                    <td>
                      <span className={`dashboard-run-status status-${execution.status}`}>
                        <i />
                        {execution.status}
                      </span>
                    </td>
                    <td>{workflow?.trigger ?? "Manual trigger"}</td>
                    <td>{formatDuration(execution.durationMs)}</td>
                    <td>{sampleTimeAgo(executions, index)}</td>
                    <td>
                      <ArrowRight size={15} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section className="dashboard-section">
        <PanelHeading title="Your workflows" to="/app/workflows" />
        {toggleError && <div className="product-inline-error">{toggleError}</div>}
        <div className="dashboard-workflow-grid">
          {workflows.slice(0, 4).map((workflow) => {
            const lastRun = executions.find((item) => item.workflowId === workflow.id);
            return (
              <article className="dashboard-workflow-card" key={workflow.id}>
                <header>
                  <div>
                    <span className="product-item-icon">
                      <WorkflowIcon size={16} />
                    </span>
                    <div>
                      <h3>{workflow.name}</h3>
                      <small>{workflow.trigger}</small>
                    </div>
                  </div>
                  <label className="workflow-toggle">
                    <input
                      type="checkbox"
                      checked={workflow.status === "active"}
                      onChange={() => void toggleWorkflow(workflow)}
                    />
                    <span aria-hidden="true" />
                    <b>{workflow.status === "active" ? "Active" : "Paused"}</b>
                  </label>
                </header>
                <MiniNodeDiagram workflow={workflow} />
                <footer>
                  <span>
                    Last run{" "}
                    {lastRun ? (
                      <>
                        <i className={`status-${lastRun.status}`} />
                        {lastRun.status}
                      </>
                    ) : (
                      "not recorded"
                    )}
                  </span>
                  <Link to={`/app/workflows/${workflow.id}`}>
                    Open <ArrowRight size={14} />
                  </Link>
                </footer>
              </article>
            );
          })}
        </div>
      </section>
      <section className="dashboard-template-strip">
        <div>
          <span className="product-sample-label">Quick start</span>
          <h2 className="display">Start from a template</h2>
          <p>Skip the blank canvas with a proven sample pattern.</p>
        </div>
        <div>
          {templates.slice(0, 3).map((template) => (
            <Link to="/app/templates" key={template.id}>
              <span>{template.category}</span>
              <strong>{template.name}</strong>
              <small>
                {template.nodeCount} nodes <ArrowRight size={13} />
              </small>
            </Link>
          ))}
        </div>
      </section>
      <section className="dashboard-ai-box">
        <div className="dashboard-ai-icon">
          <WandSparkles />
        </div>
        <div>
          <span className="product-sample-label">Phase 3 · AI</span>
          <h2 className="display">Describe an automation</h2>
          <p>Turn a plain-language idea into an editable workflow draft.</p>
        </div>
        <form onSubmit={submitPrompt}>
          <input
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="When a support form is submitted, classify and route it…"
            aria-label="Describe an automation"
          />
          <button className="product-button product-button-primary" disabled={!prompt.trim()}>
            <Sparkles size={14} />
            Generate
          </button>
        </form>
      </section>
    </>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  note,
  points,
  tone,
}: {
  icon: typeof Activity;
  label: string;
  value: string;
  note: string;
  points?: number[];
  tone?: "failed";
}) {
  const chartPoints = points ?? [4, 6, 5, 8, 7, 9, 10];
  return (
    <article className={`product-metric ${tone ? `metric-${tone}` : ""}`}>
      <span>
        <Icon size={18} />
      </span>
      <p>{label}</p>
      <strong className="display">{value}</strong>
      <small>{note}</small>
      <Sparkline points={chartPoints} />
    </article>
  );
}

function Sparkline({ points }: { points: number[] }) {
  const min = Math.min(...points);
  const max = Math.max(...points);
  const coordinates = points
    .map(
      (point, index) =>
        `${(index / (points.length - 1)) * 74 + 3},${29 - ((point - min) / Math.max(max - min, 1)) * 22}`,
    )
    .join(" ");
  return (
    <svg className="dashboard-sparkline" viewBox="0 0 80 34" aria-hidden="true">
      <polyline points={coordinates} />
    </svg>
  );
}

function MiniNodeDiagram({ workflow }: { workflow: Workflow }) {
  const nodes = workflow.nodes.slice(0, 5);
  return (
    <div className="mini-node-diagram" aria-label={`${workflow.nodes.length} workflow nodes`}>
      {nodes.map((node, index) => (
        <div key={node.id}>
          {index > 0 && <i />}
          <span>
            <NodeGlyph type={node.type} />
          </span>
        </div>
      ))}
    </div>
  );
}

function sampleTimeAgo(executions: Execution[], index: number) {
  if (!index) return "12 min ago";
  const newest = new Date(executions[0].startedAt).getTime();
  const current = new Date(executions[index].startedAt).getTime();
  const minutes = Math.max(12, Math.round((newest - current) / 60000) + 12);
  return minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} hr ago`;
}

function PanelHeading({ title, to }: { title: string; to: string }) {
  return (
    <header className="product-panel-heading">
      <h2 className="display">{title}</h2>
      <Link to={to}>
        View all <ArrowRight size={14} />
      </Link>
    </header>
  );
}

export function WorkflowsPage() {
  const navigate = useNavigate();
  const resource = useApi(getWorkflows, []);
  const executionsResource = useApi(getExecutions, []);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<WorkflowStatus | "all">("all");
  const [sort, setSort] = useState<"updated" | "name" | "run">("updated");
  const [view, setView] = useState<"grid" | "table">("grid");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [menuOpen, setMenuOpen] = useState("");
  const [dialog, setDialog] = useState<{ type: "delete" | "rename"; workflows: Workflow[] } | null>(
    null,
  );
  const [renameValue, setRenameValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; runId?: string } | null>(null);
  const [actionError, setActionError] = useState("");
  const pageSize = 6;
  const executions = executionsResource.data ?? [];
  const lastRun = (workflow: Workflow) =>
    executions.find((execution) => execution.workflowId === workflow.id);
  const filtered = useMemo(() => {
    const items = (resource.data ?? []).filter(
      (item) =>
        item.name.toLowerCase().includes(query.toLowerCase()) &&
        (status === "all" || item.status === status),
    );
    return items.sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "run") {
        const aRun = executions.find((execution) => execution.workflowId === a.id)?.startedAt ?? "";
        const bRun = executions.find((execution) => execution.workflowId === b.id)?.startedAt ?? "";
        return bRun.localeCompare(aRun);
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [executions, query, resource.data, sort, status]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const updateWorkflow = async (workflow: Workflow, changes: Partial<Workflow>) => {
    setActionError("");
    try {
      const saved =
        changes.status && Object.keys(changes).length === 1
          ? await updateWorkflowStatus(workflow.id, changes.status, workflow)
          : await saveWorkflow({ ...workflow, ...changes });
      resource.setData(
        (resource.data ?? []).map((item) => (item.id === workflow.id ? saved : item)),
      );
      return saved;
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Could not update this workflow.");
    }
  };
  const confirmDialog = async () => {
    if (!dialog) return;
    setBusy(true);
    setActionError("");
    try {
      if (dialog.type === "delete") {
        await Promise.all(dialog.workflows.map((workflow) => deleteWorkflow(workflow.id)));
        const ids = new Set(dialog.workflows.map((workflow) => workflow.id));
        resource.setData((resource.data ?? []).filter((workflow) => !ids.has(workflow.id)));
        setSelected((current) => current.filter((id) => !ids.has(id)));
        setToast({
          text: `${dialog.workflows.length} workflow${dialog.workflows.length === 1 ? "" : "s"} deleted.`,
        });
      } else {
        const workflow = dialog.workflows[0];
        if (renameValue.trim()) {
          await updateWorkflow(workflow, { name: renameValue.trim() });
          setToast({ text: "Workflow renamed." });
        }
      }
      setDialog(null);
    } catch (reason) {
      setActionError(
        reason instanceof Error ? reason.message : "The action could not be completed.",
      );
    } finally {
      setBusy(false);
    }
  };
  const run = async (workflow: Workflow) => {
    setMenuOpen("");
    setActionError("");
    try {
      const execution = await runWorkflow(workflow.id);
      setToast({ text: `${workflow.name} is running.`, runId: execution.id });
      void executionsResource.reload();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Could not run this workflow.");
    }
  };
  const duplicate = async (workflow: Workflow) => {
    setMenuOpen("");
    setActionError("");
    try {
      const copy = await duplicateWorkflow(workflow.id, workflow);
      resource.setData([copy, ...(resource.data ?? [])]);
      setToast({ text: "Workflow duplicated as a draft." });
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Could not duplicate workflow.");
    }
  };
  const pauseSelected = async () => {
    const workflows = (resource.data ?? []).filter((workflow) => selected.includes(workflow.id));
    setBusy(true);
    setActionError("");
    try {
      const saved = await Promise.all(
        workflows.map((workflow) => updateWorkflowStatus(workflow.id, "paused", workflow)),
      );
      const updates = new Map(saved.map((workflow) => [workflow.id, workflow]));
      resource.setData(
        (resource.data ?? []).map((workflow) => updates.get(workflow.id) ?? workflow),
      );
      setSelected([]);
      setToast({
        text: `${workflows.length} workflow${workflows.length === 1 ? "" : "s"} paused.`,
      });
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Could not pause the selection.");
    } finally {
      setBusy(false);
    }
  };
  const openDialog = (type: "delete" | "rename", workflows: Workflow[]) => {
    setMenuOpen("");
    setDialog({ type, workflows });
    setRenameValue(type === "rename" ? workflows[0].name : "");
  };
  const toggleSelected = (id: string) =>
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  const chooseStatus = (value: WorkflowStatus | "all") => {
    setStatus(value);
    setPage(1);
  };
  const loading = resource.loading || executionsResource.loading;
  const error = resource.error || executionsResource.error;
  return (
    <>
      <AppPageHeader
        eyebrow="Automation library"
        title="Workflows"
        description="Design, inspect, and run every automation from one dependable workspace."
        action={
          <Link className="product-button product-button-primary" to="/app/workflows/new">
            <Plus size={15} />
            New workflow
          </Link>
        }
      />
      <div className="workflow-controls">
        <div className="workflow-controls-main">
          <label className="product-search">
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Search workflows…"
            />
          </label>
          <div className="product-filter" aria-label="Filter by status">
            {(["all", "active", "paused", "draft"] as const).map((item) => (
              <button
                className={status === item ? "active" : ""}
                onClick={() => chooseStatus(item)}
                key={item}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
        <div className="workflow-controls-side">
          <label className="workflow-sort">
            <span>Sort</span>
            <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
              <option value="updated">Recently updated</option>
              <option value="name">Name</option>
              <option value="run">Last run</option>
            </select>
          </label>
          <div className="workflow-view-toggle" aria-label="Choose view">
            <button
              className={view === "grid" ? "active" : ""}
              onClick={() => setView("grid")}
              aria-label="Grid view"
            >
              <Grid2X2 size={15} />
            </button>
            <button
              className={view === "table" ? "active" : ""}
              onClick={() => setView("table")}
              aria-label="Table view"
            >
              <List size={16} />
            </button>
          </div>
        </div>
      </div>
      {actionError && <div className="product-inline-error">{actionError}</div>}
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState
          message={error}
          retry={() => {
            void resource.reload();
            void executionsResource.reload();
          }}
        />
      ) : !resource.data?.length ? (
        <EmptyState
          title="Build your first workflow"
          text="Start from a blank canvas or choose a sample template to automate repeatable work."
          action={
            <div className="workflow-empty-actions">
              <Link className="product-button product-button-primary" to="/app/workflows/new">
                <Plus size={15} />
                New workflow
              </Link>
              <Link className="product-button product-button-secondary" to="/app/templates">
                Browse templates
              </Link>
            </div>
          }
        />
      ) : !filtered.length ? (
        <EmptyState
          title="No workflows match"
          text="Try a different search term or clear the current status filter."
          action={
            <button
              className="product-button product-button-secondary"
              onClick={() => {
                setQuery("");
                chooseStatus("all");
              }}
            >
              Clear filters
            </button>
          }
        />
      ) : view === "grid" ? (
        <div className="workflow-library-grid">
          {visible.map((workflow) => (
            <WorkflowLibraryCard
              key={workflow.id}
              workflow={workflow}
              execution={lastRun(workflow)}
              selected={selected.includes(workflow.id)}
              menuOpen={menuOpen === workflow.id}
              onSelect={() => toggleSelected(workflow.id)}
              onOpen={() => navigate(`/app/workflows/${workflow.id}`)}
              onMenu={() => setMenuOpen(menuOpen === workflow.id ? "" : workflow.id)}
              onToggle={() =>
                void updateWorkflow(workflow, {
                  status: workflow.status === "active" ? "paused" : "active",
                })
              }
              onAction={(action) =>
                action === "open"
                  ? navigate(`/app/workflows/${workflow.id}`)
                  : action === "run"
                    ? void run(workflow)
                    : action === "duplicate"
                      ? void duplicate(workflow)
                      : openDialog(action, [workflow])
              }
            />
          ))}
        </div>
      ) : (
        <div className="product-table-wrap">
          <table className="product-table workflow-library-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select visible workflows"
                    checked={visible.length > 0 && visible.every((workflow) => selected.includes(workflow.id))}
                    onChange={() =>
                      setSelected(
                        visible.length > 0 && visible.every((workflow) => selected.includes(workflow.id))
                          ? selected.filter((id) => !visible.some((workflow) => workflow.id === id))
                          : [...new Set([...selected, ...visible.map((workflow) => workflow.id)])],
                      )
                    }
                  />
                </th>
                <th>Name</th>
                <th>Status</th>
                <th>Trigger</th>
                <th>Nodes</th>
                <th>Last run</th>
                <th>Last updated</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((workflow) => {
                const execution = lastRun(workflow);
                return (
                  <tr key={workflow.id} onClick={() => navigate(`/app/workflows/${workflow.id}`)}>
                    <td onClick={(event) => event.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${workflow.name}`}
                        checked={selected.includes(workflow.id)}
                        onChange={() => toggleSelected(workflow.id)}
                      />
                    </td>
                    <td>
                      <div className="workflow-name-cell">
                        <span className="product-item-icon">
                          <WorkflowIcon size={15} />
                        </span>
                        <span>
                          <strong>{workflow.name}</strong>
                          <small>{workflow.id}</small>
                        </span>
                      </div>
                    </td>
                    <td onClick={(event) => event.stopPropagation()}>
                      <WorkflowStatusToggle
                        workflow={workflow}
                        onToggle={() =>
                          void updateWorkflow(workflow, {
                            status: workflow.status === "active" ? "paused" : "active",
                          })
                        }
                      />
                    </td>
                    <td>
                      <TriggerType workflow={workflow} />
                    </td>
                    <td>{workflow.nodes.length}</td>
                    <td>
                      <LastRun execution={execution} />
                    </td>
                    <td>{formatDate(workflow.updatedAt)}</td>
                    <td className="workflow-menu-cell" onClick={(event) => event.stopPropagation()}>
                      <WorkflowMenu
                        workflow={workflow}
                        open={menuOpen === workflow.id}
                        onToggle={() => setMenuOpen(menuOpen === workflow.id ? "" : workflow.id)}
                        onAction={(action) =>
                          action === "open"
                            ? navigate(`/app/workflows/${workflow.id}`)
                            : action === "run"
                              ? void run(workflow)
                              : action === "duplicate"
                                ? void duplicate(workflow)
                                : openDialog(action, [workflow])
                        }
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!loading && !error && filtered.length > 0 && (
        <nav className="workflow-pagination" aria-label="Workflow pages">
          <span>
            Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filtered.length)} of{" "}
            {filtered.length}
          </span>
          <div>
            <button disabled={page === 1} onClick={() => setPage((value) => value - 1)}>
              Previous
            </button>
            <b>
              {page} / {totalPages}
            </b>
            <button disabled={page === totalPages} onClick={() => setPage((value) => value + 1)}>
              Next
            </button>
          </div>
        </nav>
      )}
      {selected.length > 0 && (
        <div className="workflow-bulk-bar">
          <span>
            <CheckSquare size={16} />
            {selected.length} selected
          </span>
          <button onClick={() => void pauseSelected()} disabled={busy}>
            <Pause size={14} />
            Pause
          </button>
          <button
            className="danger"
            onClick={() =>
              openDialog(
                "delete",
                (resource.data ?? []).filter((workflow) => selected.includes(workflow.id)),
              )
            }
          >
            <Trash2 size={14} />
            Delete
          </button>
          <button
            className="bulk-close"
            onClick={() => setSelected([])}
            aria-label="Clear selection"
          >
            <X size={15} />
          </button>
        </div>
      )}
      {dialog && (
        <div
          className="workflow-dialog-backdrop"
          onMouseDown={(event) => event.target === event.currentTarget && setDialog(null)}
        >
          <section
            className="workflow-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="workflow-dialog-title"
          >
            <span className={dialog.type === "delete" ? "danger" : ""}>
              {dialog.type === "delete" ? <Trash2 /> : <Pencil />}
            </span>
            <h2 id="workflow-dialog-title" className="display">
              {dialog.type === "delete"
                ? `Delete ${dialog.workflows.length === 1 ? "workflow" : `${dialog.workflows.length} workflows`}?`
                : "Rename workflow"}
            </h2>
            {dialog.type === "delete" ? (
              <p>
                This removes{" "}
                {dialog.workflows.length === 1 ? (
                  <strong>{dialog.workflows[0].name}</strong>
                ) : (
                  "the selected workflows"
                )}{" "}
                from your workspace. This action cannot be undone.
              </p>
            ) : (
              <label>
                Workflow name
                <input
                  autoFocus
                  value={renameValue}
                  onChange={(event) => setRenameValue(event.target.value)}
                />
              </label>
            )}
            <div>
              <button
                className="product-button product-button-secondary"
                onClick={() => setDialog(null)}
              >
                Cancel
              </button>
              <button
                className={`product-button ${dialog.type === "delete" ? "workflow-danger-button" : "product-button-primary"}`}
                disabled={busy || (dialog.type === "rename" && !renameValue.trim())}
                onClick={() => void confirmDialog()}
              >
                {busy ? "Working…" : dialog.type === "delete" ? "Delete workflow" : "Save name"}
              </button>
            </div>
          </section>
        </div>
      )}
      {toast && (
        <div className="workflow-toast" role="status">
          <span>
            <Check size={15} />
            {toast.text}
          </span>
          {toast.runId && (
            <Link to={`/app/executions/${toast.runId}`}>
              View run <ArrowRight size={13} />
            </Link>
          )}
          <button onClick={() => setToast(null)} aria-label="Dismiss notification">
            <X size={14} />
          </button>
        </div>
      )}
    </>
  );
}

type WorkflowAction = "open" | "run" | "duplicate" | "rename" | "delete";

function WorkflowLibraryCard({
  workflow,
  execution,
  selected,
  menuOpen,
  onSelect,
  onOpen,
  onMenu,
  onToggle,
  onAction,
}: {
  workflow: Workflow;
  execution?: Execution;
  selected: boolean;
  menuOpen: boolean;
  onSelect: () => void;
  onOpen: () => void;
  onMenu: () => void;
  onToggle: () => void;
  onAction: (action: WorkflowAction) => void;
}) {
  return (
    <article className={`workflow-library-card ${selected ? "selected" : ""}`} onClick={onOpen}>
      <header>
        <button
          className="workflow-select"
          aria-label={`Select ${workflow.name}`}
          onClick={(event) => {
            event.stopPropagation();
            onSelect();
          }}
        >
          <span>{selected && <Check size={12} />}</span>
        </button>
        <div className="workflow-menu-cell" onClick={(event) => event.stopPropagation()}>
          <WorkflowMenu workflow={workflow} open={menuOpen} onToggle={onMenu} onAction={onAction} />
        </div>
      </header>
      <div className="workflow-card-title">
        <span className="product-item-icon">
          <WorkflowIcon size={16} />
        </span>
        <div>
          <h2>{workflow.name}</h2>
          <TriggerType workflow={workflow} />
        </div>
      </div>
      <MiniNodeDiagram workflow={workflow} />
      <dl>
        <div>
          <dt>Status</dt>
          <dd onClick={(event) => event.stopPropagation()}>
            <WorkflowStatusToggle workflow={workflow} onToggle={onToggle} />
          </dd>
        </div>
        <div>
          <dt>Nodes</dt>
          <dd>{workflow.nodes.length}</dd>
        </div>
        <div>
          <dt>Last run</dt>
          <dd>
            <LastRun execution={execution} />
          </dd>
        </div>
        <div>
          <dt>Updated</dt>
          <dd>{formatDate(workflow.updatedAt)}</dd>
        </div>
      </dl>
      <footer>
        <span>Saved workflow</span>
        <button onClick={onOpen}>
          Open <ArrowRight size={14} />
        </button>
      </footer>
    </article>
  );
}

function WorkflowStatusToggle({
  workflow,
  onToggle,
}: {
  workflow: Workflow;
  onToggle: () => void;
}) {
  return (
    <label className="workflow-toggle compact">
      <input type="checkbox" checked={workflow.status === "active"} onChange={onToggle} />
      <span aria-hidden="true" />
      <b>
        {workflow.status === "active" ? "Active" : workflow.status === "draft" ? "Draft" : "Paused"}
      </b>
    </label>
  );
}

function TriggerType({ workflow }: { workflow: Workflow }) {
  const trigger = workflow.trigger.toLowerCase();
  const Icon = trigger.includes("webhook")
    ? Webhook
    : trigger.includes("schedule") || trigger.includes("monday")
      ? CalendarClock
      : MousePointerClick;
  const label = trigger.includes("webhook")
    ? "Webhook"
    : trigger.includes("schedule") || trigger.includes("monday")
      ? "Schedule"
      : "Manual";
  return (
    <span className="workflow-trigger">
      <Icon size={12} />
      {label}
    </span>
  );
}

function LastRun({ execution }: { execution?: Execution }) {
  if (!execution) return <span className="workflow-last-run empty">No runs yet</span>;
  return (
    <span className={`workflow-last-run status-${execution.status}`}>
      <i />
      {execution.status}
      <small>{formatDate(execution.startedAt)}</small>
    </span>
  );
}

function WorkflowMenu({
  workflow,
  open,
  onToggle,
  onAction,
}: {
  workflow: Workflow;
  open: boolean;
  onToggle: () => void;
  onAction: (action: WorkflowAction) => void;
}) {
  const actions: { action: WorkflowAction; label: string; icon: typeof Play; danger?: boolean }[] =
    [
      { action: "open", label: "Open", icon: ArrowRight },
      { action: "run", label: "Run now", icon: Play },
      { action: "duplicate", label: "Duplicate", icon: Copy },
      { action: "rename", label: "Rename", icon: Pencil },
      { action: "delete", label: "Delete", icon: Trash2, danger: true },
    ];
  return (
    <div className="workflow-menu-wrap">
      <button
        type="button"
        className="workflow-kebab"
        aria-label={`Actions for ${workflow.name}`}
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          onToggle();
        }}
      >
        <MoreHorizontal size={17} />
      </button>
      {open && (
        <div className="workflow-action-menu" onClick={(event) => event.stopPropagation()}>
          {actions.map(({ action, label, icon: Icon, danger }) => (
            <button
              type="button"
              className={danger ? "danger" : ""}
              key={action}
              onClick={(event) => {
                event.stopPropagation();
                onAction(action);
              }}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
