import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Code2,
  Eye,
  EyeOff,
  Globe2,
  LoaderCircle,
  Mail,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router";
import { WorkflowCanvas } from "./components";
import { DocumentMetadata } from "./metadata";
import { useAuth } from "./product/AuthContext";

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [loading, setLoading] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [providerNotice, setProviderNotice] = useState("");
  const emailRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<number | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();
  const redirectTo =
    (location.state as { from?: string } | null)?.from?.startsWith("/app")
      ? (location.state as { from: string }).from
      : "/app";

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const validateLogin = () => {
    const next: typeof errors = {};
    if (!validEmail) next.email = "Enter a valid email address.";
    if (password.length < 6) next.password = "Enter at least 6 characters.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };
  const submitLogin = async (event: FormEvent) => {
    event.preventDefault();
    if (!validateLogin()) return;
    setLoading(true);
    try {
      await login(email, password, remember);
      navigate(redirectTo, { replace: true });
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Sign-in could not be completed.";
      if (message.toLowerCase().includes("password")) {
        setErrors({ password: message });
      } else {
        setErrors({ email: message });
      }
      setLoading(false);
    }
  };
  const submitReset = (event: FormEvent) => {
    event.preventDefault();
    if (!validEmail) {
      setErrors({ email: "Enter a valid email address." });
      return;
    }
    setErrors({});
    setLoading(true);
    timerRef.current = window.setTimeout(() => {
      setLoading(false);
      setResetSent(true);
    }, 650);
  };
  const openReset = () => {
    setMode("reset");
    setErrors({});
    setResetSent(false);
    window.setTimeout(() => emailRef.current?.focus(), 0);
  };
  const showProviderNotice = (provider: string) => {
    setProviderNotice(`${provider} sign-in is a UI demo and is not connected.`);
  };

  return (
    <main className="auth-page">
      <DocumentMetadata />
      <section className="auth-form-side" aria-labelledby="auth-title">
        <div className="auth-form-shell">
          <Link to="/" className="logo auth-logo" aria-label="FlowForge home">
            <span className="bolt" aria-hidden="true">
              ϟ
            </span>
            <span>FlowForge</span>
          </Link>
          <div className="auth-card">
            {mode === "login" ? (
              <>
                <div className="auth-heading">
                  <p className="eyebrow">The Commands of Zeus</p>
                  <h1 id="auth-title" className="display">
                    Welcome back.
                  </h1>
                  <p>Sign in to return to your workflow canvas.</p>
                </div>
                <div className="auth-honesty">
                  <span className="bolt" aria-hidden="true">
                    ϟ
                  </span>
                  <p>
                    Local prototype session. Accounts and workflows are stored in this browser.
                  </p>
                </div>
                <form noValidate onSubmit={submitLogin} className="auth-form">
                  <AuthField label="Email" id="login-email" error={errors.email}>
                    <input
                      ref={emailRef}
                      id="login-email"
                      type="email"
                      value={email}
                      onChange={(event) => {
                        setEmail(event.target.value);
                        if (errors.email) setErrors((current) => ({ ...current, email: undefined }));
                      }}
                      aria-invalid={Boolean(errors.email)}
                      aria-describedby={errors.email ? "login-email-error" : undefined}
                      autoComplete="email"
                      placeholder="you@example.com"
                    />
                  </AuthField>
                  <AuthField label="Password" id="login-password" error={errors.password}>
                    <div className="password-input">
                      <input
                        id="login-password"
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(event) => {
                          setPassword(event.target.value);
                          if (errors.password)
                            setErrors((current) => ({ ...current, password: undefined }));
                        }}
                        aria-invalid={Boolean(errors.password)}
                        aria-describedby={errors.password ? "login-password-error" : undefined}
                        autoComplete="current-password"
                        placeholder="Enter your password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </AuthField>
                  <div className="auth-options">
                    <label>
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(event) => setRemember(event.target.checked)}
                      />
                      <span>Remember me</span>
                    </label>
                    <button type="button" onClick={openReset}>
                      Forgot password?
                    </button>
                  </div>
                  <button
                    className="button button-primary auth-primary"
                    type="submit"
                    disabled={loading}
                  >
                    {loading ? (
                      <>
                        <LoaderCircle className="contact-spinner" size={16} /> Signing in…
                      </>
                    ) : (
                      <>
                        Sign in <ArrowRight size={15} />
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
                    onClick={() => showProviderNotice("Google")}
                  >
                    <Globe2 size={16} />
                    Continue with Google
                  </button>
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => showProviderNotice("GitHub")}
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
                  New to FlowForge? <Link to="/signup">Create an account</Link>
                </p>
              </>
            ) : (
              <div className="reset-state">
                <button
                  className="reset-back"
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setErrors({});
                    setResetSent(false);
                  }}
                >
                  <ArrowLeft size={14} />
                  Back to sign in
                </button>
                {resetSent ? (
                  <div className="reset-success" role="status">
                    <span>
                      <Check size={20} />
                    </span>
                    <p className="eyebrow">Front-end demo complete</p>
                    <h1 id="auth-title" className="display">
                      Check your inbox.
                    </h1>
                    <p>No reset email was sent because authentication is not connected yet.</p>
                    <button
                      className="button button-secondary"
                      onClick={() => {
                        setResetSent(false);
                        emailRef.current?.focus();
                      }}
                    >
                      Try another email
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="auth-heading">
                      <p className="eyebrow">Password reset</p>
                      <h1 id="auth-title" className="display">
                        Find your account.
                      </h1>
                      <p>Enter the email you would use for FlowForge.</p>
                    </div>
                    <form noValidate onSubmit={submitReset} className="auth-form">
                      <AuthField label="Email" id="reset-email" error={errors.email}>
                        <input
                          ref={emailRef}
                          id="reset-email"
                          type="email"
                          value={email}
                          onChange={(event) => setEmail(event.target.value)}
                          aria-invalid={Boolean(errors.email)}
                          aria-describedby={errors.email ? "reset-email-error" : undefined}
                          autoComplete="email"
                          placeholder="you@example.com"
                        />
                      </AuthField>
                      <button
                        className="button button-primary auth-primary"
                        type="submit"
                        disabled={loading}
                      >
                        {loading ? (
                          <>
                            <LoaderCircle className="contact-spinner" size={16} />
                            Preparing demo…
                          </>
                        ) : (
                          <>
                            <Mail size={15} />
                            Send reset email
                          </>
                        )}
                      </button>
                    </form>
                    <p className="reset-note">UI demo only. No email will be sent or stored.</p>
                  </>
                )}
              </div>
            )}
          </div>
          <div className="auth-micro-links">
            <Link to="/legal/privacy">Privacy</Link>
            <Link to="/legal/terms">Terms</Link>
            <span>Hackathon prototype</span>
          </div>
        </div>
      </section>
      <aside className="auth-visual-side" aria-label="FlowForge workflow preview">
        <div className="auth-visual-copy">
          <span className="hero-chip">
            <span className="bolt" aria-hidden="true">
              ϟ
            </span>
            Visible · Running · Recoverable
          </span>
          <h2 className="display">
            Welcome back.
            <br />
            Your workflows kept running.
          </h2>
          <p>Example workflow preview</p>
        </div>
        <div className="auth-canvas">
          <div className="auth-canvas-bar">
            <span />
            <span />
            <span />
            <b>Support triage · Example run</b>
          </div>
          <WorkflowCanvas compact />
        </div>
      </aside>
    </main>
  );
}

function AuthField({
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
