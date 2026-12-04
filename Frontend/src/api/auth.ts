import { BASE_URL, apiRequest, setAuthToken } from "./client";
import type { AuthResult } from "./types";

export type OAuthProvider = "google" | "github";

export type OAuthProvidersStatus = {
  google: boolean;
  github: boolean;
};

interface BackendAuthResponse {
  message?: string;
  token: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
}

interface BackendMeResponse {
  user: {
    id: string;
    name: string;
    email: string;
  };
}

export function computeInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?"
  );
}

function toAuthUser(user: BackendMeResponse["user"]): AuthResult["user"] {
  return {
    id: String(user.id),
    name: user.name,
    email: user.email,
    initials: computeInitials(user.name),
  };
}

export async function login(email: string, password: string): Promise<AuthResult> {
  const data = await apiRequest<BackendAuthResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

  setAuthToken(data.token);
  return {
    token: data.token,
    user: toAuthUser(data.user),
  };
}

export async function register(
  name: string,
  email: string,
  password: string,
): Promise<AuthResult> {
  const data = await apiRequest<BackendAuthResponse>("/auth/register", {
    method: "POST",
    body: JSON.stringify({ name, email, password }),
  });

  setAuthToken(data.token);
  return {
    token: data.token,
    user: toAuthUser(data.user),
  };
}

export async function getMe(): Promise<AuthResult["user"]> {
  const data = await apiRequest<BackendMeResponse>("/auth/me");
  return toAuthUser(data.user);
}

export async function logout(): Promise<void> {
  try {
    await apiRequest<{ message: string }>("/auth/logout", {
      method: "POST",
    });
  } finally {
    setAuthToken(null);
  }
}

export async function forgotPassword(email: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function getAuthProviders(): Promise<OAuthProvidersStatus> {
  try {
    const data = await apiRequest<{ providers: OAuthProvidersStatus }>("/auth/providers");
    return {
      google: Boolean(data.providers?.google),
      github: Boolean(data.providers?.github),
    };
  } catch {
    return { google: false, github: false };
  }
}

export async function completeOAuthSession(token: string): Promise<AuthResult> {
  setAuthToken(token);
  try {
    const user = await getMe();
    return { token, user };
  } catch (error) {
    setAuthToken(null);
    throw error;
  }
}

export function startOAuthLogin(provider: OAuthProvider, returnPath = "/login"): void {
  const redirect = `${window.location.origin}${returnPath}`;
  window.location.assign(
    `${BASE_URL}/auth/oauth/${provider}?redirect=${encodeURIComponent(redirect)}`,
  );
}