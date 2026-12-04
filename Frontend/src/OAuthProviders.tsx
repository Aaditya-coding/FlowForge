import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import {
  getAuthProviders,
  startOAuthLogin,
  type OAuthProvider,
  type OAuthProvidersStatus,
} from "./api/auth";
import { parseOAuthCallback, sanitizePostLoginPath } from "./api/oauthUtils";
import { useAuth } from "./product/AuthContext";

const OAUTH_NEXT_KEY = "flowforge_oauth_next";

const PROVIDER_MISSING_CONFIG_HINT: Record<OAuthProvider, string> = {
  google:
    "Google sign-in requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the backend environment.",
  github:
    "GitHub sign-in requires GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in the backend environment.",
};

export function OAuthProviders({
  returnPath,
  redirectTo = "/app",
}: {
  returnPath: "/login" | "/signup";
  redirectTo?: string;
}) {
  const [providers, setProviders] = useState<OAuthProvidersStatus | null>(null);
  const [oauthError, setOauthError] = useState("");
  const [completing, setCompleting] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { loginWithToken } = useAuth();

  useEffect(() => {
    let active = true;
    void getAuthProviders().then((result) => {
      if (active) setProviders(result);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const { token, error } = parseOAuthCallback(location.search, location.hash);
    if (!token && !error) return;

    window.history.replaceState(null, "", returnPath);

    let savedNext: string | null = null;
    try {
      savedNext = sessionStorage.getItem(OAUTH_NEXT_KEY);
      sessionStorage.removeItem(OAUTH_NEXT_KEY);
    } catch {
      // Ignore storage errors.
    }

    if (error) {
      setOauthError(error);
      return;
    }

    if (token) {
      let active = true;
      setCompleting(true);
      setOauthError("");
      const destination = sanitizePostLoginPath(savedNext ?? redirectTo);
      void loginWithToken(token, true)
        .then(() => {
          if (active) navigate(destination, { replace: true });
        })
        .catch((err) => {
          if (active) {
            setOauthError(err instanceof Error ? err.message : "Unable to finish OAuth sign-in.");
            setCompleting(false);
          }
        });
      return () => {
        active = false;
      };
    }
  }, [location.hash, location.search, loginWithToken, navigate, redirectTo, returnPath]);

  const handleProviderClick = (provider: OAuthProvider) => {
    setOauthError("");

    if (providers !== null && !providers[provider]) {
      setOauthError(PROVIDER_MISSING_CONFIG_HINT[provider]);
      return;
    }

    try {
      sessionStorage.setItem(OAUTH_NEXT_KEY, sanitizePostLoginPath(redirectTo));
    } catch {
      // Ignore storage errors.
    }
    startOAuthLogin(provider, returnPath);
  };

  return (
    <>
      <div className="auth-divider">
        <span>or</span>
      </div>
      <div className="provider-buttons">
        <button
          className="button button-secondary"
          type="button"
          disabled={completing}
          onClick={() => handleProviderClick("google")}
        >
          <GoogleIcon />
          Continue with Google
        </button>
        <button
          className="button button-secondary"
          type="button"
          disabled={completing}
          onClick={() => handleProviderClick("github")}
        >
          <GitHubIcon />
          Continue with GitHub
        </button>
      </div>
      {completing && (
        <p className="provider-notice" role="status">
          <LoaderCircle className="contact-spinner" size={14} /> Completing sign-in…
        </p>
      )}
      {oauthError && (
        <p className="provider-notice" role="alert">
          {oauthError}
        </p>
      )}
    </>
  );
}

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.57-5.17 3.57-8.89Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3.02c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.28v3.11A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.27a7.2 7.2 0 0 1 0-4.54V6.62H1.28a12 12 0 0 0 0 10.76l4-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.11C6.23 6.88 8.88 4.77 12 4.77Z"
      />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.37.5 0 5.87 0 12.5c0 5.3 3.44 9.8 8.21 11.39.6.11.82-.26.82-.58 0-.29-.01-1.05-.02-2.06-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.75.08-.73.08-.73 1.21.08 1.85 1.24 1.85 1.24 1.07 1.84 2.82 1.31 3.51 1 .11-.78.42-1.31.76-1.61-2.67-.3-5.47-1.34-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.52.12-3.17 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6.01 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.65.24 2.87.12 3.17.77.84 1.24 1.91 1.24 3.22 0 4.6-2.81 5.63-5.49 5.93.43.37.82 1.11.82 2.24 0 1.62-.01 2.92-.01 3.32 0 .32.22.7.83.58A12.01 12.01 0 0 0 24 12.5C24 5.87 18.63.5 12 .5Z" />
    </svg>
  );
}
