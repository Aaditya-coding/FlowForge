import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity,
  ArrowRight,
  Bot,
  Check,
  Code2,
  Eye,
  EyeOff,
  Globe2,
  LayoutPanelTop,
  LoaderCircle,
} from "lucide-react";
import { Link, useNavigate } from "react-router";
import { DocumentMetadata } from "./metadata";
import { useAuth } from "./product/AuthContext";

type SignupValues = {
  name: string;
  email: string;
  password: string;
  confirm: string;
  agreed: boolean;
};

const initialValues: SignupValues = {
  name: "",
  email: "",
  password: "",
  confirm: "",
  agreed: false,
};

function passwordStrength(password: string) {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;
  const labels = ["Too short", "Weak", "Fair", "Strong", "Very strong"];
  return { score, label: labels[score] };
}

function validateSignup(values: SignupValues) {
  const errors: Partial<Record<keyof SignupValues, string>> = {};
  if (values.name.trim().length < 2) errors.name = "Enter your full name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email))
    errors.email = "Enter a valid email address.";
  if (values.password.length < 8) errors.password = "Use at least 8 characters.";
  if (values.confirm !== values.password || !values.confirm)
    errors.confirm = "Passwords must match.";
  if (!values.agreed) errors.agreed = "Agree to the Terms and Privacy Policy to continue.";
  return errors;
}

export default function SignupPage() {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<Partial<Record<keyof SignupValues, string>>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [status, setStatus] = useState<"idle" | "loading" | "success">("idle");
  const [providerNotice, setProviderNotice] = useState("");
  const timers = useRef<number[]>([]);
  const navigate = useNavigate();
  const { register } = useAuth();
  const strength = passwordStrength(values.password);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
    return () => timers.current.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const update = <K extends keyof SignupValues>(field: K, value: SignupValues[K]) => {
    const next = { ...values, [field]: value };
    setValues(next);
    if (errors[field] || (field === "password" && errors.confirm)) {
      const revalidated = validateSignup(next);
      setErrors((current) => ({
        ...current,
        [field]: revalidated[field],
        ...(field === "password" ? { confirm: revalidated.confirm } : {}),
      }));
    }
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors = validateSignup(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setStatus("loading");
    try {
      await register(values.name, values.email, values.password);
      setStatus("success");
      timers.current.push(window.setTimeout(() => navigate("/app"), 1100));
    } catch (reason) {
      setErrors({
        email:
          reason instanceof Error ? reason.message : "Account creation could not be completed.",
      });
      setStatus("idle");
    }
  };

  return (
    <main className="auth-page signup-page">
      <DocumentMetadata />
      <section className="auth-form-side" aria-labelledby="signup-title">
        <div className="auth-form-shell signup-shell">
          <Link to="/" className="logo auth-logo" aria-label="FlowForge home">
            <span className="bolt" aria-hidden="true">
              ϟ
            </span>
            <span>FlowForge</span>
          </Link>
          <div className="auth-card signup-card">
            {status === "success" ? (
              <div className="signup-success" role="status">
                <span>
                  <Check size={22} />
                </span>
                <p className="eyebrow">Workspace ready</p>
                <h1 id="signup-title" className="display">
                  Account created.
                </h1>
                <p>Your new workspace is ready. Opening your dashboard now…</p>
                <LoaderCircle className="contact-spinner" size={18} />
              </div>
            ) : (
              <>
                <div className="auth-heading">
                  <p className="eyebrow">Create an account</p>
                  <h1 id="signup-title" className="display">
                    Start building.
                  </h1>
                  <p>Set up your workspace and forge your first visible workflow.</p>
                </div>
                <div className="auth-honesty">
                  <span className="bolt" aria-hidden="true">
                    ϟ
                  </span>
                  <p>Local prototype session. Accounts and workflows are saved in this browser.</p>
                </div>
                <form noValidate onSubmit={submit} className="auth-form signup-form">
                  <SignupField label="Full name" id="signup-name" error={errors.name}>
                    <input
                      id="signup-name"
                      value={values.name}
                      onChange={(event) => update("name", event.target.value)}
                      aria-invalid={Boolean(errors.name)}
                      aria-describedby={errors.name ? "signup-name-error" : undefined}
                      autoComplete="name"
                      placeholder="Your full name"
                    />
                  </SignupField>
                  <SignupField label="Email" id="signup-email" error={errors.email}>
                    <input
                      id="signup-email"
                      type="email"
                      value={values.email}
                      onChange={(event) => update("email", event.target.value)}
                      aria-invalid={Boolean(errors.email)}
                      aria-describedby={errors.email ? "signup-email-error" : undefined}
                      autoComplete="email"
                      placeholder="you@example.com"
                    />
                  </SignupField>
                  <SignupField label="Password" id="signup-password" error={errors.password}>
                    <div className="password-input">
                      <input
                        id="signup-password"
                        type={showPassword ? "text" : "password"}
                        value={values.password}
                        onChange={(event) => update("password", event.target.value)}
                        aria-invalid={Boolean(errors.password)}
                        aria-describedby={
                          errors.password ? "signup-password-error" : "password-strength-label"
                        }
                        autoComplete="new-password"
                        placeholder="At least 8 characters"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    <div className={`password-strength strength-${strength.score}`}>
                      <div>
                        {[1, 2, 3, 4].map((level) => (
                          <span key={level} className={strength.score >= level ? "filled" : ""} />
                        ))}
                      </div>
                      <p id="password-strength-label">
                        {values.password
                          ? strength.label
                          : "Use 8+ characters, mixed case, a number and a symbol."}
                      </p>
                    </div>
                  </SignupField>
                  <SignupField label="Confirm password" id="signup-confirm" error={errors.confirm}>
                    <div className="password-input">
                      <input
                        id="signup-confirm"
                        type={showConfirmPassword ? "text" : "password"}
                        value={values.confirm}
                        onChange={(event) => update("confirm", event.target.value)}
                        aria-invalid={Boolean(errors.confirm)}
                        aria-describedby={errors.confirm ? "signup-confirm-error" : undefined}
                        autoComplete="new-password"
                        placeholder="Enter it again"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        aria-label={
                          showConfirmPassword ? "Hide confirm password" : "Show confirm password"
                        }
                      >
                        {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </SignupField>
                  <div className="signup-agreement">
                    <label>
                      <input
                        type="checkbox"
                        checked={values.agreed}
                        onChange={(event) => update("agreed", event.target.checked)}
                        aria-invalid={Boolean(errors.agreed)}
                        aria-describedby={errors.agreed ? "signup-agreed-error" : undefined}
                      />
                      <span>
                        I agree to the <Link to="/legal/terms">Terms of Service</Link> and{" "}
                        <Link to="/legal/privacy">Privacy Policy</Link>.
                      </span>
                    </label>
                    {errors.agreed && (
                      <p id="signup-agreed-error" role="alert">
                        {errors.agreed}
                      </p>
                    )}
                  </div>
                  <button
                    className="button button-primary auth-primary"
                    type="submit"
                    disabled={status === "loading"}
                  >
                    {status === "loading" ? (
                      <>
                        <LoaderCircle className="contact-spinner" size={16} />
                        Creating demo…
                      </>
                    ) : (
                      <>
                        Create account <ArrowRight size={15} />
                      </>
                    )}
                  </button>
                </form>
                <div className="auth-divider">
                  <span>or</span>
                </div>
                <div className="provider-buttons">
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() =>
                      setProviderNotice("Google signup is a UI demo and is not connected.")
                    }
                  >
                    <Globe2 size={16} />
                    Continue with Google
                  </button>
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() =>
                      setProviderNotice("GitHub signup is a UI demo and is not connected.")
                    }
                  >
                    <Code2 size={16} />
                    Continue with GitHub
                  </button>
                </div>
                {providerNotice && (
                  <p className="provider-notice" role="status">
                    {providerNotice}
                  </p>
                )}
                <p className="auth-switch">
                  Already have an account? <Link to="/login">Sign in</Link>
                </p>
              </>
            )}
          </div>
          <div className="auth-micro-links">
            <Link to="/legal/privacy">Privacy</Link>
            <Link to="/legal/terms">Terms</Link>
            <span>Hackathon prototype</span>
          </div>
        </div>
      </section>
      <aside className="auth-visual-side signup-visual" aria-label="Benefits of FlowForge">
        <div className="signup-visual-inner">
          <span className="hero-chip">
            <span className="bolt" aria-hidden="true">
              ϟ
            </span>
            The Commands of Zeus
          </span>
          <h2 className="display">
            Start simple.
            <br />
            Grow with every run.
          </h2>
          <div className="signup-benefits">
            <Benefit icon={<LayoutPanelTop />} number="01" title="Build visually">
              Connect triggers, conditions, and actions on one clear canvas.
            </Benefit>
            <Benefit icon={<Activity />} number="02" title="Watch every step">
              Keep execution status, timing, and failures attached to the graph.
            </Benefit>
            <Benefit icon={<Bot />} number="03" title="Grow into AI agents">
              Move toward validated generation and tool-using agents in Phase 3.
            </Benefit>
          </div>
          <div className="signup-plan-note">
            <span>Illustrative plans</span>
            <p>Start with the free prototype experience.</p>
            <Link to="/pricing">
              View pricing notes <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </aside>
    </main>
  );
}

function SignupField({
  label,
  id,
  error,
  children,
}: {
  label: string;
  id: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="auth-field">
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

function Benefit({
  icon,
  number,
  title,
  children,
}: {
  icon: ReactNode;
  number: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <article>
      <span>{icon}</span>
      <div>
        <small>{number}</small>
        <h3 className="display">{title}</h3>
        <p>{children}</p>
      </div>
    </article>
  );
}
