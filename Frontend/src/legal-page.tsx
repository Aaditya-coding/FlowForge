import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, FileText, Printer, ShieldCheck } from "lucide-react";
import { Link } from "react-router";
import { PageHeader, Section } from "./shared";

const LAST_UPDATED = "November 29, 2026";

type LegalSection = {
  title: string;
  content: ReactNode;
};

const privacySections: LegalSection[] = [
  {
    title: "Introduction",
    content: (
      <>
        <p>
          This placeholder Privacy Policy explains how FlowForge intends to approach personal
          information if the prototype becomes a production service.
        </p>
        <p>
          FlowForge is a workflow automation project by team sudo MakeUsWin. Accounts, workflow
          definitions, and execution runs are persisted to the configured backend database.
        </p>
      </>
    ),
  },
  {
    title: "Information we collect",
    content: (
      <>
        <p>
          A future service may collect account details such as your name and email, workflow
          definitions you create, and execution information needed to show run history.
        </p>
        <p>
          We may also need basic technical information such as browser type, device information,
          error logs, and service usage. The exact fields will be documented before production
          collection begins.
        </p>
      </>
    ),
  },
  {
    title: "How we use information",
    content: (
      <p>
        Information would be used to provide the service, run and debug workflows, secure accounts,
        respond to questions, improve reliability, and communicate important product or policy
        changes. We would not use workflow content for unrelated purposes without explaining that
        use first.
      </p>
    ),
  },
  {
    title: "Cookies",
    content: (
      <p>
        The current prototype does not intentionally set non-essential tracking cookies. A
        production service may use necessary cookies for sign-in, security, and preferences. Any
        analytics or optional cookies would be described with appropriate controls.
      </p>
    ),
  },
  {
    title: "Data storage and retention",
    content: (
      <p>
        Workflow graphs and execution details may need to be stored so users can inspect history and
        recover failures. Storage locations, retention periods, export tools, and deletion controls
        have not been finalized and will be published before production use.
      </p>
    ),
  },
  {
    title: "Third-party services",
    content: (
      <p>
        FlowForge may eventually depend on infrastructure, authentication, email, analytics, or AI
        providers. No final provider list has been selected. A production policy would identify
        material service providers and explain what information they process.
      </p>
    ),
  },
  {
    title: "Your rights",
    content: (
      <p>
        Depending on where you live, you may have rights to access, correct, export, restrict, or
        delete personal information. The production service would provide a clear request process
        and explain any legal limits that apply.
      </p>
    ),
  },
  {
    title: "Security",
    content: (
      <p>
        We intend to use reasonable technical and organizational safeguards, including access
        controls and secure transport. No system can promise absolute security, and the current
        hackathon prototype should not be used for sensitive or production data.
      </p>
    ),
  },
  {
    title: "Changes",
    content: (
      <p>
        This draft will change as FlowForge’s backend, integrations, and data practices become
        concrete. Material changes would be dated and presented clearly before they apply to
        production users.
      </p>
    ),
  },
  {
    title: "Contact",
    content: (
      <p>
        Questions about this placeholder policy can be shared through the{" "}
        <Link to="/contact">contact page</Link>. The current contact form is also a front-end
        demonstration and does not yet deliver messages.
      </p>
    ),
  },
];

const termsSections: LegalSection[] = [
  {
    title: "Acceptance",
    content: (
      <p>
        These placeholder Terms describe the intended rules for a future FlowForge service. The
        current project is a hackathon prototype and does not create a paid service agreement or
        working account relationship.
      </p>
    ),
  },
  {
    title: "The service",
    content: (
      <p>
        FlowForge is intended to provide a visual workflow builder, execution history, event-driven
        automation, recovery controls, and later AI-assisted capabilities. Roadmap features may be
        incomplete, demonstrated with sample data, or unavailable.
      </p>
    ),
  },
  {
    title: "Accounts",
    content: (
      <p>
        Using the workspace requires accurate account information and reasonable care of your
        credentials. Account sign-in and registration are authenticated against FlowForge’s
        backend database using hashed passwords and signed JWT sessions.
      </p>
    ),
  },
  {
    title: "Acceptable use",
    content: (
      <p>
        Users must not use the service to break laws, harm others, bypass security, send abusive or
        deceptive content, overload systems, or access data without permission. Workflows should
        call only services and data the user is authorized to use.
      </p>
    ),
  },
  {
    title: "Workflows and your content",
    content: (
      <p>
        You would retain responsibility for workflow definitions, prompts, payloads, and other
        content you provide. FlowForge would need permission to process that content only as
        required to provide, secure, and support the service.
      </p>
    ),
  },
  {
    title: "Availability and changes",
    content: (
      <p>
        The prototype may change, stop, or lose demonstration data without notice. A production
        service would describe maintenance, material feature changes, and any plan-specific limits
        more clearly.
      </p>
    ),
  },
  {
    title: "Disclaimers",
    content: (
      <p>
        The hackathon prototype is provided for demonstration and evaluation. It should not be
        relied on for production, safety-critical, financial, medical, legal, or other sensitive
        workflows. Sample outputs may be incomplete or incorrect.
      </p>
    ),
  },
  {
    title: "Limitation of liability",
    content: (
      <p>
        No final liability terms have been established. Any production limitation would need to be
        lawful, proportionate, and stated clearly. For now, users should understand that this
        prototype offers no guarantee of uptime, data preservation, or workflow results.
      </p>
    ),
  },
  {
    title: "Termination",
    content: (
      <p>
        A future service may allow users to close accounts and may suspend access for serious misuse
        or security risk. The production terms would explain notice, data export, deletion timing,
        and any exceptions.
      </p>
    ),
  },
  {
    title: "Governing terms",
    content: (
      <p>
        No governing law, jurisdiction, dispute process, or commercial entity has been selected for
        this hackathon prototype. Those details require proper legal review before any production
        terms can take effect.
      </p>
    ),
  },
  {
    title: "Contact",
    content: (
      <p>
        Questions about this placeholder document can be shared through the{" "}
        <Link to="/contact">contact page</Link>. No legal-notice delivery process has been
        established.
      </p>
    ),
  },
];

export function LegalHubPage() {
  return (
    <>
      <PageHeader
        eyebrow="FlowForge"
        title="Legal"
        subtitle="Plain-English placeholder documents for the FlowForge hackathon prototype."
        breadcrumb="Legal"
      />
      <Section className="legal-hub" labelledby="legal-documents-title">
        <div className="legal-prototype-note" role="note">
          <span className="bolt" aria-hidden="true">
            ϟ
          </span>
          <strong>Placeholder text for a hackathon prototype. Not legal advice.</strong>
        </div>
        <div className="legal-hub-heading">
          <div>
            <p className="eyebrow">Project documents</p>
            <h2 id="legal-documents-title" className="display section-title">
              Choose a document.
            </h2>
          </div>
          <p>These drafts describe intended practices, not finalized production commitments.</p>
        </div>
        <div className="legal-card-grid">
          <LegalCard
            to="/legal/privacy"
            icon={<ShieldCheck />}
            title="Privacy Policy"
            text="How FlowForge intends to collect, use, store, and protect information."
          />
          <LegalCard
            to="/legal/terms"
            icon={<FileText />}
            title="Terms of Service"
            text="The intended ground rules for accounts, workflows, acceptable use, and availability."
          />
        </div>
        <div className="legal-contact-box">
          <div>
            <p className="eyebrow">Questions</p>
            <h3 className="display">Something unclear?</h3>
            <p>Tell the team which part needs a plainer explanation.</p>
          </div>
          <Link to="/contact">
            Contact us <ArrowRight size={15} />
          </Link>
        </div>
      </Section>
    </>
  );
}

function LegalCard({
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
    <Link className="legal-card" to={to}>
      <span>{icon}</span>
      <small>Last updated {LAST_UPDATED}</small>
      <h3 className="display">{title}</h3>
      <p>{text}</p>
      <b>
        Read document <ArrowRight size={15} />
      </b>
    </Link>
  );
}

function LegalLayout({
  type,
  title,
  intro,
  sections,
}: {
  type: "privacy" | "terms";
  title: string;
  intro: string;
  sections: LegalSection[];
}) {
  const [active, setActive] = useState("section-1");
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => entry.isIntersecting && setActive(entry.target.id)),
      { rootMargin: "-24% 0px -65%" },
    );
    sections.forEach((_, index) => {
      const element = document.getElementById(`section-${index + 1}`);
      if (element) observer.observe(element);
    });
    return () => observer.disconnect();
  }, [sections]);
  const sibling =
    type === "privacy"
      ? { to: "/legal/terms", label: "Terms of Service" }
      : { to: "/legal/privacy", label: "Privacy Policy" };

  return (
    <div className="legal-document-page">
      <header className="legal-document-header">
        <div className="container-shell">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span>/</span>
            <Link to="/legal">Legal</Link>
            <span>/</span>
            <span>{title}</span>
          </nav>
          <span className="hero-chip">
            <span className="bolt" aria-hidden="true">
              ϟ
            </span>
            Prototype legal draft
          </span>
          <h1 className="display">{title}</h1>
          <p>{intro}</p>
          <div className="legal-header-meta">
            <span>Last updated {LAST_UPDATED}</span>
            <button onClick={() => window.print()}>
              <Printer size={15} />
              Print / Download
            </button>
          </div>
        </div>
      </header>
      <div className="legal-document-shell container-shell">
        <aside className="legal-toc">
          <p>In this document</p>
          <nav aria-label={`${title} sections`}>
            {sections.map((section, index) => (
              <a
                key={section.title}
                href={`#section-${index + 1}`}
                className={active === `section-${index + 1}` ? "active" : ""}
              >
                <span>{String(index + 1).padStart(2, "0")}</span>
                {section.title}
              </a>
            ))}
          </nav>
        </aside>
        <article className="legal-document">
          <div className="legal-prototype-note" role="note">
            <span className="bolt" aria-hidden="true">
              ϟ
            </span>
            <strong>Placeholder text for a hackathon prototype. Not legal advice.</strong>
          </div>
          {sections.map((section, index) => (
            <section id={`section-${index + 1}`} key={section.title}>
              <span>{String(index + 1).padStart(2, "0")}</span>
              <h2 className="display">{section.title}</h2>
              <div>{section.content}</div>
            </section>
          ))}
          <div className="legal-switch">
            <span>Also read</span>
            <Link to={sibling.to}>
              {sibling.label}
              <ArrowRight size={15} />
            </Link>
          </div>
        </article>
      </div>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout
      type="privacy"
      title="Privacy Policy"
      intro="How FlowForge intends to handle information with care, clarity, and appropriate user control."
      sections={privacySections}
    />
  );
}

export function TermsPage() {
  return (
    <LegalLayout
      type="terms"
      title="Terms of Service"
      intro="Plain-English ground rules proposed for a future FlowForge service."
      sections={termsSections}
    />
  );
}
