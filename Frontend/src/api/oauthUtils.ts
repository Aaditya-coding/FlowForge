export type OAuthCallbackParams = {
  token: string | null;
  error: string | null;
};

export function parseOAuthCallback(search: string, hash: string): OAuthCallbackParams {
  const hashParams = new URLSearchParams(hash.replace(/^#/, ""));
  const searchParams = new URLSearchParams(search);
  const rawToken = hashParams.get("oauth_token") ?? searchParams.get("oauth_token");
  const rawError = hashParams.get("oauth_error") ?? searchParams.get("oauth_error");
  return {
    token: rawToken?.trim() || null,
    error: rawError?.trim() || null,
  };
}

export function sanitizePostLoginPath(raw: string | null | undefined, fallback = "/app"): string {
  const candidate = String(raw || "").trim();
  if (candidate.startsWith("/app") && !candidate.startsWith("//")) {
    return candidate;
  }
  return fallback;
}
