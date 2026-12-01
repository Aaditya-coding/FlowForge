import type { ReactNode } from "react";
import { ArrowRight, Check, Mail, Webhook } from "lucide-react";
import { Link } from "react-router";
import { useAuth } from "./product/AuthContext";

export function Button({
  children,
  to,
  variant = "primary",
  className = "",
}: {
  children: ReactNode;
  to: string;
  variant?: "primary" | "ghost" | "link";
  className?: string;
}) {
  const style =
    variant === "primary"
      ? "button-primary"
      : variant === "ghost"
        ? "button-secondary"
        : "button-link";
  return (
    <Link to={to} className={`button ${style} ${className}`}>
      {children}
    </Link>
  );
}

export function PhaseChip({ phase }: { phase: 1 | 2 | 3 }) {
  const labels = { 1: "Phase 1 · Core", 2: "Phase 2 · Resilience", 3: "Phase 3 · AI" };
  return <span className="phase-chip">{labels[phase]}</span>;
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  breadcrumb,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  breadcrumb?: string;
}) {
  return (
    <header className="page-header">
      <div className="container-shell">
        {breadcrumb && (
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span>/</span>
            <span>{breadcrumb}</span>
          </nav>
        )}
        <span className="hero-chip">
          <span className="bolt" aria-hidden="true">
            ϟ
          </span>
          {eyebrow}
        </span>
        <h1 className="display">{title}</h1>
        <p>{subtitle}</p>
      </div>
    </header>
  );
}

export function Section({
  children,
  className = "",
  labelledby,
}: {
  children: ReactNode;
  className?: string;
  labelledby?: string;
}) {
  return (
    <section className={`section-pad ${className}`} aria-labelledby={labelledby}>
      <div className="container-shell">{children}</div>
    </section>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`shared-card ${className}`}>{children}</div>;
}

export function WorkflowMiniDiagram({
  nodes = ["Webhook", "Validate", "Send email"],
  label = "Example workflow diagram",
}: {
  nodes?: string[];
  label?: string;
}) {
  const safeNodes = nodes.slice(0, 5);
  const nodeWidth = 108;
  const start = 12;
  const step = safeNodes.length > 1 ? (596 - nodeWidth) / (safeNodes.length - 1) : 0;
  return (
    <svg className="workflow-mini" viewBox="0 0 620 150" role="img" aria-label={label}>
      {safeNodes.slice(0, -1).map((node, index) => {
        const x = start + index * step;
        const nextX = start + (index + 1) * step;
        return (
          <path
            key={`${node}-edge`}
            d={`M${x + nodeWidth} 75C${x + nodeWidth + 14} 75 ${nextX - 14} 75 ${nextX} 75`}
          />
        );
      })}
      {safeNodes.map((node, index) => {
        const x = start + index * step;
        const Icon = index === 0 ? Webhook : index === safeNodes.length - 1 ? Mail : Check;
        return (
          <g key={node} transform={`translate(${x} 45)`}>
            <rect width={nodeWidth} height="60" rx="10" />
            <foreignObject x="12" y="20" width="18" height="18">
              <Icon size={16} />
            </foreignObject>
            <text x="36" y="35">
              {node.length > 12 ? `${node.slice(0, 11)}…` : node}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function CTABand({
  primaryLabel,
  primaryTo,
  secondaryLabel = "Contact us",
  secondaryTo = "/contact",
}: {
  primaryLabel?: string;
  primaryTo?: string;
  secondaryLabel?: string;
  secondaryTo?: string;
}) {
  const { isLoggedIn } = useAuth();
  const resolvedLabel = primaryLabel ?? (isLoggedIn ? "Open Dashboard" : "Start building");
  const resolvedTo = primaryTo ?? (isLoggedIn ? "/app" : "/signup");
  return (
    <Section labelledby="shared-cta">
      <div className="cta-band">
        <span className="bolt-watermark" aria-hidden="true">
          ϟ
        </span>
        <p className="eyebrow">The next workflow starts here</p>
        <h2 id="shared-cta" className="display text-5xl md:text-7xl">
          Ready to take command?
        </h2>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button to={resolvedTo}>
            {resolvedLabel} <ArrowRight size={16} />
          </Button>
          <Button to={secondaryTo} variant="ghost">
            {secondaryLabel}
          </Button>
        </div>
      </div>
    </Section>
  );
}
