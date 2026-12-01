import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  BookOpen,
  Braces,
  Check,
  CircleDot,
  Clock3,
  Copy,
  FileText,
  GitBranch,
  Menu,
  Play,
  RefreshCw,
  Search,
  Webhook,
  X,
} from "lucide-react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { useAuth } from "./product/AuthContext";
import { PhaseChip, WorkflowMiniDiagram } from "./shared";

const docsGroups = [
  { label: "Getting started", links: [["Quick Start", "/docs/quick-start"]] },
  { label: "Guides", links: [["Tutorials", "/docs/tutorials"]] },
  { label: "Reference", links: [["API Reference", "/docs/api-reference"]] },
];

const tocByPath: Record<string, { label: string; id: string }[]> = {
  "/docs": [
    { label: "Overview", id: "overview" },
    { label: "Core concepts", id: "core-concepts" },
    { label: "Popular guides", id: "popular-guides" },
    { label: "Need help?", id: "need-help" },
  ],
  "/docs/quick-start": [
    { label: "Create an account", id: "create-account" },
    { label: "Open the builder", id: "open-builder" },
    { label: "Add your nodes", id: "add-nodes" },
    { label: "Connect and run", id: "connect-and-run" },
    { label: "Review history", id: "review-history" },
  ],
  "/docs/tutorials": [
    { label: "Available guides", id: "available-guides" },
    { label: "Tutorial steps", id: "tutorial-details" },
    { label: "Keep learning", id: "tutorial-next" },
  ],
  "/docs/api-reference": [
    { label: "Overview", id: "api-overview" },
    { label: "Auth", id: "auth-endpoints" },
    { label: "Workflows", id: "workflow-endpoints" },
    { label: "Executions", id: "execution-endpoints" },
    { label: "Webhooks", id: "webhook-endpoints" },
    { label: "Schedules", id: "schedule-endpoints" },
    { label: "Workflow graph", id: "workflow-graph" },
    { label: "Error codes", id: "error-codes" },
  ],
};

function DocsTree({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="docs-tree" aria-label="Documentation">
      <Link to="/docs" onClick={onNavigate} className="docs-home-link">
        <BookOpen size={16} />
        Documentation home
      </Link>
      {docsGroups.map((group) => (
        <div key={group.label}>
          <p>{group.label}</p>
          {group.links.map(([label, path]) => (
            <NavLink
              key={path}
              to={path}
              onClick={onNavigate}
              className={({ isActive }) => (isActive ? "active" : "")}
            >
              {label}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );
}

export function DocsLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeHeading, setActiveHeading] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  const { isLoggedIn } = useAuth();
  const toc = tocByPath[location.pathname] ?? tocByPath["/docs"];
  const closeDrawer = () => {
    setDrawerOpen(false);
    window.setTimeout(() => menuRef.current?.focus(), 0);
  };

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
      }
      if (event.key === "Escape" && drawerOpen) closeDrawer();
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [drawerOpen]);
  useEffect(() => setDrawerOpen(false), [location.pathname]);
  useEffect(() => {
    setActiveHeading(toc[0]?.id ?? "");
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => entry.isIntersecting && setActiveHeading(entry.target.id)),
      { rootMargin: "-24% 0px -68%" },
    );
    toc.forEach(({ id }) => {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    });
    return () => observer.disconnect();
  }, [location.pathname, toc]);
  useEffect(() => {
    if (drawerOpen) closeRef.current?.focus();
    document.body.style.overflow = drawerOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [drawerOpen]);

  return (
    <div className="docs-page">
      <div className="docs-topbar">
        <div className="docs-topbar-inner">
          <button
            ref={menuRef}
            className="docs-menu-button"
            onClick={() => setDrawerOpen(true)}
            aria-expanded={drawerOpen}
            aria-controls="docs-mobile-drawer"
          >
            <Menu size={18} />
            Browse
          </button>
          <div className="docs-search">
            <Search size={16} aria-hidden="true" />
            <label className="sr-only" htmlFor="docs-search">
              Search documentation
            </label>
            <input ref={inputRef} id="docs-search" placeholder="Search documentation…" />
            <kbd>⌘ / Ctrl K</kbd>
          </div>
          <Link to={isLoggedIn ? "/app" : "/signup"} className="docs-start-link">
            {isLoggedIn ? "Open Dashboard" : "Start building"} <ArrowRight size={14} />
          </Link>
        </div>
      </div>
      <div className="docs-shell">
        <aside className="docs-sidebar">
          <DocsTree />
        </aside>
        <div className="docs-content">
          <Outlet />
        </div>
        <aside className="docs-toc">
          <p>On this page</p>
          <nav aria-label="On this page">
            {toc.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className={activeHeading === item.id ? "active" : ""}
                aria-current={activeHeading === item.id ? "location" : undefined}
              >
                {item.label}
              </a>
            ))}
          </nav>
        </aside>
      </div>
      {drawerOpen && (
        <div
          className="docs-drawer-backdrop"
          onMouseDown={(event) => event.target === event.currentTarget && closeDrawer()}
        >
          <aside
            id="docs-mobile-drawer"
            className="docs-mobile-drawer"
            aria-label="Documentation navigation"
            aria-modal="true"
            role="dialog"
          >
            <header>
              <span>Browse docs</span>
              <button
                ref={closeRef}
                onClick={closeDrawer}
                aria-label="Close documentation navigation"
              >
                <X size={19} />
              </button>
            </header>
            <DocsTree onNavigate={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}
    </div>
  );
}

const conceptIcons = [GitBranch, CircleDot, Webhook, Play, GitBranch, Clock3, RefreshCw, Braces];
const concepts = [
  ["Workflow", "A connected graph that describes when work starts and what happens next."],
  ["Node", "One visible unit of work on the canvas, with its own inputs and result."],
  ["Trigger", "The event, schedule, or manual action that begins a workflow run."],
  ["Action", "A step that performs work, such as sending a message or calling an API."],
  ["Condition", "A decision point that sends data down one path or another."],
  ["Execution", "One recorded run of a workflow from trigger through its final step."],
  ["Retry policy", "Rules for trying a recoverable step again after it fails."],
  ["Agent", "A Phase 3 node that can use tools, share context, and delegate a task."],
] as const;

export function DocsHubPage() {
  return (
    <article className="docs-article">
      <header id="overview" className="docs-article-header">
        <span className="docs-eyebrow">FlowForge docs</span>
        <h1 className="display">Documentation</h1>
        <p>
          Learn how FlowForge turns a visible canvas into validated, traceable workflow runs—and
          where events, retries, and agents fit into the roadmap.
        </p>
      </header>
      <div className="docs-entry-grid">
        <DocEntry
          to="/docs/quick-start"
          icon={<Play />}
          title="Build your first workflow in 5 minutes"
          text="Connect a trigger and action, validate the graph, and inspect the first run."
        />
        <DocEntry
          to="/docs/tutorials"
          icon={<BookOpen />}
          title="Step-by-step guides"
          text="Follow practical examples for common automation patterns."
        />
        <DocEntry
          to="/docs/api-reference"
          icon={<Braces />}
          title="Endpoints and webhooks"
          text="Explore the API surface and event model FlowForge is building toward."
        />
      </div>
      <section id="core-concepts" className="docs-section">
        <div className="docs-section-heading">
          <span>Concepts</span>
          <h2 className="display">Core concepts</h2>
          <p>The small set of ideas used throughout the canvas and execution history.</p>
        </div>
        <div className="concept-grid">
          {concepts.map(([title, definition], index) => {
            const Icon = conceptIcons[index];
            return (
              <div className="concept-card" key={title}>
                <Icon size={17} />
                <h3>{title}</h3>
                <p>{definition}</p>
                {title === "Agent" && <PhaseChip phase={3} />}
              </div>
            );
          })}
        </div>
      </section>
      <section id="popular-guides" className="docs-section">
        <div className="docs-section-heading">
          <span>Learn by doing</span>
          <h2 className="display">Popular guides</h2>
        </div>
        <div className="popular-guide-list">
          <GuideLink title="Receive and route an inbound webhook" meta="Phase 2 · 8 min" />
          <GuideLink title="Build a scheduled weekly digest" meta="Phase 2 · 12 min" />
          <GuideLink title="Recover a failed connector step" meta="Phase 2 · 7 min" />
        </div>
      </section>
      <section id="need-help" className="docs-help">
        <div>
          <span className="bolt" aria-hidden="true">
            ϟ
          </span>
          <div>
            <h2 className="display">Need help?</h2>
            <p>Share a question, an idea, or something that is not clear yet.</p>
          </div>
        </div>
        <Link to="/contact">
          Contact us <ArrowRight size={15} />
        </Link>
      </section>
    </article>
  );
}

function DocEntry({
  to,
  icon,
  title,
  text,
}: {
  to: string;
  icon: ReactNode;
  title: string;
  text: string;
}) {
  return (
    <Link className="docs-entry-card" to={to}>
      <span>{icon}</span>
      <h2 className="display">{title}</h2>
      <p>{text}</p>
      <b>
        Open guide <ArrowRight size={14} />
      </b>
    </Link>
  );
}

function GuideLink({ title, meta }: { title: string; meta: string }) {
  return (
    <Link to="/docs/tutorials">
      <span>
        <FileText size={16} />
        <strong>{title}</strong>
      </span>
      <small>{meta}</small>
      <ArrowRight size={15} />
    </Link>
  );
}

function DocPageHeader({
  eyebrow,
  title,
  intro,
}: {
  eyebrow: string;
  title: string;
  intro: string;
}) {
  return (
    <header className="docs-article-header">
      <span className="docs-eyebrow">{eyebrow}</span>
      <h1 className="display">{title}</h1>
      <p>{intro}</p>
    </header>
  );
}

export function QuickStartPage() {
  return (
    <article className="docs-article">
      <nav className="docs-breadcrumb" aria-label="Breadcrumb">
        <Link to="/docs">Docs</Link>
        <span>/</span>
        <span>Quick Start</span>
      </nav>
      <DocPageHeader
        eyebrow="Getting started · Phase 1 Core"
        title="Quick Start: your first workflow"
        intro="Move from an empty canvas to a visible example run in five focused steps."
      />
      <div className="quick-tip">
        <strong>Tip</strong>
        <p>
          Keep the first workflow small. One trigger, one condition, and one action make the run
          easy to inspect.
        </p>
      </div>
      <QuickStep id="create-account" number="01" title="Create an account">
        <p>
          Start with a FlowForge account so your workflow and its execution history have a
          workspace.
        </p>
        <Link className="inline-doc-link" to="/signup">
          Create your account <ArrowRight size={14} />
        </Link>
        <CopyBlock label="UI path" code={"FlowForge → Create account → New workspace"} />
      </QuickStep>
      <QuickStep id="open-builder" number="02" title="Open the builder">
        <p>
          From the workspace, create a new workflow. The builder opens with an empty dotted canvas
          and a node menu.
        </p>
        <CopyBlock label="UI path" code={"Workspace → New workflow → Blank canvas"} />
      </QuickStep>
      <QuickStep id="add-nodes" number="03" title="Add a trigger, an action and a condition">
        <p>
          Choose a manual trigger, add a condition, then place an action after each route you want
          to support.
        </p>
        <CopyBlock
          label="Example graph"
          code={`{\n  "trigger": "manual",\n  "condition": "priority == high",\n  "action": "send_notification"\n}`}
        />
        <div className="phase-callout">
          <PhaseChip phase={2} />
          <div>
            <strong>Phase 2 feature</strong>
            <p>
              Schedules and inbound webhooks will let workflows start on time or in response to an
              external event.
            </p>
          </div>
        </div>
      </QuickStep>
      <QuickStep id="connect-and-run" number="04" title="Connect nodes and run">
        <p>
          Draw each connection in execution order. Validate the graph, resolve any missing path,
          then run the example.
        </p>
        <CopyBlock label="Run sequence" code={"Connect nodes\nValidate graph\nRun workflow"} />
      </QuickStep>
      <QuickStep id="review-history" number="05" title="Review execution history">
        <p>
          Open the completed run to see each step’s status, timing, input, and output. Failures stay
          attached to the step that produced them.
        </p>
        <CopyBlock
          label="Sample data"
          code={`{\n  "status": "success",\n  "steps": 3,\n  "duration": "842ms"\n}`}
        />
      </QuickStep>
      <DocsPager
        previous={{ label: "Documentation", to: "/docs" }}
        next={{ label: "Tutorials", to: "/docs/tutorials" }}
      />
    </article>
  );
}

function QuickStep({
  id,
  number,
  title,
  children,
}: {
  id: string;
  number: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="quick-step">
      <span>{number}</span>
      <div>
        <h2 className="display">{title}</h2>
        {children}
      </div>
    </section>
  );
}

function CopyBlock({ label, code }: { label: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard?.writeText(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div className="copy-block">
      <div>
        <span>{label}</span>
        <button onClick={copy} aria-label={`Copy ${label.toLowerCase()}`}>
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre>{code}</pre>
    </div>
  );
}

function DocsPager({
  previous,
  next,
}: {
  previous: { label: string; to: string };
  next: { label: string; to: string };
}) {
  return (
    <nav className="docs-pager" aria-label="Documentation pages">
      <Link to={previous.to}>
        <small>Previous</small>
        <span>← {previous.label}</span>
      </Link>
      <Link to={next.to}>
        <small>Next</small>
        <span>{next.label} →</span>
      </Link>
    </nav>
  );
}

const tutorials = [
  {
    title: "Form to Slack alert",
    difficulty: "Beginner",
    time: "8 min",
    phase: 2 as const,
    nodes: ["New form", "Validate", "Format", "Slack alert"],
    summary:
      "A visible event workflow that turns a valid form submission into a concise channel alert.",
    steps: [
      "Add a form-submission trigger and inspect its example payload.",
      "Add a condition that checks the required fields.",
      "Format the message with the fields your team needs.",
      "Connect the Slack action and run an example submission.",
    ],
  },
  {
    title: "Schedule a weekly email report",
    difficulty: "Beginner",
    time: "10 min",
    phase: 2 as const,
    nodes: ["Monday 9AM", "Collect data", "Build report", "Send email"],
    summary:
      "A scheduled workflow that collects the previous week’s records and emails one readable report.",
    steps: [
      "Add a schedule trigger for Monday morning.",
      "Connect the source that holds the previous week’s records.",
      "Map those records into a short report.",
      "Add the email action and review the first scheduled run.",
    ],
  },
  {
    title: "Receive and route webhooks",
    difficulty: "Intermediate",
    time: "12 min",
    phase: 2 as const,
    nodes: ["Webhook", "Verify", "Condition", "Route A", "Route B"],
    summary:
      "An inbound event workflow that validates a payload before sending it down the correct branch.",
    steps: [
      "Create an inbound webhook trigger.",
      "Send an example payload to the generated endpoint.",
      "Validate the event type and required properties.",
      "Add an if/else condition and connect both routes.",
      "Inspect the resulting execution details.",
    ],
  },
  {
    title: "Add retries to a flaky API step",
    difficulty: "Intermediate",
    time: "9 min",
    phase: 2 as const,
    nodes: ["Trigger", "Call API", "Retry", "Record result"],
    summary:
      "A recoverable connector workflow that retries a temporary failure and preserves the original error.",
    steps: [
      "Add an HTTP API connector to an existing workflow.",
      "Choose which response or network failures may be retried.",
      "Set the attempt limit and delay policy.",
      "Run an example failure and inspect both attempts in history.",
    ],
  },
  {
    title: "Generate a workflow from plain English",
    difficulty: "Advanced",
    time: "15 min",
    phase: 3 as const,
    nodes: ["Prompt", "Generate graph", "Validate", "Review", "Run"],
    summary:
      "A Phase 3 workflow graph generated from a plain-English outcome, then validated and reviewed before execution.",
    steps: [
      "Describe the trigger, decision, and desired outcome in one prompt.",
      "Review the generated nodes and connections.",
      "Resolve any missing configuration reported by validation.",
      "Confirm the graph manually before the first run.",
    ],
  },
  {
    title: "Read your analytics",
    difficulty: "Advanced",
    time: "11 min",
    phase: 3 as const,
    nodes: ["Run history", "Aggregate", "Find pattern", "Suggestion"],
    summary:
      "A Phase 3 analytics view that connects success, failure, and latency patterns to possible improvements.",
    steps: [
      "Choose a workflow with enough example execution history.",
      "Compare success rate and average latency across runs.",
      "Open a recurring failure pattern and inspect the affected step.",
      "Review the suggested improvement before changing the workflow.",
    ],
  },
] as const;

export function TutorialsPage() {
  const [selected, setSelected] = useState(0);
  const detailRef = useRef<HTMLElement>(null);
  const openTutorial = (index: number) => {
    setSelected(index);
    window.setTimeout(() => {
      detailRef.current?.focus({ preventScroll: true });
      detailRef.current?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start",
      });
    }, 0);
  };
  const tutorial = tutorials[selected];
  return (
    <article className="docs-article">
      <nav className="docs-breadcrumb" aria-label="Breadcrumb">
        <Link to="/docs">Docs</Link>
        <span>/</span>
        <span>Tutorials</span>
      </nav>
      <DocPageHeader
        eyebrow="Guides"
        title="Tutorials"
        intro="Build practical example workflows one clear step at a time, from first event to advanced agent and analytics patterns."
      />
      <section id="available-guides" className="tutorial-library">
        <div className="tutorial-library-note">
          <span>Example guides</span>
          <p>These tutorials illustrate roadmap capabilities, not customer implementations.</p>
        </div>
        <div className="tutorial-grid">
          {tutorials.map((item, index) => (
            <button
              key={item.title}
              className={selected === index ? "active" : ""}
              onClick={() => openTutorial(index)}
              aria-expanded={selected === index}
              aria-controls="tutorial-details"
            >
              <div>
                <span className={`difficulty-chip difficulty-${item.difficulty.toLowerCase()}`}>
                  {item.difficulty}
                </span>
                <PhaseChip phase={item.phase} />
              </div>
              <h2 className="display">{item.title}</h2>
              <span className="tutorial-time">
                <Clock3 size={13} /> {item.time}
              </span>
              <ArrowRight size={16} />
            </button>
          ))}
        </div>
      </section>
      <section ref={detailRef} tabIndex={-1} id="tutorial-details" className="tutorial-detail">
        <div className="tutorial-detail-heading">
          <div>
            <span className={`difficulty-chip difficulty-${tutorial.difficulty.toLowerCase()}`}>
              {tutorial.difficulty}
            </span>
            <PhaseChip phase={tutorial.phase} />
          </div>
          <h2 className="display">{tutorial.title}</h2>
          <p>{tutorial.summary}</p>
        </div>
        <div className="tutorial-diagram">
          <span className="sample-label-light">Example</span>
          <WorkflowMiniDiagram
            nodes={[...tutorial.nodes]}
            label={`Example workflow for ${tutorial.title}`}
          />
        </div>
        <div className="tutorial-steps-layout">
          <div>
            <p className="docs-eyebrow">Numbered steps</p>
            <ol>
              {tutorial.steps.map((step, index) => (
                <li key={step}>
                  <span>0{index + 1}</span>
                  <p>{step}</p>
                </li>
              ))}
            </ol>
          </div>
          <aside>
            <Check size={18} />
            <span>What you built</span>
            <p>{tutorial.summary}</p>
          </aside>
        </div>
      </section>
      <div id="tutorial-next">
        <DocsPager
          previous={{ label: "Quick Start", to: "/docs/quick-start" }}
          next={{ label: "API Reference", to: "/docs/api-reference" }}
        />
      </div>
    </article>
  );
}

type ApiMethod = "GET" | "POST" | "PUT" | "DELETE";
type ApiParameter = {
  name: string;
  in: "path" | "query" | "body";
  type: string;
  required: boolean;
};
type ApiEndpoint = {
  method: ApiMethod;
  path: string;
  description: string;
  parameters: ApiParameter[];
  response: Record<string, unknown>;
};

const apiGroups: { id: string; title: string; description: string; endpoints: ApiEndpoint[] }[] = [
  {
    id: "auth-endpoints",
    title: "Auth",
    description: "Create an account or exchange credentials for an illustrative bearer token.",
    endpoints: [
      {
        method: "POST",
        path: "/auth/login",
        description: "Authenticate an existing account.",
        parameters: [
          { name: "email", in: "body", type: "string", required: true },
          { name: "password", in: "body", type: "string", required: true },
        ],
        response: { token: "ff_example_token", user: { id: "usr_01", email: "you@example.com" } },
      },
      {
        method: "POST",
        path: "/auth/register",
        description: "Create a new account and starter workspace.",
        parameters: [
          { name: "name", in: "body", type: "string", required: true },
          { name: "email", in: "body", type: "string", required: true },
          { name: "password", in: "body", type: "string", required: true },
        ],
        response: { id: "usr_02", workspaceId: "ws_01", status: "created" },
      },
    ],
  },
  {
    id: "workflow-endpoints",
    title: "Workflows",
    description: "List, create, read, update, and remove structured workflow graphs.",
    endpoints: [
      {
        method: "GET",
        path: "/workflows",
        description: "List workflows available to the workspace.",
        parameters: [
          { name: "cursor", in: "query", type: "string", required: false },
          { name: "limit", in: "query", type: "number", required: false },
        ],
        response: {
          data: [{ id: "wf_01", name: "Support triage", status: "draft" }],
          nextCursor: null,
        },
      },
      {
        method: "POST",
        path: "/workflows",
        description: "Create a workflow from a validated graph.",
        parameters: [
          { name: "name", in: "body", type: "string", required: true },
          { name: "graph", in: "body", type: "object", required: true },
        ],
        response: { id: "wf_01", name: "Support triage", version: 1 },
      },
      {
        method: "GET",
        path: "/workflows/{id}",
        description: "Read one workflow and its current graph.",
        parameters: [{ name: "id", in: "path", type: "string", required: true }],
        response: { id: "wf_01", name: "Support triage", nodes: 4, edges: 3 },
      },
      {
        method: "PUT",
        path: "/workflows/{id}",
        description: "Replace workflow configuration or graph data.",
        parameters: [
          { name: "id", in: "path", type: "string", required: true },
          { name: "graph", in: "body", type: "object", required: true },
        ],
        response: { id: "wf_01", version: 2, status: "validated" },
      },
      {
        method: "DELETE",
        path: "/workflows/{id}",
        description: "Remove a workflow from the workspace.",
        parameters: [{ name: "id", in: "path", type: "string", required: true }],
        response: { id: "wf_01", deleted: true },
      },
    ],
  },
  {
    id: "execution-endpoints",
    title: "Executions",
    description: "Start a run and inspect recorded workflow or step status.",
    endpoints: [
      {
        method: "POST",
        path: "/workflows/{id}/run",
        description: "Start an execution for a validated workflow.",
        parameters: [
          { name: "id", in: "path", type: "string", required: true },
          { name: "input", in: "body", type: "object", required: false },
        ],
        response: { executionId: "run_048", status: "queued" },
      },
      {
        method: "GET",
        path: "/executions",
        description: "List recent executions for the workspace.",
        parameters: [{ name: "status", in: "query", type: "string", required: false }],
        response: { data: [{ id: "run_048", workflowId: "wf_01", status: "success" }] },
      },
      {
        method: "GET",
        path: "/executions/{id}",
        description: "Read one execution and its recorded steps.",
        parameters: [{ name: "id", in: "path", type: "string", required: true }],
        response: { id: "run_048", status: "success", steps: 4, durationMs: 842 },
      },
    ],
  },
  {
    id: "webhook-endpoints",
    title: "Webhooks",
    description: "Deliver an external event payload to a Phase 2 webhook trigger.",
    endpoints: [
      {
        method: "POST",
        path: "/hooks/{workflowId}",
        description: "Trigger a workflow with an inbound event.",
        parameters: [
          { name: "workflowId", in: "path", type: "string", required: true },
          { name: "event", in: "body", type: "object", required: true },
        ],
        response: { accepted: true, executionId: "run_049" },
      },
    ],
  },
  {
    id: "schedule-endpoints",
    title: "Schedules",
    description: "Attach an intended Phase 2 schedule to a validated workflow.",
    endpoints: [
      {
        method: "POST",
        path: "/workflows/{id}/schedule",
        description: "Create or update a workflow schedule.",
        parameters: [
          { name: "id", in: "path", type: "string", required: true },
          { name: "cron", in: "body", type: "string", required: true },
          { name: "timezone", in: "body", type: "string", required: true },
        ],
        response: { workflowId: "wf_01", schedule: "0 9 * * 1", active: true },
      },
    ],
  },
];

export function ApiReferencePage() {
  return (
    <article className="docs-article api-reference">
      <nav className="docs-breadcrumb" aria-label="Breadcrumb">
        <Link to="/docs">Docs</Link>
        <span>/</span>
        <span>API Reference</span>
      </nav>
      <DocPageHeader
        eyebrow="Reference"
        title="API Reference"
        intro="An illustrative contract for workflows, executions, event triggers, and schedules."
      />
      <div className="api-banner" role="note">
        <strong>
          Endpoints shown are illustrative and will be updated to match the final backend.
        </strong>
      </div>
      <section id="api-overview" className="api-overview">
        <div>
          <span>Base URL</span>
          <code>https://api.flowforge.example/v1</code>
        </div>
        <div>
          <span>Authentication</span>
          <code>Authorization: Bearer &lt;token&gt;</code>
        </div>
        <div>
          <span>Rate limits</span>
          <p>
            Limits are not finalized. Clients should handle <code>429</code> and respect a future{" "}
            <code>Retry-After</code> header.
          </p>
        </div>
      </section>
      {apiGroups.map((group) => (
        <ApiGroup key={group.id} {...group} />
      ))}
      <section id="workflow-graph" className="api-group">
        <div className="api-group-heading">
          <div>
            <span className="docs-eyebrow">Structured graph</span>
            <h2 className="display">Workflow graph JSON</h2>
          </div>
          <p>Nodes describe work. Edges establish order. Conditions make a route explicit.</p>
        </div>
        <CopyBlock
          label="Example workflow graph"
          code={`{\n  "nodes": [\n    { "id": "trigger_1", "type": "webhook" },\n    { "id": "condition_1", "type": "condition",\n      "config": { "field": "priority", "operator": "eq", "value": "high" } },\n    { "id": "action_1", "type": "notification" }\n  ],\n  "edges": [\n    { "from": "trigger_1", "to": "condition_1" },\n    { "from": "condition_1", "to": "action_1", "when": true }\n  ]\n}`}
        />
      </section>
      <section id="error-codes" className="api-group">
        <div className="api-group-heading">
          <div>
            <span className="docs-eyebrow">Errors</span>
            <h2 className="display">Error codes</h2>
          </div>
          <p>Illustrative error shapes use a stable HTTP status and a readable detail.</p>
        </div>
        <div className="api-error-table">
          <table>
            <thead>
              <tr>
                <th>Status</th>
                <th>Code</th>
                <th>Meaning</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["400", "invalid_request", "A field or graph connection is invalid."],
                ["401", "unauthorized", "The bearer token is missing or invalid."],
                ["404", "not_found", "The requested resource could not be found."],
                ["409", "workflow_conflict", "The workflow changed during the request."],
                ["422", "graph_invalid", "The graph cannot be validated for execution."],
                ["429", "rate_limited", "The client should wait before retrying."],
                ["500", "internal_error", "The request failed unexpectedly."],
              ].map(([status, code, meaning]) => (
                <tr key={status}>
                  <td>{status}</td>
                  <td>
                    <code>{code}</code>
                  </td>
                  <td>{meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <DocsPager
        previous={{ label: "Tutorials", to: "/docs/tutorials" }}
        next={{ label: "Documentation", to: "/docs" }}
      />
    </article>
  );
}

function ApiGroup({
  id,
  title,
  description,
  endpoints,
}: {
  id: string;
  title: string;
  description: string;
  endpoints: ApiEndpoint[];
}) {
  return (
    <section id={id} className="api-group">
      <div className="api-group-heading">
        <div>
          <span className="docs-eyebrow">Endpoint group</span>
          <h2 className="display">{title}</h2>
        </div>
        <p>{description}</p>
      </div>
      {endpoints.map((endpoint) => (
        <ApiEndpointRow key={`${endpoint.method}-${endpoint.path}`} endpoint={endpoint} />
      ))}
    </section>
  );
}

function ApiEndpointRow({ endpoint }: { endpoint: ApiEndpoint }) {
  return (
    <article className="api-endpoint">
      <div className="api-endpoint-copy">
        <div className="api-endpoint-title">
          <span className={`method-badge method-${endpoint.method.toLowerCase()}`}>
            {endpoint.method}
          </span>
          <code>{endpoint.path}</code>
        </div>
        <p>{endpoint.description}</p>
        <div className="parameter-table">
          <table>
            <thead>
              <tr>
                <th>Parameter</th>
                <th>In</th>
                <th>Type</th>
                <th>Required</th>
              </tr>
            </thead>
            <tbody>
              {endpoint.parameters.map((parameter) => (
                <tr key={`${parameter.in}-${parameter.name}`}>
                  <td>
                    <code>{parameter.name}</code>
                  </td>
                  <td>{parameter.in}</td>
                  <td>{parameter.type}</td>
                  <td>{parameter.required ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <ApiCodePanel endpoint={endpoint} />
    </article>
  );
}

function ApiCodePanel({ endpoint }: { endpoint: ApiEndpoint }) {
  const [language, setLanguage] = useState<"cURL" | "JavaScript" | "Python">("cURL");
  const [copied, setCopied] = useState(false);
  const code = apiSnippet(endpoint, language);
  const copy = async () => {
    await navigator.clipboard?.writeText(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div className="api-code-panel">
      <div
        className="api-code-tabs"
        role="tablist"
        aria-label={`${endpoint.method} ${endpoint.path} code language`}
      >
        {(["cURL", "JavaScript", "Python"] as const).map((item) => (
          <button
            key={item}
            role="tab"
            aria-selected={language === item}
            className={language === item ? "active" : ""}
            onClick={() => setLanguage(item)}
          >
            {item}
          </button>
        ))}
        <button className="api-copy" onClick={copy} aria-label="Copy request example">
          {copied ? <Check size={13} /> : <Copy size={13} />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
      <div className="api-response-label">Sample JSON response</div>
      <pre className="api-response">
        <code>{JSON.stringify(endpoint.response, null, 2)}</code>
      </pre>
    </div>
  );
}

function apiSnippet(endpoint: ApiEndpoint, language: "cURL" | "JavaScript" | "Python") {
  const url = `https://api.flowforge.example/v1${endpoint.path}`;
  const hasBody = endpoint.method === "POST" || endpoint.method === "PUT";
  const body = hasBody ? `{"example": "value"}` : "";
  if (language === "JavaScript")
    return `const response = await fetch("${url}", {\n  method: "${endpoint.method}",\n  headers: {\n    "Authorization": "Bearer <token>",\n    "Content-Type": "application/json"\n  }${hasBody ? `,\n  body: JSON.stringify(${body})` : ""}\n});\n\nconst data = await response.json();`;
  if (language === "Python")
    return `import requests\n\nresponse = requests.${endpoint.method.toLowerCase()}(\n    "${url}",\n    headers={"Authorization": "Bearer <token>"}${hasBody ? `,\n    json=${body}` : ""}\n)\n\ndata = response.json()`;
  return `curl -X ${endpoint.method} \\\n  "${url}" \\\n  -H "Authorization: Bearer <token>" \\\n  -H "Content-Type: application/json"${hasBody ? ` \\\n  -d '${body}'` : ""}`;
}

function DocSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="docs-prose-section">
      <h2 className="display">{title}</h2>
      {children}
    </section>
  );
}
function DocSteps({ items }: { items: string[] }) {
  return (
    <ol className="doc-steps">
      {items.map((item, index) => (
        <li key={item}>
          <span>0{index + 1}</span>
          <p>{item}</p>
        </li>
      ))}
    </ol>
  );
}
