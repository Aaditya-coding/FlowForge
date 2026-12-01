import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  BarChart3,
  Bot,
  Check,
  CircleDot,
  GitBranch,
  Layers3,
  RefreshCw,
  Sparkles,
  Webhook,
} from "lucide-react";
import { Button, CTABand, PageHeader, PhaseChip, Section } from "./shared";

type FeatureKind =
  | "builder"
  | "triggers"
  | "integrations"
  | "monitoring"
  | "reliability"
  | "agents"
  | "analytics"
  | "templates";

const features: {
  id: string;
  nav: string;
  title: string;
  phases: (1 | 2 | 3)[];
  kind: FeatureKind;
  description: string;
  bullets: string[];
}[] = [
  {
    id: "visual-builder",
    nav: "Visual Builder",
    title: "Build the logic you can see.",
    phases: [1],
    kind: "builder",
    description:
      "Shape an automation by arranging clear, connected steps on a single canvas. FlowForge checks the graph before a run begins, so missing paths are easier to catch.",
    bullets: [
      "Drag-and-drop canvas",
      "Linked nodes and conditional routes",
      "Graph validation before execution",
    ],
  },
  {
    id: "triggers-conditions",
    nav: "Triggers & Conditions",
    title: "Start on cue. Route with intent.",
    phases: [1, 2],
    kind: "triggers",
    description:
      "Begin manually, on a schedule, or the moment a webhook arrives. Add if/else branches to give every input a deliberate next step.",
    bullets: [
      "Webhook, schedule, and manual triggers",
      "Readable if/else branches",
      "Multiple paths from one event",
    ],
  },
  {
    id: "integrations",
    nav: "Integrations",
    title: "Connect work beyond the canvas.",
    phases: [2],
    kind: "integrations",
    description:
      "Use connector nodes to call external APIs without hiding the request or response. Receive inbound webhooks and keep their payload visible throughout the run.",
    bullets: [
      "External API connector nodes",
      "Inbound webhook endpoints",
      "Visible request and response data",
    ],
  },
  {
    id: "monitoring",
    nav: "Monitoring",
    title: "Watch each step as it happens.",
    phases: [2],
    kind: "monitoring",
    description:
      "Execution status streams through the workflow one node at a time. See what is queued, running, complete, or blocked without leaving the canvas.",
    bullets: [
      "Live step-by-step status",
      "Running, success, and error states",
      "Timing attached to every step",
    ],
  },
  {
    id: "reliability",
    nav: "Reliability",
    title: "Recover without losing the thread.",
    phases: [1, 2],
    kind: "reliability",
    description:
      "Set retry behavior around the steps most likely to fail. When something breaks, open the exact failure details and trace it through execution history.",
    bullets: [
      "Configurable retry policies",
      "Step-level failure details",
      "Searchable execution history",
    ],
  },
  {
    id: "ai-agents",
    nav: "AI Agents",
    title: "Describe the outcome. Keep control.",
    phases: [3],
    kind: "agents",
    description:
      "Turn a plain-English request into a validated workflow graph. Tool-using agents can share context and delegate focused subtasks while the full plan stays visible.",
    bullets: [
      "Natural-language workflow generation",
      "Tool use with shared context",
      "Agent-to-agent delegation",
    ],
  },
  {
    id: "analytics",
    nav: "Analytics",
    title: "Improve with evidence, not guesses.",
    phases: [3],
    kind: "analytics",
    description:
      "Understand how workflows behave across many runs. FlowForge surfaces patterns in success, failure, latency, and resource use, then suggests where to look next.",
    bullets: [
      "Success and failure patterns",
      "Latency and resource visibility",
      "Improvement suggestions",
    ],
  },
  {
    id: "templates",
    nav: "Templates",
    title: "Begin with a proven shape.",
    phases: [2],
    kind: "templates",
    description:
      "Start from a reusable workflow pattern instead of an empty canvas. Adapt every trigger, condition, and action to match the work in front of you.",
    bullets: [
      "Reusable starting points",
      "Editable nodes and connections",
      "Patterns for common workflows",
    ],
  },
];

function FeatureIllustration({ kind, label }: { kind: FeatureKind; label: string }) {
  const reduced = useReducedMotion();
  const draw = reduced ? { pathLength: 1, opacity: 1 } : { pathLength: [0, 1], opacity: [0.25, 1] };
  const transition = { duration: 0.8, ease: "easeOut" as const };

  if (kind === "analytics") {
    return (
      <div className="feature-visual" aria-label={`Example ${label} interface`} role="img">
        <span className="sample-label-light">Example</span>
        <svg viewBox="0 0 560 330" aria-hidden="true">
          <g className="chart-grid">
            <path d="M90 65V265H485M90 215H485M90 165H485M90 115H485" />
          </g>
          {[94, 142, 198, 126, 182].map((height, index) => (
            <motion.rect
              key={height + index}
              x={120 + index * 67}
              y={265 - height}
              width="30"
              height={height}
              rx="5"
              className="analytics-bar"
              initial={{ scaleY: 0 }}
              whileInView={{ scaleY: 1 }}
              viewport={{ once: true }}
              transition={{ delay: index * 0.08, duration: 0.45 }}
              style={{ transformOrigin: "bottom" }}
            />
          ))}
          <motion.path
            d="M110 196C175 181 206 209 260 146S370 163 466 92"
            className="chart-line"
            fill="none"
            initial={{ pathLength: 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true }}
            transition={transition}
          />
          <text x="90" y="295">
            SAMPLE RUN HEALTH
          </text>
        </svg>
      </div>
    );
  }

  if (kind === "monitoring" || kind === "reliability") {
    const rows =
      kind === "monitoring"
        ? ["Webhook received", "Payload validated", "Agent running", "Route queued"]
        : ["Request failed", "Retry 2/3", "Step recovered", "Run complete"];
    return (
      <div className="feature-visual" aria-label={`Example ${label} interface`} role="img">
        <span className="sample-label-light">Example</span>
        <div className="feature-log" aria-hidden="true">
          <div className="feature-log-head">
            {kind === "monitoring" ? <Activity /> : <RefreshCw />}
            <span>{kind === "monitoring" ? "Live execution" : "Recovery policy"}</span>
            <b>{kind === "monitoring" ? "Streaming" : "3 attempts"}</b>
          </div>
          {rows.map((row, index) => (
            <motion.div
              key={row}
              initial={{ opacity: 0, x: -8 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ delay: index * 0.13 }}
            >
              <i
                className={
                  kind === "reliability" && index === 0
                    ? "error"
                    : index === rows.length - 1
                      ? "idle"
                      : "success"
                }
              />
              <span>{row}</span>
              <time>{index < 2 ? `${82 + index * 164}ms` : "—"}</time>
            </motion.div>
          ))}
        </div>
      </div>
    );
  }

  if (kind === "templates") {
    return (
      <div className="feature-visual" aria-label={`Example ${label} interface`} role="img">
        <span className="sample-label-light">Example</span>
        <div className="feature-templates" aria-hidden="true">
          {["Support triage", "Weekly digest", "Form archive"].map((name, index) => (
            <motion.div
              key={name}
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: index * 0.12 }}
            >
              <span>0{index + 1}</span>
              <Layers3 />
              <strong>{name}</strong>
              <small>{index + 3} connected steps</small>
            </motion.div>
          ))}
        </div>
      </div>
    );
  }

  const labels =
    kind === "builder"
      ? ["Trigger", "Condition", "Action"]
      : kind === "triggers"
        ? ["Webhook", "If / Else", "Route"]
        : kind === "integrations"
          ? ["Inbound", "HTTP API", "Response"]
          : ["Prompt", "AI Agent", "Delegate"];
  const icons = kind === "agents" ? [Sparkles, Bot, GitBranch] : [Webhook, CircleDot, Check];

  return (
    <div className="feature-visual" aria-label={`Example ${label} diagram`} role="img">
      <span className="sample-label-light">Example</span>
      <svg viewBox="0 0 560 330" aria-hidden="true">
        <pattern id={`feature-grid-${kind}`} width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="1" />
        </pattern>
        <rect
          width="560"
          height="330"
          rx="16"
          className="feature-grid-bg"
          fill={`url(#feature-grid-${kind})`}
        />
        <motion.path
          d="M174 165C205 165 205 165 236 165M346 165C377 165 377 165 408 165"
          className="feature-edge"
          fill="none"
          initial={{ pathLength: 0, opacity: 0.25 }}
          whileInView={draw}
          viewport={{ once: true }}
          transition={transition}
        />
        {labels.map((item, index) => {
          const Icon = icons[index];
          return (
            <motion.g
              key={item}
              transform={`translate(${42 + index * 183} 126)`}
              initial={{ opacity: 0, y: 7 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.12 + index * 0.14 }}
            >
              <rect width="132" height="78" rx="12" className="feature-node" />
              <circle
                cx="18"
                cy="18"
                r="4"
                className={index === 1 ? "node-running" : "node-success"}
              />
              <text x="30" y="21" className="feature-node-type">
                STEP 0{index + 1}
              </text>
              <foreignObject x="15" y="39" width="18" height="18">
                <Icon size={16} />
              </foreignObject>
              <text x="40" y="52" className="feature-node-title">
                {item}
              </text>
            </motion.g>
          );
        })}
      </svg>
    </div>
  );
}

function FeatureRow({ feature, index }: { feature: (typeof features)[number]; index: number }) {
  return (
    <article id={feature.id} className={`feature-row ${index % 2 ? "feature-row-reverse" : ""}`}>
      <FeatureIllustration kind={feature.kind} label={feature.nav} />
      <div className="feature-row-copy">
        <div className="feature-phase-list">
          {feature.phases.map((phase) => (
            <PhaseChip key={phase} phase={phase} />
          ))}
        </div>
        <h2 className="display">{feature.title}</h2>
        <p>{feature.description}</p>
        <ul>
          {feature.bullets.map((bullet) => (
            <li key={bullet}>
              <Check size={16} />
              {bullet}
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

const comparison = [
  ["Visual graph builder", true, true, true],
  ["Conditional routing", true, true, true],
  ["Schedules and webhooks", false, true, true],
  ["Retry policies", false, true, true],
  ["Plain-English generation", false, false, true],
  ["Tool-using delegation", false, false, true],
  ["Run analytics and suggestions", false, false, true],
] as const;

export default function FeaturesPage() {
  const [active, setActive] = useState(features[0].id);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => entry.isIntersecting && setActive(entry.target.id)),
      { rootMargin: "-25% 0px -60%" },
    );
    features.forEach(({ id }) => {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    });
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <PageHeader
        eyebrow="Product"
        title="Everything you need to command a workflow"
        subtitle="One canvas for building, running, monitoring and improving automations."
        breadcrumb="Features"
      />
      <div className="feature-mobile-nav" aria-label="Feature sections">
        <div>
          {features.map((feature) => (
            <a
              key={feature.id}
              href={`#${feature.id}`}
              className={active === feature.id ? "active" : ""}
            >
              {feature.nav}
            </a>
          ))}
        </div>
      </div>
      <Section className="features-section">
        <div className="features-layout">
          <aside className="feature-side-nav" aria-label="Feature sections">
            <p>Explore features</p>
            {features.map((feature, index) => (
              <a
                key={feature.id}
                href={`#${feature.id}`}
                className={active === feature.id ? "active" : ""}
              >
                <span>0{index + 1}</span>
                {feature.nav}
              </a>
            ))}
          </aside>
          <div className="feature-rows">
            {features.map((feature, index) => (
              <FeatureRow key={feature.id} feature={feature} index={index} />
            ))}
          </div>
        </div>
      </Section>
      <Section className="comparison-section" labelledby="comparison-title">
        <div className="section-heading">
          <p className="eyebrow">Capability spectrum</p>
          <h2 id="comparison-title" className="display section-title">
            Rules vs Events vs Agents
          </h2>
          <p>Each phase adds a new layer without hiding the one beneath it.</p>
        </div>
        <div className="comparison-scroll">
          <table className="comparison-table">
            <thead>
              <tr>
                <th>Capability</th>
                <th>
                  <PhaseChip phase={1} />
                  <span>Core</span>
                </th>
                <th>
                  <PhaseChip phase={2} />
                  <span>Event & Resilience</span>
                </th>
                <th>
                  <PhaseChip phase={3} />
                  <span>AI & Analytics</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {comparison.map(([name, core, event, ai]) => (
                <tr key={name}>
                  <th>{name}</th>
                  {[core, event, ai].map((included, index) => (
                    <td key={index}>
                      {included ? (
                        <Check aria-label="Included" />
                      ) : (
                        <span aria-label="Not included">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="feature-links">
          <Button to="/how-it-works">See how it works</Button>
          <Button to="/use-cases" variant="ghost">
            View use cases
          </Button>
          <Button to="/docs" variant="link">
            Read the docs
          </Button>
        </div>
      </Section>
      <CTABand />
    </>
  );
}
