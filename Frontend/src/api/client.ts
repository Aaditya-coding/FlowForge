import type { AuthUser } from "./types";

export const BASE_URL = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(
  /\/+$/,
  "",
);

let authToken: string | null = null;
let activeUser: AuthUser | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setActiveUser(user: AuthUser | null) {
  activeUser = user;
}

export function getActiveUser(): AuthUser | null {
  return activeUser;
}

export function getActiveUserId(): string {
  return activeUser?.id ?? "guest";
}

export function readUserStorage<T>(scope: string, fallback: () => T): T {
  const key = `flowforge_${scope}_${getActiveUserId()}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) return JSON.parse(raw) as T;
  } catch {
    // Ignore malformed storage and initialize fresh state.
  }
  const initial = fallback();
  try {
    localStorage.setItem(key, JSON.stringify(initial));
  } catch {
    // Ignore storage quota errors.
  }
  return initial;
}

export function writeUserStorage<T>(scope: string, value: T): void {
  const key = `flowforge_${scope}_${getActiveUserId()}`;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors.
  }
}

export class ApiRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...init.headers,
    },
  });

  if (!response.ok) {
    let errorMessage = `Request failed with status ${response.status}`;
    try {
      const errorData = await response.json();
      if (errorData?.message) errorMessage = errorData.message;
    } catch {
      // Ignore JSON parse errors on empty error responses
    }
    throw new ApiRequestError(errorMessage, response.status);
  }

  return response.json() as Promise<T>;
}

export function mockDelay<T>(value: T, delay = 320): Promise<T> {
  return new Promise((resolve) => window.setTimeout(() => resolve(value), delay));
}

export function mockFailure(message: string, delay = 220): Promise<never> {
  return new Promise((_, reject) => window.setTimeout(() => reject(new Error(message)), delay));
}