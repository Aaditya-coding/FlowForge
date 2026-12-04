import { useEffect, useState } from "react";
import { Code2, Globe2, LoaderCircle } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import {
  getAuthProviders,
  startOAuthLogin,
  type OAuthProvider,
  type OAuthProvidersStatus,
} from "./api/auth";
import { parseOAuthCallback } from "./api/oauthUtils";
import { useAuth } from "./product/AuthContext";

export function OAuthProviders({
  returnPath,
  redirectTo = "/app",
}: {
  returnPath: "/login" | "/signup";
  redirectTo?: string;
}) {
  const [providers, setProviders] = useState<OAuthProvidersStatus>({
    google: false,
    github: false,
  });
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

    if (error) {
      setOauthError(error);
      return;
    }

    if (token) {
      let active = true;
      setCompleting(true);
      setOauthError("");
      void loginWithToken(token, true)
        .then(() => {
          if (active) navigate(redirectTo, { replace: true });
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
    startOAuthLogin(provider, returnPath);
  };

  const hasAnyProvider = providers.google || providers.github;

  if (!hasAnyProvider && !oauthError && !completing) {
    return null;
  }

  return (
    <>
      {hasAnyProvider && (
        <>
          <div className="auth-divider">
            <span>or</span>
          </div>
          <div className="provider-buttons">
            {providers.google && (
              <button
                className="button button-secondary"
                type="button"
                disabled={completing}
                onClick={() => handleProviderClick("google")}
              >
                <Globe2 size={16} />
                Continue with Google
              </button>
            )}
            {providers.github && (
              <button
                className="button button-secondary"
                type="button"
                disabled={completing}
                onClick={() => handleProviderClick("github")}
              >
                <Code2 size={16} />
                Continue with GitHub
              </button>
            )}
          </div>
        </>
      )}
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
