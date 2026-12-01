import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Bot,
  Box,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Copy,
  GitBranch,
  LoaderCircle,
  Play,
  RefreshCw,
  Sparkles,
  Webhook,
  Workflow as WorkflowIcon,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router";
import { getExecution } from "../api/executions";
import { getWorkflow, runWorkflow } from "../api/workflows";
import type { Execution, ExecutionStatus, ExecutionStep, Node, Workflow } from "../api/types";
import {
  EmptyState,
  ErrorState,
  formatDate,
  formatDuration,
  LoadingState,
  StatusBadge,
} from "./components";
import { useApi } from "./useApi";

type DetailData = { execution: Execution; workflow: Workflow };
type DetailTab = "input" | "output" | "error" | "logs";

export function ExecutionDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const resource = useApi<DetailData>(async () => {
    const execution = await getExecution(id);
    const workflow = await getWorkflow(execution.workflowId);
    return { execution, workflow };
  }, [id]);
  const [displayExecution, setDisplayExecution] = useState<Execution | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState("");
  const [tab, setTab] = useState<DetailTab>("input");
  const [toast, setToast] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    if (!resource.data) return;
    setDisplayExecution(resource.data.execution);
    const failed = resource.data.execution.steps.find((step) => step.status === "failed");
    setSelectedNodeId(failed?.nodeId ?? resource.data.execution.steps[0]?.nodeId ?? "");
    setTab(failed ? "error" : "input");
  }, [resource.data]);

  useEffect(() => {
    if (!displayExecution || displayExecution.status !== "running" || !resource.data) return;
    const workflowNodes = resource.data.workflow.nodes;
    const timer = window.setInterval(() => {
      setDisplayExecution((current) => {
        if (!current || current.status !== "running") return current;
        const steps = current.steps.map((step) =>
          step.status === "running"
            ? {
                ...step,
                status: "success" as const,
                durationMs: 260 + current.steps.length * 80,
                output: { ok: true, streamed: true },
              }
            : step,
        );
        const nextNode = workflowNodes.find(
          (node) => !steps.some((step) => step.nodeId === node.id),
        );
        if (!nextNode) {
          window.clearInterval(timer);
          return {
            ...current,
            status: "success",
            durationMs: steps.reduce((total, step) => total + step.durationMs, 0),
            steps,
          };
        }
        const nextStep: ExecutionStep = {
          nodeId: nextNode.id,
          status: "running",
          startedAt: new Date().toISOString(),
          durationMs: 0,
          input: { sample: true, streamed: true },
          output: null,
          retryCount: 0,
        };
        setSelectedNodeId(nextNode.id);
        return { ...current, steps: [...steps, nextStep] };
      });
    }, 1300);
    return () => window.clearInterval(timer);
  }, [displayExecution?.status, resource.data]);

  const selectedStep = displayExecution?.steps.find((step) => step.nodeId === selectedNodeId);
  const selectedNode = resource.data?.workflow.nodes.find((node) => node.id === selectedNodeId);
  const failedStep = displayExecution?.steps.find((step) => step.status === "failed");

  const runAgain = async (fromFailure = false) => {
    if (!resource.data) return;
    setActionBusy(true);
    try {
      const next = await runWorkflow(resource.data.workflow.id);
      setToast(
        fromFailure
          ? `Restarted from ${nodeName(resource.data.workflow, failedStep?.nodeId)}.`
          : "New execution started.",
      );
      window.setTimeout(() => navigate(`/app/executions/${next.id}`), 350);
    } catch (reason) {
      setToast(reason instanceof Error ? reason.message : "Could not start another run.");
      setActionBusy(false);
    }
  };

  if (resource.loading) return <LoadingState label="Loading execution trace…" />;
  if (resource.error) return <ErrorState message={resource.error} retry={resource.reload} />;
  if (!resource.data || !displayExecution)
    return (
      <EmptyState
        title="Execution not found."
        text="This sample execution is no longer available."
      />
    );

  const { workflow } = resource.data;
  return (
    <div className="execution-detail-page">
      <nav className="execution-detail-breadcrumb" aria-label="Breadcrumb">
        <Link to="/app/executions">Executions</Link>
        <ChevronRight size={12} />
        <span>{displayExecution.id}</span>
      </nav>
      <header className="execution-detail-header">
        <div>
          <span className="product-sample-label">Sample data</span>
          <div className="execution-detail-title">
            <h1 className="display">{displayExecution.id}</h1>
            <StatusBadge status={displayExecution.status} />
            {displayExecution.status === "running" && (
              <span className="execution-live-indicator">
                <i />
                Live
              </span>
            )}
          </div>
          <Link className="execution-detail-workflow" to={`/app/workflows/${workflow.id}`}>
            <WorkflowIcon size={13} />
            {workflow.name}
            <ArrowRight size={12} />
          </Link>
          <dl>
            <div>
              <dt>Started</dt>
              <dd>{formatDate(displayExecution.startedAt)}</dd>
            </div>
            <div>
              <dt>Total duration</dt>
              <dd>{formatDuration(displayExecution.durationMs)}</dd>
            </div>
            <div>
              <dt>Trigger</dt>
              <dd>{workflow.trigger}</dd>
            </div>
          </dl>
        </div>
        <div className="execution-detail-actions">
          <button
            className="product-button product-button-secondary"
            onClick={() => void runAgain()}
            disabled={actionBusy}
          >
            <RefreshCw size={14} />
            Re-run
          </button>
          <button
            className="product-button product-button-secondary"
            onClick={() => void runAgain(true)}
            disabled={!failedStep || actionBusy}
          >
            <Play size={14} />
            Re-run from failed step
          </button>
          <Link
            className="product-button product-button-primary"
            to={`/app/workflows/${workflow.id}`}
          >
            Open in builder
            <ArrowRight size={14} />
          </Link>
        </div>
      </header>

      <ExecutionMiniCanvas workflow={workflow} execution={displayExecution} />

      <div className="execution-detail-grid">
        <section className="execution-step-timeline" aria-label="Execution steps">
          <header>
            <div>
              <h2 className="display">Execution path</h2>
              <p>{displayExecution.steps.length} recorded steps</p>
            </div>
            {displayExecution.status === "running" && <LoaderCircle className="product-spin" />}
          </header>
          {!displayExecution.steps.length ? (
            <div className="execution-awaiting-step">
              <Clock3 />
              Waiting for the first step…
            </div>
          ) : (
            <div>
              {displayExecution.steps.map((step, index) => {
                const node = workflow.nodes.find((item) => item.id === step.nodeId);
                return (
                  <button
                    className={`execution-timeline-step status-${step.status} ${selectedNodeId === step.nodeId ? "selected" : ""}`}
                    onClick={() => {
                      setSelectedNodeId(step.nodeId);
                      setTab(step.status === "failed" ? "error" : "input");
                    }}
                    key={`${step.nodeId}-${index}`}
                  >
                    <span className="execution-timeline-marker">
                      <StepIcon node={node} status={step.status} />
                    </span>
                    <span className="execution-timeline-copy">
                      <small>Step {index + 1}</small>
                      <strong>{node?.label ?? step.nodeId}</strong>
                      {step.error && <em>{step.error}</em>}
                    </span>
                    <span className="execution-timeline-meta">
                      <b>{formatDuration(step.durationMs)}</b>
                      <small>
                        {step.retryCount
                          ? `${step.retryCount} ${step.retryCount === 1 ? "retry" : "retries"}`
                          : "No retries"}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <StepInspector
          step={selectedStep}
          node={selectedNode}
          tab={tab}
          setTab={setTab}
          copied={() => setToast("Step data copied.")}
        />
      </div>

      <section className="execution-ai-insight">
        <span>
          <Sparkles />
        </span>
        <div>
          <small>Phase 3 · AI insight</small>
          <h2 className="display">
            {failedStep
              ? "A bounded retry could make this run more resilient."
              : "This path looks healthy."}
          </h2>
          <p>
            {failedStep
              ? `Add a retry with exponential backoff to ${nodeName(workflow, failedStep.nodeId)} and validate its input before the request.`
              : "Consider adding retry policies to external calls before moving this sample workflow into production."}
          </p>
        </div>
        <Link to={`/app/workflows/${workflow.id}`}>
          Apply in builder
          <ArrowRight size={13} />
        </Link>
      </section>

      {toast && (
        <div className="workflow-toast execution-detail-toast" role="status">
          <span>
            <Check size={15} />
            {toast}
          </span>
          <button onClick={() => setToast("")}>Dismiss</button>
        </div>
      )}
    </div>
  );
}

function ExecutionMiniCanvas({
  workflow,
  execution,
}: {
  workflow: Workflow;
  execution: Execution;
}) {
  const positions = useMemo(
    () =>
      new Map(
        workflow.nodes.map((node) => {
          const x =
            85 +
            (node.position.x / Math.max(...workflow.nodes.map((item) => item.position.x), 1)) * 790;
          const y = 42 + ((node.position.y - 60) / 200) * 100;
          return [node.id, { x, y }];
        }),
      ),
    [workflow.nodes],
  );
  return (
    <section className="execution-mini-canvas" aria-label="Read-only executed workflow path">
      <header>
        <div>
          <span>Executed path</span>
          <small>Read-only workflow snapshot</small>
        </div>
        <Link to={`/app/workflows/${workflow.id}`}>
          Open canvas <ArrowRight size={12} />
        </Link>
      </header>
      <div>
        <svg viewBox="0 0 1000 210" aria-hidden="true">
          {workflow.edges.map((edge) => {
            const source = positions.get(edge.source);
            const target = positions.get(edge.target);
            if (!source || !target) return null;
            return (
              <path
                key={edge.id}
                d={`M ${source.x + 62} ${source.y + 26} C ${source.x + 115} ${source.y + 26}, ${target.x - 40} ${target.y + 26}, ${target.x} ${target.y + 26}`}
              />
            );
          })}
        </svg>
        {workflow.nodes.map((node) => {
          const step = execution.steps.find((item) => item.nodeId === node.id);
          const position = positions.get(node.id)!;
          return (
            <article
              className={`execution-mini-node ${step ? `status-${step.status}` : "skipped"}`}
              style={{ left: `${position.x / 10}%`, top: position.y }}
              key={node.id}
            >
              <span>
                <NodeIcon node={node} />
              </span>
              <strong>{node.label}</strong>
              <i />
            </article>
          );
        })}
      </div>
    </section>
  );
}

function StepInspector({
  step,
  node,
  tab,
  setTab,
  copied,
}: {
  step?: ExecutionStep;
  node?: Node;
  tab: DetailTab;
  setTab: (tab: DetailTab) => void;
  copied: () => void;
}) {
  if (!step)
    return (
      <section className="execution-step-inspector empty">
        <Box />
        <h2 className="display">Select a recorded step</h2>
        <p>Choose a step in the timeline to inspect its input, output, errors, and logs.</p>
      </section>
    );

  const content =
    tab === "input"
      ? step.input
      : tab === "output"
        ? step.output
        : tab === "error"
          ? { message: step.error ?? null, retryCount: step.retryCount }
          : [
              `[${step.startedAt}] Step started`,
              step.retryCount
                ? `Retry policy invoked ${step.retryCount} time(s)`
                : "No retries required",
              step.error ? `ERROR ${step.error}` : `Completed in ${step.durationMs}ms`,
            ];
  const json = JSON.stringify(content, null, 2);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(json);
    } finally {
      copied();
    }
  };
  return (
    <section className="execution-step-inspector">
      <header>
        <div>
          <small>Selected step</small>
          <h2 className="display">{node?.label ?? step.nodeId}</h2>
        </div>
        <StatusBadge status={step.status} />
      </header>
      <nav>
        {(["input", "output", "error", "logs"] as const).map((item) => (
          <button className={tab === item ? "active" : ""} onClick={() => setTab(item)} key={item}>
            {item}
            {item === "error" && step.error && <i />}
          </button>
        ))}
      </nav>
      <div className="execution-json-viewer">
        <header>
          <span>{tab}.json</span>
          <button onClick={() => void copy()}>
            <Copy size={12} />
            Copy
          </button>
        </header>
        <pre>{json}</pre>
      </div>
    </section>
  );
}

function NodeIcon({ node }: { node?: Node }) {
  const Icon =
    node?.type === "trigger"
      ? Webhook
      : node?.type === "condition"
        ? GitBranch
        : node?.type === "agent"
          ? Bot
          : node?.type === "api"
            ? Box
            : Play;
  return <Icon size={14} />;
}

function StepIcon({ node, status }: { node?: Node; status: ExecutionStatus }) {
  if (status === "success") return <CheckCircle2 />;
  if (status === "failed") return <AlertCircle />;
  if (status === "running" || status === "retrying")
    return <LoaderCircle className="product-spin" />;
  return <NodeIcon node={node} />;
}

function nodeName(workflow: Workflow, nodeId?: string) {
  return workflow.nodes.find((node) => node.id === nodeId)?.label ?? "the failed step";
}
