import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, BookOpen, Check, ChevronDown, LoaderCircle, Mail, Users } from "lucide-react";
import { Link } from "react-router";
import { CTABand, PageHeader, Section } from "./shared";

type FormValues = {
  name: string;
  email: string;
  topic: string;
  message: string;
  consent: boolean;
};

const initialValues: FormValues = {
  name: "",
  email: "",
  topic: "",
  message: "",
  consent: false,
};

function validate(values: FormValues) {
  const errors: Partial<Record<keyof FormValues, string>> = {};
  if (values.name.trim().length < 2) errors.name = "Enter your name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email))
    errors.email = "Enter a valid email address.";
  if (!values.topic) errors.topic = "Choose a topic.";
  if (values.message.trim().length < 20)
    errors.message = "Add at least 20 characters so we have enough context.";
  if (!values.consent) errors.consent = "Please confirm that we may use these details to reply.";
  return errors;
}

export default function ContactPage() {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<Partial<Record<keyof FormValues, string>>>({});
  const [touched, setTouched] = useState<Partial<Record<keyof FormValues, boolean>>>({});
  const [status, setStatus] = useState<"idle" | "loading" | "success">("idle");
  const [openQuestion, setOpenQuestion] = useState<number | null>(0);
  const timerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const update = <K extends keyof FormValues>(field: K, value: FormValues[K]) => {
    const next = { ...values, [field]: value };
    setValues(next);
    if (touched[field]) setErrors(validate(next));
  };
  const blur = (field: keyof FormValues) => {
    setTouched((current) => ({ ...current, [field]: true }));
    setErrors(validate(values));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const nextErrors = validate(values);
    setErrors(nextErrors);
    setTouched({ name: true, email: true, topic: true, message: true, consent: true });
    if (Object.keys(nextErrors).length) return;
    setStatus("loading");
    timerRef.current = window.setTimeout(() => setStatus("success"), 900);
  };

  const questions = [
    {
      title: "Is the pricing live?",
      answer: (
        <p>
          No. The plans are illustrative for the prototype.{" "}
          <Link to="/pricing">See the pricing notes</Link>.
        </p>
      ),
    },
    {
      title: "Where can I learn how it works?",
      answer: (
        <p>
          The documentation covers the visual graph, example runs, tutorials, and an illustrative
          API. <Link to="/docs">Browse the docs</Link>.
        </p>
      ),
    },
    {
      title: "Can I request a demo?",
      answer: (
        <p>
          Choose “Demo request” in the form. The form is a front-end demo today, so no message is
          actually delivered.
        </p>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Contact"
        title="Talk to the team"
        subtitle="Share a question, product idea, or piece of feedback with sudo MakeUsWin. This prototype form demonstrates the intended contact experience."
        breadcrumb="Contact"
      />
      <Section className="contact-section" labelledby="contact-form-title">
        <div className="contact-grid">
          <div className="contact-form-card">
            {status === "success" ? (
              <div className="contact-success" role="status">
                <span>
                  <Check size={23} />
                </span>
                <p className="eyebrow">Front-end demo complete</p>
                <h2 id="contact-form-title" className="display">
                  Thanks, we’ll reply soon.
                </h2>
                <p>No message was sent or stored because this is a front-end-only prototype.</p>
                <button
                  className="button button-secondary"
                  onClick={() => {
                    setValues(initialValues);
                    setTouched({});
                    setErrors({});
                    setStatus("idle");
                  }}
                >
                  Send another message
                </button>
              </div>
            ) : (
              <>
                <div className="contact-form-head">
                  <div>
                    <p className="eyebrow">Front-end form demo</p>
                    <h2 id="contact-form-title" className="display">
                      What can we help with?
                    </h2>
                  </div>
                  <span>No data is sent or stored</span>
                </div>
                <form noValidate onSubmit={submit}>
                  <div className="contact-field-grid">
                    <Field label="Name" error={errors.name} id="contact-name">
                      <input
                        id="contact-name"
                        name="name"
                        value={values.name}
                        onChange={(event) => update("name", event.target.value)}
                        onBlur={() => blur("name")}
                        aria-invalid={Boolean(errors.name)}
                        aria-describedby={errors.name ? "contact-name-error" : undefined}
                        autoComplete="name"
                        placeholder="Your name"
                      />
                    </Field>
                    <Field label="Email" error={errors.email} id="contact-email">
                      <input
                        id="contact-email"
                        name="email"
                        type="email"
                        value={values.email}
                        onChange={(event) => update("email", event.target.value)}
                        onBlur={() => blur("email")}
                        aria-invalid={Boolean(errors.email)}
                        aria-describedby={errors.email ? "contact-email-error" : undefined}
                        autoComplete="email"
                        placeholder="you@example.com"
                      />
                    </Field>
                  </div>
                  <Field label="Topic" error={errors.topic} id="contact-topic">
                    <select
                      id="contact-topic"
                      name="topic"
                      value={values.topic}
                      onChange={(event) => update("topic", event.target.value)}
                      onBlur={() => blur("topic")}
                      aria-invalid={Boolean(errors.topic)}
                      aria-describedby={errors.topic ? "contact-topic-error" : undefined}
                    >
                      <option value="">Choose a topic</option>
                      <option>General</option>
                      <option>Demo request</option>
                      <option>Support</option>
                      <option>Partnership</option>
                      <option>Feedback</option>
                    </select>
                  </Field>
                  <Field label="Message" error={errors.message} id="contact-message">
                    <textarea
                      id="contact-message"
                      name="message"
                      rows={6}
                      value={values.message}
                      onChange={(event) => update("message", event.target.value)}
                      onBlur={() => blur("message")}
                      aria-invalid={Boolean(errors.message)}
                      aria-describedby={errors.message ? "contact-message-error" : undefined}
                      placeholder="Tell us what you’re working on or what could be clearer."
                    />
                  </Field>
                  <div className="consent-field">
                    <label>
                      <input
                        type="checkbox"
                        checked={values.consent}
                        onChange={(event) => update("consent", event.target.checked)}
                        onBlur={() => blur("consent")}
                        aria-invalid={Boolean(errors.consent)}
                        aria-describedby={errors.consent ? "contact-consent-error" : undefined}
                      />
                      <span>
                        I agree that these details may be used to respond to this message.
                      </span>
                    </label>
                    {errors.consent && (
                      <p id="contact-consent-error" role="alert">
                        {errors.consent}
                      </p>
                    )}
                  </div>
                  <button
                    className="button button-primary contact-submit"
                    type="submit"
                    disabled={status === "loading"}
                  >
                    {status === "loading" ? (
                      <>
                        <LoaderCircle className="contact-spinner" size={16} /> Sending demo…
                      </>
                    ) : (
                      <>
                        Send message <ArrowRight size={15} />
                      </>
                    )}
                  </button>
                </form>
              </>
            )}
          </div>
          <aside className="contact-aside">
            <div className="contact-cards">
              <ContactCard icon={<Mail />} title="Email">
                <p>A direct team email channel will be added when it is ready.</p>
                <span>Coming soon</span>
              </ContactCard>
              <ContactCard icon={<Users />} title="Team">
                <p>Built by four second-year engineering students.</p>
                <Link to="/about">
                  Meet sudo MakeUsWin <ArrowRight size={13} />
                </Link>
              </ContactCard>
              <ContactCard icon={<BookOpen />} title="Docs help">
                <p>Start with the quick guide or browse the reference.</p>
                <Link to="/docs">
                  Open documentation <ArrowRight size={13} />
                </Link>
              </ContactCard>
            </div>
            <div className="contact-faq">
              <p className="eyebrow">Common questions</p>
              {questions.map((question, index) => {
                const expanded = openQuestion === index;
                return (
                  <div key={question.title}>
                    <h3>
                      <button
                        aria-expanded={expanded}
                        aria-controls={`contact-answer-${index}`}
                        onClick={() => setOpenQuestion(expanded ? null : index)}
                      >
                        <span>{question.title}</span>
                        <ChevronDown className={expanded ? "open" : ""} size={16} />
                      </button>
                    </h3>
                    {expanded && (
                      <div id={`contact-answer-${index}`} className="contact-answer">
                        {question.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="prototype-note">
              <span className="bolt" aria-hidden="true">
                ϟ
              </span>
              <p>
                FlowForge is a hackathon prototype by team <strong>sudo MakeUsWin</strong>.
              </p>
            </div>
          </aside>
        </div>
      </Section>
      <CTABand />
    </>
  );
}

function Field({
  label,
  error,
  id,
  children,
}: {
  label: string;
  error?: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <div className="contact-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error && (
        <p id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function ContactCard({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <article className="contact-card">
      <span>{icon}</span>
      <div>
        <h3 className="display">{title}</h3>
        {children}
      </div>
    </article>
  );
}
