import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { Link, NavLink, useLocation } from "react-router";
import {
  Activity,
  ArrowRight,
  Blocks,
  Bot,
  Braces,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Clock3,
  Code2,
  Database,
  FileClock,
  GitBranch,
  Globe2,
  Grip,
  Layers3,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Play,
  RefreshCw,
  Settings,
  Sheet,
  Sparkles,
  Webhook,
  X,
} from "lucide-react";
import { useAuth } from "./product/AuthContext";

const phases = [
  {
    short: "Core",
    chip: "Phase 1 · Core",
    title: "Rules you can see",
    desc: "Build dependable logic from clear, connected steps.",
    bullets: ["Drag-and-drop nodes", "Conditional routing", "Complete run history"],
  },
  {
    short: "Resilience",
    chip: "Phase 2 · Resilience",
    title: "Automation that runs itself",
    desc: "Keep work moving when events arrive or services fail.",
    bullets: [
      "APIs, schedules, and webhooks",
      "Live status and retry policies",
      "Reusable templates",
    ],
  },
  {
    short: "AI & Analytics",
    chip: "Phase 3 · AI",
    title: "Agents that think with you",
    desc: "Move from instructions to validated, improving systems.",
    bullets: [
      "Plain-English generation",
      "Tool use, delegation, and recovery",
      "Run analytics and suggestions",
    ],
  },
];

const fade = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { duration: 0.38, ease: "easeOut" as const } },
};

function Reveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-60px" });
  const reduced = useReducedMotion();
  return (
    <motion.div
      ref={ref}
      variants={fade}
      initial={reduced ? "show" : "hidden"}
      animate={inView ? "show" : "hidden"}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function Bolt({ className = "" }: { className?: string }) {
  return (
    <span className={`bolt ${className}`} aria-hidden="true">
      ϟ
    </span>
  );
}

function Chip({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return <span className={`phase-chip ${dark ? "phase-chip-dark" : ""}`}>{children}</span>;
}

export function Navbar() {
  const [open, setOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const { isLoggedIn, user, signOut } = useAuth();
  const groups = [
    {
      label: "Product",
      links: [
        ["Features", "/features"],
        ["How it works", "/how-it-works"],
        ["Use cases", "/use-cases"],
      ],
    },
    {
      label: "Company",
      links: [
        ["About", "/about"],
        ["Blog", "/blog"],
        ["Contact", "/contact"],
      ],
    },
  ];
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  useEffect(() => {
    setOpen(false);
    setUserMenuOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    if (!userMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setUserMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [userMenuOpen]);
  const activeGroup = (links: string[][]) =>
    links.some(
      ([, path]) => location.pathname === path || location.pathname.startsWith(`${path}/`),
    );
  return (
    <header className={`nav-wrap ${scrolled ? "nav-scrolled" : ""}`}>
      <nav className="container-shell nav-inner" aria-label="Primary navigation">
        <Link to="/" className="logo" aria-label="FlowForge home">
          <Bolt />
          <span>FlowForge</span>
        </Link>
        <div className="nav-desktop hidden items-center gap-7 lg:flex">
          <div className="nav-dropdown">
            <button
              aria-haspopup="true"
              className={`nav-link ${activeGroup(groups[0].links) ? "active" : ""}`}
            >
              Product <ChevronRight size={13} />
            </button>
            <div className="nav-dropdown-menu">
              {groups[0].links.map(([label, path]) => (
                <NavLink key={path} to={path}>
                  {label}
                  <ChevronRight size={14} />
                </NavLink>
              ))}
            </div>
          </div>
          <NavLink
            to="/pricing"
            className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
          >
            Pricing
          </NavLink>
          <NavLink to="/docs" className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
            Docs
          </NavLink>
          <div className="nav-dropdown">
            <button
              aria-haspopup="true"
              className={`nav-link ${activeGroup(groups[1].links) ? "active" : ""}`}
            >
              Company <ChevronRight size={13} />
            </button>
            <div className="nav-dropdown-menu">
              {groups[1].links.map(([label, path]) => (
                <NavLink key={path} to={path}>
                  {label}
                  <ChevronRight size={14} />
                </NavLink>
              ))}
            </div>
          </div>
        </div>
        <div className="hidden items-center gap-2 lg:flex">
          {isLoggedIn && user ? (
            <>
              <div className="nav-user-wrap" ref={userMenuRef}>
                <button
                  type="button"
                  className="nav-user-button"
                  onClick={() => setUserMenuOpen((prev) => !prev)}
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                >
                  <span className="nav-user-avatar">
                    {user.avatarUrl ? <img src={user.avatarUrl} alt={user.name} /> : user.initials}
                  </span>
                  <span className="nav-user-name">{user.name}</span>
                  <ChevronDown size={13} />
                </button>
                {userMenuOpen && (
                  <div className="nav-user-menu" role="menu">
                    <div className="nav-user-meta">
                      <strong>{user.name}</strong>
                      <small>{user.email}</small>
                    </div>
                    <Link to="/app" role="menuitem">
                      <LayoutDashboard size={14} />
                      Dashboard
                    </Link>
                    <Link to="/app/settings" role="menuitem">
                      <Settings size={14} />
                      Settings
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        signOut();
                      }}
                    >
                      <LogOut size={14} />
                      Sign out
                    </button>
                  </div>
                )}
              </div>
              <Link to="/app" className="button button-primary button-small">
                Dashboard <ArrowRight size={14} />
              </Link>
            </>
          ) : (
            <>
              <Link to="/login" className="button button-ghost">
                Sign in
              </Link>
              <Link to="/signup" className="button button-primary button-small">
                Start building
              </Link>
            </>
          )}
        </div>
        <button
          className="icon-button lg:hidden"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label="Toggle menu"
        >
          {open ? <X size={21} /> : <Menu size={21} />}
        </button>
      </nav>
      <AnimatePresence>
        {open && (
          <motion.div
            id="mobile-menu"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="mobile-menu"
          >
            <span className="mobile-menu-label">Product</span>
            {groups[0].links.map(([label, path]) => (
              <NavLink key={path} to={path}>
                {label}
                <ChevronRight size={16} />
              </NavLink>
            ))}
            <NavLink to="/pricing">
              Pricing
              <ChevronRight size={16} />
            </NavLink>
            <NavLink to="/docs">
              Docs
              <ChevronRight size={16} />
            </NavLink>
            <span className="mobile-menu-label">Company</span>
            {groups[1].links.map(([label, path]) => (
              <NavLink key={path} to={path}>
                {label}
                <ChevronRight size={16} />
              </NavLink>
            ))}
            {isLoggedIn && user ? (
              <div className="pt-3">
                <div className="mobile-user-card">
                  <span className="nav-user-avatar">
                    {user.avatarUrl ? <img src={user.avatarUrl} alt={user.name} /> : user.initials}
                  </span>
                  <div>
                    <strong>{user.name}</strong>
                    <small>{user.email}</small>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2">
                  <Link className="button button-primary" to="/app">
                    Dashboard
                  </Link>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => {
                      setOpen(false);
                      signOut();
                    }}
                  >
                    Sign out
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-3">
                <Link className="button button-secondary" to="/login">
                  Sign in
                </Link>
                <Link className="button button-primary" to="/signup">
                  Start building
                </Link>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

type NodeStatus = "idle" | "running" | "success" | "error";
const nodeData = [
  { x: 32, y: 64, w: 152, title: "New support request", type: "Webhook" },
  { x: 238, y: 64, w: 152, title: "Classify urgency", type: "AI Agent" },
  { x: 444, y: 64, w: 140, title: "Urgent?", type: "Condition" },
  { x: 638, y: 18, w: 142, title: "Alert team", type: "Slack" },
  { x: 638, y: 130, w: 142, title: "Log row", type: "Sheets" },
  { x: 826, y: 74, w: 156, title: "Confirm to sender", type: "Email" },
];
const edges = [
  "M184 103 C210 103 212 103 238 103",
  "M390 103 C416 103 418 103 444 103",
  "M584 103 C612 103 610 57 638 57",
  "M584 103 C612 103 610 169 638 169",
  "M780 57 C810 57 800 113 826 113",
  "M780 169 C810 169 800 113 826 113",
];

export function WorkflowCanvas({
  replay = 0,
  compact = false,
}: {
  replay?: number;
  compact?: boolean;
}) {
  const [step, setStep] = useState(0);
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { once: false, amount: 0.3 });
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!visible) return;
    setStep(0);
    setFailed(false);
    if (reduced) {
      setStep(7);
      return;
    }
    let n = 0;
    const interval = window.setInterval(() => {
      n += 1;
      if (n === 4) {
        setFailed(true);
        setStep(4);
      } else if (n === 5) {
        setFailed(false);
        setStep(3);
      } else setStep(Math.min(n, 7));
      if (n >= 7) window.clearInterval(interval);
    }, 720);
    return () => window.clearInterval(interval);
  }, [visible, replay, reduced]);
  const statusAt = (i: number): NodeStatus => {
    if (i === 3 && failed) return "error";
    if (step > i + 1) return "success";
    if (step === i + 1) return "running";
    return "idle";
  };
  return (
    <div
      ref={ref}
      className={`workflow-canvas ${compact ? "workflow-compact" : ""}`}
      aria-label="Animated workflow showing a support request being classified, routed, retried, and confirmed"
      role="img"
    >
      <svg viewBox="0 0 1014 226" className="canvas-svg" aria-hidden="true">
        <defs>
          <pattern id="dotGrid" width="18" height="18" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="var(--grid-dot)" />
          </pattern>
        </defs>
        <rect width="1014" height="226" rx="18" fill="url(#dotGrid)" opacity=".65" />
        {edges.map((d, i) => (
          <motion.path
            key={d}
            d={d}
            fill="none"
            stroke="var(--accent-soft)"
            strokeWidth="2"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0.2 }}
            animate={{ pathLength: step > i ? 1 : 0, opacity: step > i ? 0.75 : 0.2 }}
            transition={{ duration: 0.5 }}
          />
        ))}
        <text x="610" y="48" className="edge-label">
          YES
        </text>
        <text x="610" y="164" className="edge-label">
          NO
        </text>
        {nodeData.map((node, i) => {
          const status = statusAt(i);
          return (
            <g
              key={node.title}
              transform={`translate(${node.x} ${node.y})`}
              className={`svg-node ${status}`}
            >
              <rect width={node.w} height="78" rx="12" />
              <circle cx="16" cy="17" r="4" className="status-dot" />
              <text x="27" y="21" className="node-type">
                {node.type.toUpperCase()}
              </text>
              <text x="14" y="48" className="node-title">
                {node.title}
              </text>
              {status === "error" && (
                <>
                  <rect x="14" y="57" rx="5" width="65" height="14" className="retry-bg" />
                  <text x="21" y="67" className="retry-text">
                    RETRY 1/3
                  </text>
                </>
              )}
              {status === "success" && (
                <text x={node.w - 20} y="22" className="check-mark">
                  ✓
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="mobile-flow" aria-hidden="true">
        {nodeData.map((node, i) => (
          <div key={node.title} className="contents">
            <div className={`mobile-node ${statusAt(i)}`}>
              <span>{node.type}</span>
              <strong>{node.title}</strong>
              {i === 3 && failed && <em>Retry 1/3</em>}
            </div>
            {i < nodeData.length - 1 && <div className="mobile-connector" />}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Hero() {
  const [replay, setReplay] = useState(0);
  const [prompt, setPrompt] = useState("");
  const { isLoggedIn } = useAuth();
  const play = () => {
    setReplay((r) => r + 1);
    document.querySelector("#live-demo")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  return (
    <section id="product" className="hero section-pad">
      <div className="container-shell">
        <Reveal className="mx-auto max-w-5xl text-center">
          <span className="hero-chip">
            <Bolt /> Visual workflows · AI agents · One canvas
          </span>
          <h1 className="display hero-title">
            Command your workflows.
            <br />
            <em>Don’t code them.</em>
          </h1>
          <p className="hero-copy">
            FlowForge turns triggers, conditions, and AI agents into automations you can see,
            monitor, and trust—from your first rule to a fully autonomous agent.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link className="button button-primary" to={isLoggedIn ? "/app" : "/signup"}>
              {isLoggedIn ? "Open Dashboard" : "Start building free"} <ArrowRight size={16} />
            </Link>
            <button className="button button-secondary" onClick={play}>
              <Play size={15} fill="currentColor" /> Watch it run
            </button>
          </div>
        </Reveal>
        <Reveal className="prompt-wrap">
          <div className="prompt-label">
            <Chip>Phase 3 · AI</Chip>
            <span>Example · Start with a sentence</span>
          </div>
          <form
            className="prompt-box"
            onSubmit={(e) => {
              e.preventDefault();
              play();
            }}
          >
            <Sparkles size={18} aria-hidden="true" />
            <label className="sr-only" htmlFor="workflow-prompt">
              Describe an automation
            </label>
            <input
              id="workflow-prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe an automation… e.g. When a form is submitted, summarise it with AI and post to Slack"
            />
            <button type="submit" className="button button-primary button-small">
              <Bolt /> Generate
            </button>
          </form>
        </Reveal>
        <Reveal className="canvas-shell">
          <div className="canvas-toolbar">
            <div>
              <i />
              <i />
              <i />
            </div>
            <span>Example run · Support triage</span>
            <span className="live-label">
              <Activity size={13} /> Monitoring
            </span>
          </div>
          <div id="live-demo">
            <WorkflowCanvas replay={replay} />
          </div>
          <p className="canvas-caption">
            <Bolt /> Every step is visible. Every failure is recoverable.
          </p>
        </Reveal>
      </div>
    </section>
  );
}

const integrations = [
  [Webhook, "Webhooks"],
  [Globe2, "HTTP API"],
  [CalendarClock, "Schedules"],
  [Mail, "Email"],
  [MessageSquare, "Slack"],
  [Sheet, "Sheets"],
  [Database, "Database"],
  [Bot, "LLMs"],
];
export function Integrations() {
  return (
    <section className="integration-section" aria-labelledby="integrations-title">
      <div className="container-shell text-center">
        <Reveal>
          <p className="eyebrow">Integrations we’re building toward</p>
          <h2 id="integrations-title" className="display text-3xl md:text-4xl">
            Connect the tools your work already runs on
          </h2>
        </Reveal>
        <div className="integration-row">
          {integrations.map(([Icon, label]) => {
            const C = Icon as typeof Webhook;
            return (
              <div className="integration-item" key={label as string}>
                <C size={19} />
                <span>{label as string}</span>
              </div>
            );
          })}
        </div>
        <p className="section-note">Starting with the essentials, growing with every release.</p>
      </div>
    </section>
  );
}

function PhaseIllustration({ phase }: { phase: number }) {
  const icons = [Webhook, phase === 0 ? GitBranch : Globe2, phase === 2 ? Bot : RefreshCw];
  return (
    <div className="phase-illustration">
      <div className="mini-canvas">
        {icons.map((Icon, i) => (
          <div className="contents" key={i}>
            <motion.div
              layout
              className={`mini-node n${i}`}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: i * 0.12 }}
            >
              <Icon size={17} />
              <span>
                {phase === 0
                  ? ["Trigger", "If / Else", "Action"][i]
                  : phase === 1
                    ? ["Webhook", "API call", "Retry"][i]
                    : ["Prompt", "AI Agent", "Validated"][i]}
              </span>
            </motion.div>
            {i < 2 && (
              <motion.div
                className="mini-line"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ delay: 0.15 + i * 0.12 }}
              />
            )}
          </div>
        ))}
      </div>
      <div className="phase-status">
        <span />
        <span>
          {phase === 0 ? "Ready to run" : phase === 1 ? "Listening for events" : "Graph validated"}
        </span>
        <Check size={14} />
      </div>
    </div>
  );
}

export function PhaseTabs() {
  const [active, setActive] = useState(0);
  return (
    <section className="section-pad" id="phases" aria-labelledby="phase-heading">
      <div className="container-shell">
        <Reveal className="section-heading">
          <p className="eyebrow">From rules to agents</p>
          <h2 id="phase-heading" className="display section-title">
            Start simple. Scale to autonomous.
          </h2>
          <p>One canvas that grows with the way you work.</p>
        </Reveal>
        <div className="phase-tabs" role="tablist" aria-label="Product phases">
          <div className="phase-progress" aria-hidden="true">
            <motion.span animate={{ width: `${active * 50}%` }} />
            <motion.b animate={{ left: `calc(${active * 50}% - 10px)` }}>
              <Bolt />
            </motion.b>
          </div>
          {phases.map((phase, i) => (
            <button
              key={phase.short}
              role="tab"
              aria-selected={active === i}
              aria-controls="phase-panel"
              onClick={() => setActive(i)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") setActive((i + 1) % 3);
                if (e.key === "ArrowLeft") setActive((i + 2) % 3);
              }}
              className={active === i ? "selected" : ""}
            >
              <span>0{i + 1}</span>
              <strong>{phase.short}</strong>
              <Chip>{phase.chip}</Chip>
            </button>
          ))}
        </div>
        <div id="phase-panel" role="tabpanel" className="phase-panel">
          <AnimatePresence mode="wait">
            <motion.div
              key={active}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="phase-copy"
            >
              <Chip>{phases[active].chip}</Chip>
              <h3 className="display">{phases[active].title}</h3>
              <p>{phases[active].desc}</p>
              <ul>
                {phases[active].bullets.map((b) => (
                  <li key={b}>
                    <Check size={16} />
                    {b}
                  </li>
                ))}
              </ul>
            </motion.div>
          </AnimatePresence>
          <PhaseIllustration phase={active} />
        </div>
      </div>
    </section>
  );
}

function BentoCard({
  title,
  text,
  phase,
  size = "",
  children,
}: {
  title: string;
  text: string;
  phase: string;
  size?: string;
  children: ReactNode;
}) {
  return (
    <Reveal className={`bento-card ${size}`}>
      <div>
        <Chip>{phase}</Chip>
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
      <div className="bento-visual">{children}</div>
    </Reveal>
  );
}
export function BentoGrid() {
  return (
    <section className="section-pad bg-[var(--surface)]" aria-labelledby="features-title">
      <div className="container-shell">
        <Reveal className="section-heading">
          <p className="eyebrow">Built for clarity</p>
          <h2 id="features-title" className="display section-title">
            Power without the mystery.
          </h2>
          <p>Design, run, and repair from the same calm workspace.</p>
        </Reveal>
        <div className="bento-grid">
          <BentoCard
            title="Drag-and-drop canvas"
            text="Build a flow as quickly as you can explain it."
            phase="Phase 1 · Core"
            size="bento-wide"
          >
            <MiniNodes />
          </BentoCard>
          <BentoCard
            title="Conditional routing"
            text="Send every case down the right path."
            phase="Phase 1 · Core"
          >
            <BranchVisual />
          </BentoCard>
          <BentoCard
            title="Live execution monitor"
            text="Watch each step move from queued to done."
            phase="Phase 2 · Resilience"
          >
            <MiniLogs />
          </BentoCard>
          <BentoCard
            title="Retry & recovery"
            text="Re-run just the step that broke."
            phase="Phase 2 · Resilience"
          >
            <div className="retry-visual">
              <RefreshCw size={22} />
              <span>HTTP request</span>
              <b>Retry 2/3</b>
              <div className="retry-bar">
                <i />
              </div>
            </div>
          </BentoCard>
          <BentoCard
            title="Webhooks & schedules"
            text="Run on an event or right on time."
            phase="Phase 2 · Resilience"
          >
            <div className="schedule">
              <CalendarClock size={20} />
              <span>
                <small>SCHEDULE</small>Every weekday · 9:00 AM
              </span>
              <b>Active</b>
            </div>
          </BentoCard>
          <BentoCard
            title="Reusable templates"
            text="Begin with a pattern, then make it yours."
            phase="Phase 2 · Resilience"
            size="bento-wide"
          >
            <TemplatesVisual />
          </BentoCard>
        </div>
      </div>
    </section>
  );
}
function MiniNodes() {
  return (
    <div className="card-nodes">
      <div>
        <Webhook size={18} />
        Form received
      </div>
      <i />
      <div>
        <Bot size={18} />
        Summarise
      </div>
      <i />
      <div>
        <Mail size={18} />
        Send update
      </div>
    </div>
  );
}
function BranchVisual() {
  return (
    <svg
      viewBox="0 0 300 120"
      className="branch-svg"
      aria-label="If or else workflow branch"
      role="img"
    >
      <path d="M60 60H140M140 60C170 60 165 25 195 25M140 60C170 60 165 95 195 95" />
      <rect x="20" y="39" width="80" height="42" rx="9" />
      <rect x="195" y="5" width="90" height="40" rx="9" />
      <rect x="195" y="75" width="90" height="40" rx="9" />
      <text x="38" y="64">
        Urgent?
      </text>
      <text x="218" y="30">
        Alert
      </text>
      <text x="217" y="100">
        Archive
      </text>
      <text x="158" y="25">
        YES
      </text>
      <text x="160" y="102">
        NO
      </text>
    </svg>
  );
}
function MiniLogs() {
  return (
    <div className="mini-logs">
      {[
        ["success", "Webhook received"],
        ["success", "Payload validated"],
        ["running", "Agent classifying"],
        ["idle", "Route result"],
      ].map(([s, t], i) => (
        <motion.div
          key={t}
          initial={{ opacity: 0, x: -5 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true }}
          transition={{ delay: i * 0.18 }}
        >
          <i className={s} />
          <span>{t}</span>
          <time>{i < 2 ? "82ms" : "—"}</time>
        </motion.div>
      ))}
    </div>
  );
}
function TemplatesVisual() {
  return (
    <div className="templates">
      {[
        ["MessageSquare", "Support triage"],
        ["Sheet", "Form to report"],
        ["FileClock", "Weekly digest"],
      ].map(([icon, title], i) => (
        <div key={title}>
          <span>0{i + 1}</span>
          {i === 0 ? <MessageSquare /> : i === 1 ? <Sheet /> : <FileClock />}
          <strong>{title}</strong>
          <small>3–5 steps</small>
        </div>
      ))}
    </div>
  );
}

export function ExecutionShowcase() {
  const runs = [
    ["success", "Support triage", "1.4s", "09:42"],
    ["error", "Weekly digest", "3.8s", "09:17"],
    ["running", "Lead routing", "Running", "09:04"],
    ["success", "Form archive", "842ms", "Yesterday"],
  ];
  return (
    <section className="dark-section section-pad" id="monitor" aria-labelledby="monitor-title">
      <div className="container-shell">
        <Reveal className="dark-heading">
          <Chip dark>Execution history</Chip>
          <h2 id="monitor-title" className="display">
            Open any run. See exactly what happened.
          </h2>
          <p>Inputs, outputs, timings, and errors stay connected to the step that produced them.</p>
        </Reveal>
        <Reveal className="execution-app">
          <div className="run-list">
            <div className="app-panel-title">
              <span>Recent runs</span>
              <FileClock size={16} />
            </div>
            {runs.map(([s, n, d, t], i) => (
              <button key={n} className={i === 0 ? "selected" : ""}>
                <i className={s} />
                <span>
                  <strong>{n}</strong>
                  <small>{t}</small>
                </span>
                <em>{d}</em>
              </button>
            ))}
          </div>
          <div className="run-detail">
            <div className="run-header">
              <div>
                <Chip>Completed</Chip>
                <h3>
                  Support triage <span>#0048</span>
                </h3>
              </div>
              <span className="sample-label">Sample data</span>
            </div>
            <div className="stats-row">
              <div>
                <small>Success rate</small>
                <strong>96.2%</strong>
              </div>
              <div>
                <small>Avg latency</small>
                <strong>1.4s</strong>
              </div>
              <div>
                <small>Failures this week</small>
                <strong>3</strong>
              </div>
            </div>
            <div className="timeline">
              <div className="timeline-step">
                <i />
                <div>
                  <header>
                    <strong>Webhook received</strong>
                    <time>82ms</time>
                  </header>
                  <pre>{`{ "ticket": "REQ-184",\n  "channel": "support" }`}</pre>
                </div>
              </div>
              <div className="timeline-step">
                <i />
                <div>
                  <header>
                    <strong>AI Agent · Classify</strong>
                    <time>912ms</time>
                  </header>
                  <div className="io-grid">
                    <pre>
                      <b>INPUT</b>
                      {`\n{ "text": "Cannot access…" }`}
                    </pre>
                    <pre>
                      <b>OUTPUT</b>
                      {`\n{ "urgency": "high" }`}
                    </pre>
                  </div>
                </div>
              </div>
              <div className="timeline-step">
                <i />
                <div>
                  <header>
                    <strong>Slack · Alert team</strong>
                    <time>406ms</time>
                  </header>
                  <p>
                    Message delivered to <code>#support-priority</code>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function AgentChat() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.3 });
  return (
    <section className="section-pad" id="agent" aria-labelledby="agent-title">
      <div className="container-shell agent-grid">
        <Reveal className="agent-chat">
          <div className="chat-top">
            <span>
              <Bolt /> Example · FlowForge Agent
            </span>
            <Chip>Phase 3 · AI</Chip>
          </div>
          <div className="user-message">
            Every Monday, pull last week’s form responses, summarise them, and email my team.
          </div>
          <div className="agent-response">
            <Bot size={18} />
            <div>
              <p>I built a four-step workflow and checked each connection.</p>
              <div ref={ref} className="agent-graph">
                {["Schedule", "Get responses", "Summarise", "Email team"].map((n, i) => (
                  <div className="contents" key={n}>
                    <motion.span
                      initial={{ opacity: 0, y: 6 }}
                      animate={inView ? { opacity: 1, y: 0 } : {}}
                      transition={{ delay: i * 0.18 }}
                    >
                      {n}
                    </motion.span>
                    {i < 3 && (
                      <motion.i
                        initial={{ scaleX: 0 }}
                        animate={inView ? { scaleX: 1 } : {}}
                        transition={{ delay: 0.1 + i * 0.18 }}
                      />
                    )}
                  </div>
                ))}
              </div>
              <b className="validated">
                <Check size={14} /> Validated
              </b>
            </div>
          </div>
        </Reveal>
        <Reveal className="agent-copy">
          <Chip>Phase 3 · Advanced</Chip>
          <h2 id="agent-title" className="display section-title">
            Meet your workflow agent.
          </h2>
          <p className="lead">
            Describe the outcome. FlowForge maps the steps, checks the graph, and gives you control
            before anything runs.
          </p>
          <div className="point-list">
            {[
              [
                MessageSquare,
                "Describe it in plain English",
                "Turn intent into a visible, editable graph.",
              ],
              [
                CircleDot,
                "Validated before it runs",
                "Catch broken links and missing fields early.",
              ],
              [Bot, "Agents that use tools", "Share context and hand off focused tasks."],
            ].map(([Icon, t, d]) => {
              const I = Icon as typeof Bot;
              return (
                <div key={t as string}>
                  <I />
                  <span>
                    <strong>{t as string}</strong>
                    <p>{d as string}</p>
                  </span>
                </div>
              );
            })}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

const cases = [
  {
    name: "Student clubs",
    text: "Send event sign-ups to a roster, alert organizers, and confirm with every attendee.",
    nodes: ["Form", "Add to roster", "Notify", "Confirm"],
  },
  {
    name: "Small teams",
    text: "Collect weekly updates, summarise blockers, and deliver one clear team digest.",
    nodes: ["Schedule", "Collect", "Summarise", "Email"],
  },
  {
    name: "Support desks",
    text: "Classify incoming requests, route urgent cases, and keep a complete audit trail.",
    nodes: ["Webhook", "Classify", "Route", "Log"],
  },
  {
    name: "Developers",
    text: "Receive a webhook, call an API, transform the response, and inspect every output.",
    nodes: ["Webhook", "HTTP", "Transform", "Inspect"],
  },
];
export function UseCaseTabs() {
  const [active, setActive] = useState(0);
  return (
    <section className="section-pad bg-[var(--surface)]" aria-labelledby="use-cases-title">
      <div className="container-shell">
        <Reveal className="section-heading">
          <p className="eyebrow">Example workflows</p>
          <h2 id="use-cases-title" className="display section-title">
            A clear path for every kind of work.
          </h2>
        </Reveal>
        <div className="use-tabs" role="tablist" aria-label="Example workflow audiences">
          {cases.map((c, i) => (
            <button
              role="tab"
              aria-selected={active === i}
              className={active === i ? "selected" : ""}
              key={c.name}
              onClick={() => setActive(i)}
            >
              {c.name}
            </button>
          ))}
        </div>
        <div className="use-panel" role="tabpanel">
          <AnimatePresence mode="wait">
            <motion.div
              key={active}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="use-copy"
            >
              <span>EXAMPLE 0{active + 1}</span>
              <p>{cases[active].text}</p>
              <Link to="/use-cases">
                Explore examples <ArrowRight size={15} />
              </Link>
            </motion.div>
          </AnimatePresence>
          <div className="use-flow">
            {cases[active].nodes.map((n, i) => (
              <div className="contents" key={n}>
                <motion.div
                  key={`${active}-${n}`}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.1 }}
                >
                  <small>STEP 0{i + 1}</small>
                  <strong>{n}</strong>
                </motion.div>
                {i < 3 && <ArrowRight size={17} />}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function HowItWorks() {
  const data = [
    [Grip, "Design on the canvas", "Connect triggers, logic, and actions with a drag."],
    [Play, "Validate & run", "Check the graph, then run it with confidence."],
    [Activity, "Monitor, retry, improve", "Inspect every step and recover without starting over."],
  ];
  return (
    <section className="section-pad" id="how" aria-labelledby="how-title">
      <div className="container-shell">
        <Reveal className="section-heading">
          <p className="eyebrow">How it works</p>
          <h2 id="how-title" className="display section-title">
            From idea to running workflow.
          </h2>
        </Reveal>
        <div className="how-grid">
          {data.map(([Icon, t, d], i) => {
            const I = Icon as typeof Grip;
            return (
              <Reveal className="how-step" key={t as string}>
                <span>0{i + 1}</span>
                <I />
                <h3>{t as string}</h3>
                <p>{d as string}</p>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
export function Roadmap() {
  return (
    <section className="roadmap section-pad" id="pricing" aria-labelledby="roadmap-title">
      <div className="container-shell">
        <div className="roadmap-head">
          <div>
            <p className="eyebrow">Roadmap & transparency</p>
            <h2 id="roadmap-title" className="display text-4xl md:text-5xl">
              Built in the open, one stable layer at a time.
            </h2>
          </div>
          <Bolt />
        </div>
        <div className="roadmap-grid">
          {[
            [
              "Phase 1 · Core",
              "Prototype foundation",
              "Visual builder, core nodes, runner, and execution history.",
            ],
            [
              "Phase 2 · Resilience",
              "Advanced extension",
              "Connectors, events, monitoring, retries, and templates.",
            ],
            [
              "Phase 3 · AI",
              "Advanced demo / future",
              "Generated graphs, agents, analytics, and suggestions.",
            ],
          ].map(([p, s, d], i) => (
            <div key={p}>
              <span>0{i + 1}</span>
              <Chip>{p}</Chip>
              <h3>{s}</h3>
              <p>{d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  const columns = [
    [
      "Product",
      [
        ["Features", "/features"],
        ["How it works", "/how-it-works"],
        ["Use cases", "/use-cases"],
        ["Pricing", "/pricing"],
      ],
    ],
    [
      "Resources",
      [
        ["Docs", "/docs"],
        ["Quick Start", "/docs/quick-start"],
        ["API Reference", "/docs/api-reference"],
        ["Tutorials", "/docs/tutorials"],
        ["Blog", "/blog"],
      ],
    ],
    [
      "Company",
      [
        ["About", "/about"],
        ["Contact", "/contact"],
      ],
    ],
    [
      "Legal",
      [
        ["Privacy Policy", "/legal/privacy"],
        ["Terms of Service", "/legal/terms"],
      ],
    ],
  ];
  return (
    <footer>
      <div className="container-shell footer-grid">
        <div className="footer-brand">
          <Link className="logo" to="/">
            <Bolt />
            FlowForge
          </Link>
          <p>The Commands of Zeus.</p>
        </div>
        {columns.map(([title, links]) => (
          <div className="footer-col" key={title as string}>
            <strong>{title as string}</strong>
            {(links as string[][]).map(([label, path]) => (
              <Link to={path} key={path}>
                {label}
              </Link>
            ))}
          </div>
        ))}
      </div>
      <div className="container-shell footer-bottom">
        <span>Made by team sudo MakeUsWin</span>
        <span>© {new Date().getFullYear()} FlowForge</span>
      </div>
    </footer>
  );
}
