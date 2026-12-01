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

export function verifyStoredPassword(userId: string, password: string): boolean {
  if (!password) return false;
  if (userId === "usr_demo") return true;
  const account = readAccounts().find((item) => item.id === userId);
  if (!account) return true;
  return account.password === password;
}

export function updateStoredPassword(
  userId: string,
  currentPassword: string,
  nextPassword: string,
): { ok: boolean; error?: string } {
  if (userId === "usr_demo") return { ok: true };
  const accounts = readAccounts();
  const index = accounts.findIndex((item) => item.id === userId);
  if (index < 0) return { ok: true };
  if (accounts[index].password !== currentPassword) {
    return { ok: false, error: "Current password is incorrect." };
  }
  accounts[index] = { ...accounts[index], password: nextPassword };
  writeAccounts(accounts);
  return { ok: true };
}

export async function login(email: string, password: string): Promise<AuthResult> {
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail === "demo@flowforge.dev" || normalizedEmail === "alex@example.com") {
    const user: AuthUser = {
      id: "usr_demo",
      name: "Alex Rivera",
      email: normalizedEmail,
      initials: "AR",
    };
    const result = await mockDelay({ token: `mock_token_${user.id}`, user });
    setAuthToken(result.token);
    setActiveUser(result.user);
    return result;
  }

  const accounts = readAccounts();
  const existing = accounts.find((item) => item.email.toLowerCase() === normalizedEmail);
  if (existing) {
    if (existing.password !== password) {
      return mockFailure("Incorrect password for this account.");
    }
    const user: AuthUser = {
      id: existing.id,
      name: existing.name,
      email: existing.email,
      initials: existing.initials || computeInitials(existing.name),
      avatarUrl: existing.avatarUrl,
    };
    const result = await mockDelay({ token: `mock_token_${user.id}`, user });
    setAuthToken(result.token);
    setActiveUser(result.user);
    return result;
  }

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