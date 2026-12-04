import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock3,
  Copy,
  Download,
  MousePointerClick,
  Play,
  RefreshCw,
  Search,
  Webhook,
  X,
  XCircle,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { getExecutions } from "../api/executions";
import { getWorkflows, runWorkflow } from "../api/workflows";
import type { Execution, ExecutionStatus, Workflow } from "../api/types";
import {
  AppPageHeader,
  EmptyState,
  ErrorState,
  formatDate,
  formatDuration,
  LoadingState,
  StatusBadge,
} from "./components";
import { useApi } from "./useApi";

export function ExecutionsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [workflowId, setWorkflowId] = useState(searchParams.get("workflow") ?? "all");
  const executions = useApi(
    () => getExecutions(workflowId === "all" ? undefined : workflowId),
    [workflowId],
  );
  const workflows = useApi(getWorkflows, []);
  const [status, setStatus] = useState<ExecutionStatus | "all">("all");
  const [trigger, setTrigger] = useState<"all" | "manual" | "webhook" | "schedule">("all");
  const [dateRange, setDateRange] = useState<"all" | "day" | "week" | "month">("all");
  const [query, setQuery] = useState("");
  const [live, setLive] = useState(true);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [toast, setToast] = useState("");
  const pageSize = 8;

  useEffect(() => {
    setWorkflowId(searchParams.get("workflow") ?? "all");
    setPage(1);
  }, [searchParams]);

  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(() => void executions.reload({ silent: true }), 5000);
    return () => window.clearInterval(timer);
  }, [executions.reload, live]);

  const newestTimestamp = Math.max(
    ...(executions.data ?? []).map((execution) => new Date(execution.startedAt).getTime()),
    0,
  );
  const filtered = useMemo(() => {
    const rangeMs =
      dateRange === "day"
        ? 86400000
        : dateRange === "week"
          ? 604800000
          : dateRange === "month"
            ? 2592000000
            : Number.POSITIVE_INFINITY;
    return (executions.data ?? []).filter((execution) => {
      const workflow = workflows.data?.find((item) => item.id === execution.workflowId);
      const matchesSearch =
        execution.id.toLowerCase().includes(query.toLowerCase()) ||
        (workflow?.name ?? "").toLowerCase().includes(query.toLowerCase());
      return (
        matchesSearch &&
        (status === "all" || execution.status === status) &&
        (workflowId === "all" || execution.workflowId === workflowId) &&
        (trigger === "all" || executionTriggerType(execution, workflow) === trigger) &&
        newestTimestamp - new Date(execution.startedAt).getTime() <= rangeMs
      );
    });
  }, [
    dateRange,
    executions.data,
    newestTimestamp,
    query,
    status,
    trigger,
    workflowId,
    workflows.data,
  ]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);

  const setFilter = <T,>(setter: (value: T) => void, value: T) => {
    setter(value);
    setPage(1);
  };
  const toggleSelected = (id: string) =>
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  const rerun = async (execution: Execution) => {
    try {
      const next = await runWorkflow(execution.workflowId);
      setToast(`Run ${next.id} started.`);
      void executions.reload();
    } catch (reason) {
      setToast(reason instanceof Error ? reason.message : "Could not re-run this workflow.");
    }
  };
  const copyRunId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setToast(`Copied ${id}.`);
    } catch {
      setToast(`Run ID: ${id}`);
    }
  };
  const exportCsv = () => {
    const count = selected.length || filtered.length;
    setToast(`CSV export prepared for ${count} sample run${count === 1 ? "" : "s"}.`);
    setSelected([]);
  };

  return (
    <>
      <AppPageHeader
        eyebrow="Run history"
        title="Executions"
        description="Monitor every run, trace its outcome, and return to the workflow that produced it."
        action={
          <label className="execution-live-toggle">
            <input
              type="checkbox"
              checked={live}
              onChange={(event) => setLive(event.target.checked)}
            />
            <span>
              <i />
              Live
            </span>
          </label>
        }
      />
      <section className="execution-filters" aria-label="Execution filters">
        <div className="execution-filter-row">
          <label className="product-search">
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => setFilter(setQuery, event.target.value)}
              placeholder="Search run ID or workflow…"
            />
          </label>
          <FilterSelect
            label="Workflow"
            value={workflowId}
            onChange={(value) => setFilter(setWorkflowId, value)}
          >
            <option value="all">All workflows</option>
            {workflows.data?.map((workflow) => (
              <option value={workflow.id} key={workflow.id}>
                {workflow.name}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect
            label="Trigger"
            value={trigger}
            onChange={(value) => setFilter(setTrigger, value as typeof trigger)}
          >
            <option value="all">All triggers</option>
            <option value="manual">Manual</option>
            <option value="webhook">Webhook</option>
            <option value="schedule">Schedule</option>
          </FilterSelect>
          <FilterSelect
            label="Date range"
            value={dateRange}
            onChange={(value) => setFilter(setDateRange, value as typeof dateRange)}
          >
            <option value="all">All time</option>
            <option value="day">Last 24 hours</option>
            <option value="week">Last 7 days</option>
            <option value="month">Last 30 days</option>
          </FilterSelect>
        </div>
        <div className="execution-status-filters" aria-label="Filter by execution status">
          {(["all", "success", "failed", "running", "retrying"] as const).map((item) => (
            <button
              className={status === item ? "active" : ""}
              onClick={() => setFilter(setStatus, item)}
              key={item}
            >
              {item}
            </button>
          ))}
          <button className="execution-refresh" onClick={() => void executions.reload()}>
            <RefreshCw size={12} />
            Refresh
          </button>
        </div>
      </section>
      {selected.length > 0 && (
        <div className="execution-selection-bar">
          <span>
            <CheckSquare size={14} />
            {selected.length} selected
          </span>
          <button onClick={exportCsv}>
            <Download size={13} />
            Export CSV
          </button>
          <button onClick={() => setSelected([])} aria-label="Clear selection">
            <X size={13} />
          </button>
        </div>
      )}
      {executions.loading || workflows.loading ? (
        <LoadingState label="Loading execution history…" />
      ) : executions.error || workflows.error ? (
        <ErrorState
          message={executions.error || workflows.error}
          retry={() => {
            void executions.reload();
            void workflows.reload();
          }}
        />
      ) : !executions.data?.length ? (
        <EmptyState
          title="No executions recorded yet."
          text="Run a workflow from the visual builder or send an inbound webhook to see execution logs here."
          action={
            <Link className="product-button product-button-primary" to="/app/workflows">
              Browse workflows
            </Link>
          }
        />
      ) : !filtered.length ? (
        <EmptyState
          title="No executions match"
          text="Try a broader search, another status, or a longer date range."
          action={
            <button
              className="product-button product-button-secondary"
              onClick={() => {
                setQuery("");
                setStatus("all");
                setWorkflowId("all");
                setTrigger("all");
                setDateRange("all");
              }}
            >
              Clear filters
            </button>
          }
        />
      ) : (
        <ExecutionTable
          executions={visible}
          workflows={workflows.data ?? []}
          selected={selected}
          setSelected={setSelected}
          toggleSelected={toggleSelected}
          openExecution={(executionId) => navigate(`/app/executions/${executionId}`)}
          rerun={rerun}
          copyRunId={copyRunId}
        />
      )}
      {!executions.loading && !executions.error && filtered.length > 0 && (
        <nav className="workflow-pagination execution-pagination" aria-label="Execution pages">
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
      {!selected.length && filtered.length > 0 && (
        <button className="execution-export-all" onClick={exportCsv}>
          <Download size={13} />
          Export filtered CSV
        </button>
      )}
      {toast && (
        <div className="workflow-toast execution-toast" role="status">
          <span>
            <Check size={15} />
            {toast}
          </span>
          <button onClick={() => setToast("")} aria-label="Dismiss notification">
            <X size={14} />
          </button>
        </div>
      )}
    </>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </label>
  );
}

function ExecutionTable({
  executions,
  workflows,
  selected,
  setSelected,
  toggleSelected,
  openExecution,
  rerun,
  copyRunId,
}: {
  executions: Execution[];
  workflows: Workflow[];
  selected: string[];
  setSelected: (ids: string[]) => void;
  toggleSelected: (id: string) => void;
  openExecution: (id: string) => void;
  rerun: (execution: Execution) => Promise<void>;
  copyRunId: (id: string) => Promise<void>;
}) {
  const allSelected = executions.every((execution) => selected.includes(execution.id));
  return (
    <div className="product-table-wrap execution-table-wrap">
      <table className="product-table execution-table">
        <thead>
          <tr>
            <th>
              <input
                type="checkbox"
                aria-label="Select visible executions"
                checked={allSelected}
                onChange={() =>
                  setSelected(
                    allSelected
                      ? selected.filter(
                          (id) => !executions.some((execution) => execution.id === id),
                        )
                      : [...new Set([...selected, ...executions.map((execution) => execution.id)])],
                  )
                }
              />
            </th>
            <th>Status</th>
            <th>Run ID</th>
            <th>Workflow</th>
            <th>Trigger</th>
            <th>Started</th>
            <th>Duration</th>
            <th>Steps passed</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {executions.map((execution) => {
            const workflow = workflows.find((item) => item.id === execution.workflowId);
            const passed = execution.steps.filter((step) => step.status === "success").length;
            return (
              <tr
                className={`execution-clickable-row ${execution.status === "failed" ? "execution-row-failed" : ""}`}
                onClick={() => openExecution(execution.id)}
                key={execution.id}
              >
                <td onClick={(event) => event.stopPropagation()}>
                  <input
                    type="checkbox"
                    aria-label={`Select ${execution.id}`}
                    checked={selected.includes(execution.id)}
                    onChange={() => toggleSelected(execution.id)}
                  />
                </td>
                <td>
                  <span className="execution-status-cell">
                    {execution.status === "success" ? (
                      <CheckCircle2 size={14} className="execution-status-ok" aria-hidden="true" />
                    ) : execution.status === "failed" ? (
                      <XCircle size={14} className="execution-status-fail" aria-hidden="true" />
                    ) : (
                      <Clock3 size={14} className="execution-status-running" aria-hidden="true" />
                    )}
                    <StatusBadge status={execution.status} />
                  </span>
                </td>
                <td>
                  <Link
                    className="execution-run-id"
                    to={`/app/executions/${execution.id}`}
                    onClick={(event) => event.stopPropagation()}
                  >
                    {execution.id}
                  </Link>
                </td>
                <td>
                  <Link
                    className="execution-workflow-link"
                    to={`/app/workflows/${execution.workflowId}`}
                    onClick={(event) => event.stopPropagation()}
                  >
                    {workflow?.name ?? execution.workflowId}
                    <small>Open builder</small>
                  </Link>
                </td>
                <td>
                  <span className="execution-trigger">
                    <ExecutionTriggerIcon execution={execution} workflow={workflow} />
                    {executionTriggerLabel(execution, workflow)}
                  </span>
                </td>
                <td>{formatDate(execution.startedAt)}</td>
                <td>{formatDuration(execution.durationMs)}</td>
                <td>
                  <span className="execution-steps">
                    <b>{passed}</b> / {execution.steps.length}
                  </span>
                </td>
                <td onClick={(event) => event.stopPropagation()}>
                  <div className="execution-row-actions">
                    <button onClick={() => void rerun(execution)}>
                      <Play size={12} />
                      Re-run
                    </button>
                    <button
                      onClick={() => void copyRunId(execution.id)}
                      aria-label={`Copy ${execution.id}`}
                    >
                      <Copy size={12} />
                    </button>
                    <Link to={`/app/executions/${execution.id}`}>
                      View <ArrowRight size={12} />
                    </Link>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function executionTriggerType(
  execution?: Execution,
  workflow?: Workflow,
): "manual" | "webhook" | "schedule" {
  const trigger = (execution?.triggerType ?? workflow?.trigger ?? "").toLowerCase();
  if (trigger.includes("webhook")) return "webhook";
  if (trigger.includes("schedule") || trigger.includes("cron") || trigger.includes("monday"))
    return "schedule";
  return "manual";
}

function executionTriggerLabel(execution?: Execution, workflow?: Workflow) {
  const type = executionTriggerType(execution, workflow);
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function ExecutionTriggerIcon({
  execution,
  workflow,
}: {
  execution?: Execution;
  workflow?: Workflow;
}) {
  const type = executionTriggerType(execution, workflow);
  const Icon =
    type === "webhook" ? Webhook : type === "schedule" ? CalendarClock : MousePointerClick;
  return <Icon size={12} />;
}
