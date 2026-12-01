import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Minus } from "lucide-react";
import { Button, CTABand, PageHeader, PhaseChip, Section } from "./shared";

const plans = [
  {
    name: "Starter",
    description: "For learning the canvas and building dependable first workflows.",
    monthly: 0,
    yearly: 0,
    cta: "Start free",
    to: "/signup",
    features: [
      "Visual workflow builder",
      "Basic triggers, actions, and conditions",
      "Execution history",
      "Limited runs per month",
    ],
  },
  {
    name: "Pro",
    description: "For people who need event-driven work and stronger recovery.",
    monthly: 19,
    yearly: 16,
    yearlyTotal: 190,
    cta: "Choose Pro",
    to: "/signup",
    popular: true,
    features: [
      "Everything in Starter",
      "API connector nodes",
      "Schedules and inbound webhooks",
      "Live execution monitoring",
      "Retry policies",
      "Reusable templates",
    ],
  },
  {
    name: "Team",
    description: "For shared workflows, AI-assisted building, and deeper insight.",
    monthly: 49,
    yearly: 41,
    yearlyTotal: 490,
    cta: "Talk to us",
    to: "/signup",
    features: [
      "Everything in Pro",
      "Shared workspaces",
      "AI workflow generation",
      "Tool-using AI agents",
      "Workflow analytics",
    ],
    aiStart: 2,
  },
] as const;

const comparisonGroups = [
  {
    name: "Builder",
    rows: [
      ["Visual workflow canvas", true, true, true],
      ["Conditions and branching", true, true, true],
      ["Execution history", true, true, true],
    ],
  },
  {
    name: "Automation",
    rows: [
      ["Basic triggers and actions", true, true, true],
      ["API connectors", false, true, true],
      ["Schedules and webhooks", false, true, true],
      ["Reusable templates", false, true, true],
    ],
  },
  {
    name: "Reliability",
    rows: [
      ["Step-level run details", true, true, true],
      ["Live monitoring", false, true, true],
      ["Configurable retry policies", false, true, true],
    ],
  },
  {
    name: "AI",
    rows: [
      ["Plain-English workflow generation", false, false, true],
      ["Tool-using agents", false, false, true],
      ["Analytics and suggestions", false, false, true],
    ],
  },
  {
    name: "Support",
    rows: [
      ["Documentation", true, true, true],
      ["Shared workspace", false, false, true],
      ["Team onboarding", false, false, true],
    ],
  },
] as const;

const faqs = [
  [
    "When would billing begin?",
    "These prices are illustrative for the hackathon prototype, so no billing is active. Real launch timing, billing periods, taxes, and payment terms would be published before anyone is charged.",
  ],
  [
    "What do the run limits mean?",
    "A run is one execution of a workflow from its trigger through its final recorded step. Exact monthly allowances have not been set and the limited-runs language is a planning placeholder.",
  ],
  [
    "Can I cancel a paid plan?",
    "There are no active paid plans today. If subscriptions launch, the intended approach is to let account owners cancel future renewals without hiding their existing workflow history.",
  ],
  [
    "Will there be student discounts?",
    "Students are part of the intended audience, but no discount program has been finalized. Any education pricing or eligibility rules will be documented clearly before launch.",
  ],
  [
    "Can I self-host FlowForge?",
    "A self-hosted edition is not committed in the current three-phase roadmap. The team is focused first on making the visual builder, execution model, and recovery experience dependable.",
  ],
  [
    "What happens to my workflow data?",
    "The product architecture is designed to store workflow definitions and execution details needed for history and debugging. Retention, export, deletion, and privacy controls are still being defined and will be documented before production use.",
  ],
] as const;

function PlanCard({ plan, yearly }: { plan: (typeof plans)[number]; yearly: boolean }) {
  const price = yearly ? plan.yearly : plan.monthly;
  return (
    <article
      className={`pricing-card ${"popular" in plan && plan.popular ? "pricing-popular" : ""}`}
    >
      {"popular" in plan && plan.popular && <span className="popular-chip">Most popular</span>}
      <div className="pricing-card-head">
        <h2 className="display">{plan.name}</h2>
        <p>{plan.description}</p>
      </div>
      <div className="plan-price">
        <span>$</span>
        <motion.strong key={price} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }}>
          {price}
        </motion.strong>
        <span>/ month</span>
      </div>
      <p className="billing-note">
        {yearly && "yearlyTotal" in plan
          ? `$${plan.yearlyTotal} billed yearly · 2 months free`
          : yearly && price === 0
            ? "Free on either billing cycle"
            : "Illustrative monthly billing"}
      </p>
      <Button to={plan.to} variant={"popular" in plan && plan.popular ? "primary" : "ghost"}>
        {plan.cta}
      </Button>
      <ul>
        {plan.features.map((feature, index) => {
          const isAI = "aiStart" in plan && index >= plan.aiStart;
          return (
            <li key={feature}>
              <Check size={15} />
              <span>{feature}</span>
              {isAI && <PhaseChip phase={3} />}
            </li>
          );
        })}
      </ul>
    </article>
  );
}

function PricingFAQ() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <Section labelledby="pricing-faq-title">
      <div className="faq-layout">
        <div className="section-heading">
          <p className="eyebrow">Pricing questions</p>
          <h2 id="pricing-faq-title" className="display section-title">
            Clear before commitment.
          </h2>
          <p>Honest answers for an early prototype with illustrative plans.</p>
        </div>
        <div className="faq-list">
          {faqs.map(([question, answer], index) => {
            const expanded = open === index;
            return (
              <div className="faq-item" key={question}>
                <h3>
                  <button
                    aria-expanded={expanded}
                    aria-controls={`pricing-answer-${index}`}
                    onClick={() => setOpen(expanded ? null : index)}
                  >
                    <span>{question}</span>
                    <ChevronDown className={expanded ? "open" : ""} />
                  </button>
                </h3>
                <AnimatePresence initial={false}>
                  {expanded && (
                    <motion.div
                      id={`pricing-answer-${index}`}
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

export default function PricingPage() {
  const [yearly, setYearly] = useState(false);
  return (
    <>
      <PageHeader
        eyebrow="Pricing"
        title="Simple plans that grow with your workflows"
        subtitle="Start with the visual foundation, then add resilient events, shared work, and AI capabilities as your automation needs develop."
        breadcrumb="Pricing"
      />
      <div className="container-shell pricing-disclaimer" role="note">
        <span className="bolt" aria-hidden="true">
          ϟ
        </span>
        <strong>Illustrative pricing for this hackathon prototype.</strong>
        <span>No plans are currently sold and no billing is active.</span>
      </div>
      <Section className="plans-section" labelledby="plans-title">
        <div className="pricing-controls">
          <div>
            <p className="eyebrow">Choose a starting point</p>
            <h2 id="plans-title" className="display section-title">
              Plans for each layer.
            </h2>
          </div>
          <div className="billing-toggle" role="group" aria-label="Billing period">
            <button
              className={!yearly ? "active" : ""}
              aria-pressed={!yearly}
              onClick={() => setYearly(false)}
            >
              Monthly
            </button>
            <button
              className={yearly ? "active" : ""}
              aria-pressed={yearly}
              onClick={() => setYearly(true)}
            >
              Yearly <span>2 months free</span>
            </button>
          </div>
        </div>
        <div className="pricing-grid">
          {plans.map((plan) => (
            <PlanCard key={plan.name} plan={plan} yearly={yearly} />
          ))}
        </div>
      </Section>
      <Section className="pricing-comparison-section" labelledby="pricing-comparison-title">
        <div className="section-heading">
          <p className="eyebrow">Compare plans</p>
          <h2 id="pricing-comparison-title" className="display section-title">
            What each plan is built to include.
          </h2>
          <p>Illustrative capabilities mapped to the current product roadmap.</p>
        </div>
        <div className="pricing-table-scroll">
          <table className="pricing-table">
            <thead>
              <tr>
                <th>Capability</th>
                <th>
                  Starter<small>$0 / month</small>
                </th>
                <th>
                  Pro<small>From $19 / month</small>
                </th>
                <th>
                  Team<small>From $49 / month</small>
                </th>
              </tr>
            </thead>
            <tbody>
              {comparisonGroups.map((group) => (
                <FragmentGroup key={group.name} name={group.name} rows={group.rows} />
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <PricingFAQ />
      <CTABand />
    </>
  );
}

function FragmentGroup({
  name,
  rows,
}: {
  name: string;
  rows: readonly (readonly [string, boolean, boolean, boolean])[];
}) {
  return (
    <>
      <tr className="pricing-group-row">
        <th colSpan={4}>
          {name}
          {name === "AI" && <PhaseChip phase={3} />}
        </th>
      </tr>
      {rows.map(([label, starter, pro, team]) => (
        <tr key={label}>
          <th>{label}</th>
          {[starter, pro, team].map((included, index) => (
            <td key={index}>
              {included ? <Check aria-label="Included" /> : <Minus aria-label="Not included" />}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
