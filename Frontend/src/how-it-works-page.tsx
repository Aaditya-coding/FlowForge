import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  Bot,
  Check,
  ChevronDown,
  CircleDot,
  Database,
  GitBranch,
  History,
  Play,
  RefreshCw,
  Webhook,
} from "lucide-react";
import { CTABand, PageHeader, PhaseChip, Section } from "./shared";

const steps = [
  {
    title: "Design on the canvas",
    description:
      "Add trigger, action, and condition nodes, then connect them in the order work should move. Every branch remains visible and editable.",
    points: ["Choose a starting trigger", "Connect actions and conditions", "Review every branch"],
  },
  {
    title: "Convert & validate",
    description:
      "The frontend turns the canvas into a structured workflow graph. The backend checks node connections and required configuration before execution.",
    points: [
      "Create a structured graph",
      "Check connections and fields",
      "Return clear validation details",
    ],
  },
  {
    title: "Execute & record",
    description:
      "The execution engine follows the validated sequence one step at a time. It records outputs, timings, successes, and failures along the way.",
    points: [
      "Run nodes in sequence",
      "Capture step inputs and outputs",
      "Store the final run result",
    ],
  },
  {
    title: "Monitor & improve",
    description:
      "Follow live status, revisit execution history, and retry the exact step that failed. Analytics will help reveal recurring patterns as the platform develops.",
    points: ["Watch live execution status", "Retry recoverable failures", "Learn from run history"],
  },
];

function StepIllustration({ step }: { step: number }) {
  const reduced = useReducedMotion();
  const labels = [
    ["Webhook", "Condition", "Send email"],
    ["Canvas JSON", "Workflow graph", "Validated"],
    ["Queued", "Executing", "Recorded"],
    ["Live status", "Retry", "Run history"],
  ][step];
  const icons = [
    [Webhook, GitBranch, Play],
    [CircleDot, GitBranch, Check],
    [CircleDot, Play, Database],
    [Activity, RefreshCw, History],
  ][step];

  return (
    <div
      className="how-illustration"
      role="img"
      aria-label={`Example of step ${step + 1}: ${steps[step].title}`}
    >
      <span className="sample-label-light">Example</span>
      <svg viewBox="0 0 600 430" aria-hidden="true">
        <defs>
          <pattern id={`how-grid-${step}`} width="20" height="20" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" />
          </pattern>
        </defs>
        <rect
          width="600"
          height="430"
          rx="18"
          className="how-grid-bg"
          fill={`url(#how-grid-${step})`}
        />
        <motion.path
          d="M188 216C222 216 220 216 254 216M364 216C398 216 396 216 430 216"
          className="how-connector"
          fill="none"
          initial={reduced ? { pathLength: 1 } : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.65, ease: "easeOut" }}
        />
        {labels.map((label, index) => {
          const Icon = icons[index];
          return (
            <motion.g
              key={label}
              transform={`translate(${48 + index * 188} 164)`}
              initial={reduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.12 }}
            >
              <rect width="140" height="104" rx="13" className="how-node" />
              <circle
                cx="20"
                cy="20"
                r="4"
                className={
                  index < step || step === 3
                    ? "how-success"
                    : index === 1
                      ? "how-running"
                      : "how-idle"
                }
              />
              <text x="33" y="23" className="how-node-step">
                STEP 0{index + 1}
              </text>
              <foreignObject x="17" y="47" width="20" height="20">
                <Icon size={18} />
              </foreignObject>
              <text x="45" y="61" className="how-node-title">
                {label}
              </text>
              <text x="17" y="86" className="how-node-meta">
                {step === 1
                  ? "SCHEMA OK"
                  : step === 2
                    ? `${86 + index * 103}MS`
                    : step === 3
                      ? "VISIBLE"
                      : "CONNECTED"}
              </text>
            </motion.g>
          );
        })}
        <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.45 }}>
          <rect x="221" y="318" width="158" height="28" rx="14" className="how-status-pill" />
          <circle cx="239" cy="332" r="4" className="how-success" />
          <text x="250" y="335" className="how-status-text">
            {["GRAPH READY", "VALIDATION PASSED", "RUN RECORDED", "STATUS STREAMING"][step]}
          </text>
        </motion.g>
      </svg>
    </div>
  );
}

function ProcessStepper() {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActive(Number(entry.target.getAttribute("data-step")));
        }),
      { rootMargin: "-30% 0px -50%" },
    );
    document.querySelectorAll("[data-step]").forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  return (
    <Section className="process-section" labelledby="process-title">
      <div className="section-heading">
        <p className="eyebrow">Four moves, one visible system</p>
        <h2 id="process-title" className="display section-title">
          From a thought to a traceable run.
        </h2>
      </div>
      <div className="process-grid">
        <div className="process-steps">
          {steps.map((step, index) => (
            <article
              key={step.title}
              data-step={index}
              className={`process-step ${active === index ? "active" : ""}`}
            >
              <span className="process-number">0{index + 1}</span>
              <div>
                <p className="eyebrow">Step {index + 1}</p>
                <h3 className="display">{step.title}</h3>
                <p>{step.description}</p>
                <ul>
                  {step.points.map((point) => (
                    <li key={point}>
                      <Check size={15} />
                      {point}
                    </li>
                  ))}
                </ul>
                <div className="process-mobile-visual">
                  <StepIllustration step={index} />
                </div>
              </div>
            </article>
          ))}
        </div>
        <div className="process-sticky">
          <AnimatePresence mode="wait">
            <motion.div
              key={active}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <StepIllustration step={active} />
            </motion.div>
          </AnimatePresence>
          <div className="process-progress" aria-hidden="true">
            {steps.map((step, index) => (
              <span
                key={step.title}
                className={active === index ? "active" : active > index ? "complete" : ""}
              />
            ))}
          </div>
        </div>
      </div>
    </Section>
  );
}

function ArchitectureDiagram() {
  const boxes = [
    ["Visual Canvas", 20, 142],
    ["Workflow Graph", 180, 142],
    ["Validator", 340, 142],
    ["Execution Engine", 480, 142],
    ["Queue / Workers", 650, 142],
  ] as const;
  return (
    <div className="architecture-wrap">
      <span className="sample-label-light">System overview</span>
      <svg
        viewBox="0 0 960 390"
        role="img"
        aria-label="Architecture diagram showing the visual canvas flowing through a workflow graph, validator, execution engine, queue and workers, database, and monitoring dashboard. LLM orchestration feeds into the workflow graph."
      >
        <defs>
          <marker
            id="architecture-arrow"
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
          >
            <path d="M0 0L8 4L0 8Z" />
          </marker>
        </defs>
        <g className="architecture-lines">
          <path d="M150 180H180M310 180H340M450 180H480M620 180H650" />
          <path d="M245 98V142" />
          <path d="M710 218V248H474V275" />
          <path d="M750 218V248H810V275" />
          <path d="M598 315H690" />
        </g>
        {boxes.map(([label, x, y], index) => (
          <motion.g
            key={label}
            transform={`translate(${x} ${y})`}
            initial={{ opacity: 0, y: 6 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: index * 0.08 }}
          >
            <rect width={index === 2 ? 110 : index === 4 ? 140 : 130} height="76" rx="11" />
            <text x="14" y="31" className="architecture-kicker">
              LAYER 0{index + 1}
            </text>
            <text x="14" y="52" className="architecture-title">
              {label}
            </text>
          </motion.g>
        ))}
        <motion.g
          transform="translate(171 25)"
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
        >
          <rect width="148" height="73" rx="11" className="architecture-ai" />
          <Bot x="14" y="14" size="18" />
          <text x="40" y="27" className="architecture-title">
            LLM orchestration
          </text>
          <text x="14" y="52" className="architecture-phase">
            PHASE 3 · AI
          </text>
        </motion.g>
        <g transform="translate(350 275)">
          <rect width="248" height="80" rx="11" />
          <Database x="15" y="18" size="18" />
          <text x="43" y="31" className="architecture-title">
            Database
          </text>
          <text x="15" y="57" className="architecture-copy">
            WORKFLOWS · RUNS · STEP DETAILS
          </text>
        </g>
        <g transform="translate(690 275)">
          <rect width="240" height="80" rx="11" />
          <Activity x="15" y="18" size="18" />
          <text x="43" y="31" className="architecture-title">
            Monitoring Dashboard
          </text>
          <text x="15" y="57" className="architecture-copy">
            LIVE STATUS · HISTORY · ANALYTICS
          </text>
        </g>
      </svg>
    </div>
  );
}

const faqs = [
  [
    "Do I need to code?",
    "No. FlowForge is designed around a visual canvas for connecting triggers, conditions, and actions. Developers can still inspect run details and work with API connector nodes as those capabilities develop.",
  ],
  [
    "What happens when a step fails?",
    "The run records which step failed and keeps its available input, output, and error details together. Phase 2 adds configurable retry policies and the ability to retry recoverable work without hiding the original failure.",
  ],
  [
    "Can I schedule workflows?",
    "Scheduled runs are part of the Phase 2 resilience roadmap. The intended experience lets you choose a schedule on the canvas and then monitor every scheduled execution like any other run.",
  ],
  [
    "How do webhooks work?",
    "An inbound webhook provides a URL that another system can call. Its request becomes the trigger payload for a workflow, and the resulting steps remain visible in execution history.",
  ],
  [
    "What does the AI generate?",
    "The Phase 3 experience turns a plain-English request into a structured workflow graph made of supported nodes and connections. That graph is validated before it can run, and you remain able to review and edit it.",
  ],
  [
    "Is my data stored?",
    "The architecture is designed to store workflow definitions and execution details needed for history and debugging. Exact retention, access, and privacy controls are still being defined and will be documented before production use.",
  ],
] as const;

function FAQ() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <Section labelledby="faq-title">
      <div className="faq-layout">
        <div className="section-heading">
          <p className="eyebrow">Questions, answered plainly</p>
          <h2 id="faq-title" className="display section-title">
            Before you start.
          </h2>
          <p>What FlowForge does now, and what its roadmap is building toward.</p>
        </div>
        <div className="faq-list">
          {faqs.map(([question, answer], index) => {
            const expanded = open === index;
            return (
              <div className="faq-item" key={question}>
                <h3>
                  <button
                    aria-expanded={expanded}
                    aria-controls={`faq-answer-${index}`}
                    onClick={() => setOpen(expanded ? null : index)}
                  >
                    <span>{question}</span>
                    <ChevronDown className={expanded ? "open" : ""} />
                  </button>
                </h3>
                <AnimatePresence initial={false}>
                  {expanded && (
                    <motion.div
                      id={`faq-answer-${index}`}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="faq-answer"
                    >
                      <p>{answer}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </Section>
  );
}

export default function HowItWorksPage() {
  return (
    <>
      <PageHeader
        eyebrow="How it works"
        title="From idea to running automation in four moves"
        subtitle="Design the logic, validate the graph, run every step, then use clear history and live status to improve what happens next."
        breadcrumb="How it works"
      />
      <ProcessStepper />
      <Section className="architecture-section" labelledby="architecture-title">
        <div className="section-heading">
          <p className="eyebrow">A visible path through the system</p>
          <h2 id="architecture-title" className="display section-title">
            One graph, from canvas to execution.
          </h2>
          <p>
            Each layer has one clear job, so the workflow remains inspectable from design through
            monitoring.
          </p>
        </div>
        <ArchitectureDiagram />
      </Section>
      <Section className="delivery-section" labelledby="delivery-title">
        <div className="section-heading">
          <p className="eyebrow">Delivery timeline</p>
          <h2 id="delivery-title" className="display section-title">
            Built one stable layer at a time.
          </h2>
        </div>
        <div className="delivery-grid">
          <article>
            <span>01</span>
            <PhaseChip phase={1} />
            <h3 className="display">Make the core dependable.</h3>
            <p>
              Visual design, graph validation, execution, and run history form the prototype
              foundation.
            </p>
          </article>
          <article>
            <span>02</span>
            <PhaseChip phase={2} />
            <h3 className="display">Add events and resilience.</h3>
            <p>
              Schedules, webhooks, connectors, monitoring, retries, and templates extend the system.
            </p>
          </article>
          <article>
            <span>03</span>
            <PhaseChip phase={3} />
            <h3 className="display">Grow toward agents.</h3>
            <p>
              Validated generation, tool-using agents, delegation, and analytics shape the advanced
              future.
            </p>
          </article>
        </div>
      </Section>
      <FAQ />
      <CTABand />
    </>
  );
}
