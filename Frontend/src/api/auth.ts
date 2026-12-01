import { apiRequest, setAuthToken } from "./client";
import type { AuthResult } from "./types";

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