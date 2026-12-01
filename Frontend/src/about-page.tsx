import { Bot, Code2, Eye, GitBranch, Globe2, RefreshCw, ShieldCheck } from "lucide-react";
import { CTABand, PageHeader, PhaseChip, Section } from "./shared";

const principles = [
  {
    icon: Eye,
    title: "See every step",
    text: "A workflow should not become a black box after you press run. Inputs, outputs, routes, and timing should stay connected to the step that produced them.",
  },
  {
    icon: ShieldCheck,
    title: "Fail gracefully",
    text: "Failures are part of real automation. Record what happened, retry only when it makes sense, and preserve enough detail to recover with confidence.",
  },
  {
    icon: Bot,
    title: "Grow from rules to agents",
    text: "Begin with understandable conditions and actions. Add event-driven resilience next, then introduce agents without losing the visible graph underneath.",
  },
];

const team = [
  {
    initials: "AC",
    name: "Alabhya Choubey",
    role: "Team Leader",
    course: "Electronics and Communication Engineering",
    year: "2nd Year",
  },
  {
    initials: "PP",
    name: "Pawni Prajapati",
    role: "Team Member",
    course: "Electronics and Communication Engineering",
    year: "2nd Year",
  },
  {
    initials: "AV",
    name: "Aditya Vyas",
    role: "Team Member",
    course: "Computer Science and Engineering",
    year: "2nd Year",
  },
  {
    initials: "JV",
    name: "Jayesh Valecha",
    role: "Team Member",
    course: "Computer Science and Engineering",
    year: "2nd Year",
  },
];

export default function AboutPage() {
  return (
    <>
      <PageHeader
        eyebrow="About"
        title="Built by students who got tired of glue code"
        subtitle="Our mission is to make multi-step automation visual, reliable, and approachable—without hiding what happens when the workflow runs."
        breadcrumb="About"
      />
      <Section className="about-story" labelledby="story-title">
        <div className="about-story-heading">
          <p className="eyebrow">Our story</p>
          <h2 id="story-title" className="display section-title">
            Automation should make work clearer.
          </h2>
        </div>
        <div className="story-grid">
          <article>
            <span>01</span>
            <div>
              <p className="eyebrow">The problem</p>
              <h3 className="display">One broken step can stop everything.</h3>
              <p>
                Real work is dependent: one task produces the input for the next. When a service
                fails or data arrives in the wrong shape, the entire chain can break with little
                context.
              </p>
              <p>
                Connecting those tasks often means writing and maintaining custom glue code. That
                puts useful automation out of reach for many students and small teams.
              </p>
            </div>
          </article>
          <article>
            <span>02</span>
            <div>
              <p className="eyebrow">Our approach</p>
              <h3 className="display">Build visibility first.</h3>
              <p>
                FlowForge begins with a visual graph where triggers, conditions, and actions are
                easy to follow. Execution history keeps the result of every step attached to the
                workflow.
              </p>
              <p>
                From there, we add events, retries, and monitoring. AI comes after that foundation,
                helping generate and coordinate workflows without removing human review.
              </p>
            </div>
          </article>
        </div>
      </Section>
      <Section className="principles-section" labelledby="principles-title">
        <div className="section-heading">
          <p className="eyebrow">Principles</p>
          <h2 id="principles-title" className="display section-title">
            What guides the build.
          </h2>
          <p>Three ideas we return to when the product gets more capable.</p>
        </div>
        <div className="principles-grid">
          {principles.map(({ icon: Icon, title, text }, index) => (
            <article key={title}>
              <span>0{index + 1}</span>
              <Icon size={21} />
              <h3 className="display">{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </Section>
      <Section className="team-section" labelledby="team-title">
        <div className="team-heading">
          <div>
            <p className="eyebrow">sudo MakeUsWin</p>
            <h2 id="team-title" className="display section-title">
              The team behind FlowForge.
            </h2>
          </div>
          <p>
            Four second-year engineering students building a hackathon prototype one stable layer at
            a time.
          </p>
        </div>
        <div className="team-grid">
          {team.map((member, index) => (
            <article key={member.name} className="team-card">
              <div className={`team-monogram tone-${index + 1}`} aria-hidden="true">
                {member.initials}
              </div>
              <div className="team-card-number">0{index + 1}</div>
              <h3 className="display">{member.name}</h3>
              <span className="team-role">{member.role}</span>
              <p>{member.course}</p>
              <small>{member.year}</small>
              <div
                className="team-socials"
                aria-label={`Social links for ${member.name} coming soon`}
              >
                <button
                  disabled
                  aria-label={`${member.name} GitHub link coming soon`}
                  title="Social link coming soon"
                >
                  <Code2 size={14} />
                </button>
                <button
                  disabled
                  aria-label={`${member.name} LinkedIn link coming soon`}
                  title="Social link coming soon"
                >
                  <Globe2 size={14} />
                </button>
              </div>
            </article>
          ))}
        </div>
        <p className="social-note">
          Profile links will be added when the team is ready to share them.
        </p>
      </Section>
      <Section className="about-roadmap" labelledby="about-roadmap-title">
        <div className="about-roadmap-head">
          <div>
            <p className="eyebrow">How we’re building</p>
            <h2 id="about-roadmap-title" className="display section-title">
              Foundation before autonomy.
            </h2>
          </div>
          <GitBranch size={30} />
        </div>
        <div className="about-roadmap-grid">
          <article>
            <PhaseChip phase={1} />
            <RefreshCw size={18} />
            <h3 className="display">Prototype foundation</h3>
            <p>Canvas, graph validation, execution, and history.</p>
            <span>In active development</span>
          </article>
          <article>
            <PhaseChip phase={2} />
            <ShieldCheck size={18} />
            <h3 className="display">Advanced extension</h3>
            <p>Events, connectors, monitoring, retries, and templates.</p>
            <span>Roadmap</span>
          </article>
          <article>
            <PhaseChip phase={3} />
            <Bot size={18} />
            <h3 className="display">Advanced demo / future</h3>
            <p>Generated graphs, agents, delegation, and analytics.</p>
            <span>Future direction</span>
          </article>
        </div>
      </Section>
      <CTABand />
    </>
  );
}
