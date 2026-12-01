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

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export async function login(email: string, password: string): Promise<AuthResult> {
  const data = await apiRequest<BackendAuthResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

  setAuthToken(data.token);
  return {
    token: data.token,
    user: {
      id: data.user.id,
      name: data.user.name,
      email: data.user.email,
      initials: getInitials(data.user.name),
    },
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
    user: {
      id: data.user.id,
      name: data.user.name,
      email: data.user.email,
      initials: getInitials(data.user.name),
    },
  };
}

export async function getMe(): Promise<AuthResult["user"]> {
  const data = await apiRequest<BackendMeResponse>("/auth/me");
  return {
    id: data.user.id,
    name: data.user.name,
    email: data.user.email,
    initials: getInitials(data.user.name),
  };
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