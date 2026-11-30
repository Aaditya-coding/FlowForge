import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Check, X } from "lucide-react";
import { Button, CTABand, PageHeader, PhaseChip, Section, WorkflowMiniDiagram } from "./shared";

type Category = "Students" | "Small teams" | "Support" | "Developers" | "Operations";
type Workflow = {
  title: string;
  scenario: string;
  categories: Category[];
  tags: string[];
  phase: 1 | 2 | 3;
  nodes: string[];
  steps: string[];
};

const workflows: Workflow[] = [
  {
    title: "Form submission to Slack alert",
    scenario: "Turn a new form response into a clear message for the right channel.",
    categories: ["Small teams", "Operations"],
    tags: ["Forms", "Slack", "Notification"],
    phase: 2,
    nodes: ["New form", "Validate", "Format", "Slack alert"],
    steps: [
      "Receive a new form submission.",
      "Check that required fields are present.",
      "Format a short channel update.",
      "Post the alert to the selected Slack channel.",
    ],
  },
  {
    title: "Weekly report emailed every Monday",
    scenario: "Collect the previous week’s updates and deliver one scheduled digest.",
    categories: ["Small teams", "Operations"],
    tags: ["Schedule", "Report", "Email"],
    phase: 2,
    nodes: ["Monday 9AM", "Collect", "Build report", "Send email"],
    steps: [
      "Start every Monday at the configured time.",
      "Collect the previous week’s source records.",
      "Build a readable report.",
      "Email the digest to the team list.",
    ],
  },
  {
    title: "Support ticket urgency triage with AI",
    scenario: "Classify incoming support requests and route urgent work first.",
    categories: ["Support"],
    tags: ["AI agent", "Support", "Routing"],
    phase: 3,
    nodes: ["New ticket", "AI classify", "Urgent?", "Route", "Confirm"],
    steps: [
      "Receive the support request.",
      "Ask an AI agent to classify urgency.",
      "Validate and branch on the result.",
      "Alert the priority channel or queue routine work.",
      "Confirm receipt with the sender.",
    ],
  },
  {
    title: "New-member onboarding checklist",
    scenario: "Give every new club member the same clear welcome and next steps.",
    categories: ["Students"],
    tags: ["Club", "Onboarding", "Checklist"],
    phase: 1,
    nodes: ["New member", "Create list", "Assign steps", "Welcome"],
    steps: [
      "Add a new member to the workflow.",
      "Create their onboarding checklist.",
      "Assign the expected next steps.",
      "Send the prepared welcome message.",
    ],
  },
  {
    title: "Failed-payment webhook with retry",
    scenario: "Record a failed payment event and retry the recoverable follow-up.",
    categories: ["Developers", "Operations"],
    tags: ["Webhook", "Retry", "Payments"],
    phase: 2,
    nodes: ["Payment event", "Verify", "Update record", "Retry", "Notify"],
    steps: [
      "Receive the failed-payment webhook.",
      "Verify and parse the event.",
      "Update the internal payment record.",
      "Retry the configured follow-up when appropriate.",
      "Notify the operations owner with the final result.",
    ],
  },
  {
    title: "Daily API data pull into a sheet",
    scenario: "Fetch fresh records each morning and append them to a working sheet.",
    categories: ["Developers", "Operations"],
    tags: ["HTTP API", "Schedule", "Sheets"],
    phase: 2,
    nodes: ["Daily run", "Call API", "Transform", "Add rows"],
    steps: [
      "Run on the daily schedule.",
      "Request the latest records from an external API.",
      "Transform fields into the expected columns.",
      "Append the resulting rows to the sheet.",
    ],
  },
  {
    title: "Meeting notes to tasks",
    scenario: "Summarise meeting notes and turn clear action items into assigned tasks.",
    categories: ["Small teams"],
    tags: ["AI agent", "Notes", "Tasks"],
    phase: 3,
    nodes: ["Notes added", "Summarise", "Find actions", "Create tasks"],
    steps: [
      "Receive the meeting notes.",
      "Generate a concise summary.",
      "Identify explicit action items and owners.",
      "Create a task for each validated action.",
    ],
  },
  {
    title: "Incident alerts routed by severity",
    scenario: "Send each incident to the right response path without losing its history.",
    categories: ["Support", "Developers", "Operations"],
    tags: ["Incident", "Conditions", "Alerts"],
    phase: 2,
    nodes: ["Incident", "Severity?", "Page team", "Log event"],
    steps: [
      "Receive the incident event.",
      "Read and validate its severity.",
      "Page the response team for critical incidents.",
      "Record the route and result in execution history.",
    ],
  },
];

const filters = ["All", "Students", "Small teams", "Support", "Developers", "Operations"] as const;

function WorkflowCard({ workflow, onOpen }: { workflow: Workflow; onOpen: () => void }) {
  return (
    <article className="use-case-card">
      <button
        onClick={onOpen}
        aria-haspopup="dialog"
        aria-label={`Open example workflow: ${workflow.title}`}
      >
        <div className="use-case-card-top">
          <PhaseChip phase={workflow.phase} />
          <ArrowRight size={17} />
        </div>
        <h2 className="display">{workflow.title}</h2>
        <p>{workflow.scenario}</p>
        <div className="use-case-diagram">
          <span className="sample-label-light">Example</span>
          <WorkflowMiniDiagram
            nodes={workflow.nodes}
            label={`Example diagram for ${workflow.title}`}
          />
        </div>
        <div className="use-case-tags">
          {workflow.tags.map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
      </button>
    </article>
  );
}

function WorkflowDrawer({ workflow, onClose }: { workflow: Workflow; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab" && drawerRef.current) {
        const focusable = Array.from(
          drawerRef.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"),
        );
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  return (
    <motion.div
      className="drawer-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <motion.aside
        ref={drawerRef}
        className="workflow-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ duration: 0.28, ease: "easeOut" }}
      >
        <header>
          <div>
            <span className="eyebrow">Example workflow</span>
            <PhaseChip phase={workflow.phase} />
          </div>
          <button
            ref={closeRef}
            className="drawer-close"
            onClick={onClose}
            aria-label="Close workflow details"
          >
            <X size={19} />
          </button>
        </header>
        <div className="drawer-content">
          <h2 id="drawer-title" className="display">
            {workflow.title}
          </h2>
          <p className="drawer-intro">{workflow.scenario}</p>
          <div className="drawer-diagram">
            <span className="sample-label-light">Example</span>
            <WorkflowMiniDiagram
              nodes={workflow.nodes}
              label={`Expanded example diagram for ${workflow.title}`}
            />
          </div>
          <section aria-labelledby="drawer-steps">
            <p className="eyebrow">Step by step</p>
            <h3 id="drawer-steps" className="display">
              How the flow moves
            </h3>
            <ol>
              {workflow.steps.map((step, index) => (
                <li key={step}>
                  <span>0{index + 1}</span>
                  <p>{step}</p>
                </li>
              ))}
            </ol>
          </section>
          <div className="use-case-tags">
            {workflow.tags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        </div>
        <div className="drawer-actions">
          <Button to="/signup">
            Use this template <ArrowRight size={15} />
          </Button>
          <Button to="/docs/tutorials" variant="ghost">
            See it in the docs
          </Button>
        </div>
      </motion.aside>
    </motion.div>
  );
}

export default function UseCasesPage() {
  const [filter, setFilter] = useState<(typeof filters)[number]>("All");
  const [selected, setSelected] = useState<Workflow | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const visible =
    filter === "All"
      ? workflows
      : workflows.filter((workflow) => workflow.categories.includes(filter));
  const open = (workflow: Workflow) => {
    triggerRef.current = document.activeElement as HTMLElement;
    setSelected(workflow);
  };
  const close = () => {
    setSelected(null);
    window.setTimeout(() => triggerRef.current?.focus(), 0);
  };
  return (
    <>
      <PageHeader
        eyebrow="Use cases"
        title="Automations for the work you actually do"
        subtitle="Start with a practical workflow pattern, then adapt every trigger, condition, and action to fit your work."
        breadcrumb="Use cases"
      />
      <Section className="use-cases-library" labelledby="examples-title">
        <div className="use-case-heading">
          <div>
            <p className="eyebrow">Example workflows, not customer stories</p>
            <h2 id="examples-title" className="display section-title">
              Find a useful starting point.
            </h2>
          </div>
          <p>
            These examples illustrate the patterns FlowForge is being built to support. They are not
            claims about current customers or production usage.
          </p>
        </div>
        <div className="filter-chips" role="group" aria-label="Filter example workflows">
          {filters.map((item) => (
            <button
              key={item}
              className={filter === item ? "active" : ""}
              aria-pressed={filter === item}
              onClick={() => setFilter(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <motion.div layout className="use-case-grid">
          <AnimatePresence mode="popLayout">
            {visible.map((workflow) => (
              <motion.div
                layout
                key={workflow.title}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.98 }}
              >
                <WorkflowCard workflow={workflow} onOpen={() => open(workflow)} />
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
      </Section>
      <CTABand />
      <AnimatePresence>
        {selected && <WorkflowDrawer workflow={selected} onClose={close} />}
      </AnimatePresence>
    </>
  );
}
