import {
  AlertCircle,
  Bot,
  Box,
  CheckCircle2,
  CircleDashed,
  GitBranch,
  LoaderCircle,
  Play,
  RefreshCw,
  Webhook,
} from "lucide-react";
import type { ReactNode } from "react";
import type { NodeType, ExecutionStatus, WorkflowStatus } from "../api/types";

export function AppPageHeader({
  eyebrow,
  title,
  description,
  badge,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  badge?: string;
  action?: ReactNode;
}) {
  return (
    <header className="product-page-header">
      <div>
        {badge && <span className="product-sample-label">{badge}</span>}
        <p>{eyebrow}</p>
        <h1 className="display">{title}</h1>
        <span>{description}</span>
      </div>
      {action}
    </header>
  );
}

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="product-state">
      <LoaderCircle className="product-spin" />
      <h2 className="display">{label}</h2>
      <p>Preparing your workspace view.</p>
    </div>
  );
}

export function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="product-state product-error">
      <AlertCircle />
      <h2 className="display">This view could not load.</h2>
      <p>{message}</p>
      <button className="product-button product-button-secondary" onClick={retry}>
        <RefreshCw size={15} />
        Try again
      </button>
    </div>
  );
}

export function EmptyState({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="product-state">
      <CircleDashed />
      <h2 className="display">{title}</h2>
      <p>{text}</p>
      {action}
    </div>
  );
}

export function StatusBadge({ status }: { status: ExecutionStatus | WorkflowStatus }) {
  return <span className={`product-status status-${status}`}>{status}</span>;
}

export function NodeGlyph({ type }: { type: NodeType }) {
  const Icon =
    type === "trigger"
      ? Webhook
      : type === "condition"
        ? GitBranch
        : type === "agent"
          ? Bot
          : type === "api"
            ? Box
            : Play;
  return <Icon size={16} />;
}

export function StepStatusIcon({ status }: { status: ExecutionStatus }) {
  return status === "success" ? (
    <CheckCircle2 />
  ) : status === "failed" ? (
    <AlertCircle />
  ) : status === "retrying" ? (
    <RefreshCw />
  ) : (
    <LoaderCircle />
  );
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function formatDuration(value: number) {
  return value >= 1000 ? `${(value / 1000).toFixed(1)}s` : `${value}ms`;
}
