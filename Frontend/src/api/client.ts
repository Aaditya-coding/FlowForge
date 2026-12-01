export const BASE_URL = "/api";

let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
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
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return response.json() as Promise<T>;
}

export function mockDelay<T>(value: T, delay = 320): Promise<T> {
  return new Promise((resolve) => window.setTimeout(() => resolve(value), delay));
}

export function mockFailure(message: string, delay = 220): Promise<never> {
  return new Promise((_, reject) => window.setTimeout(() => reject(new Error(message)), delay));
}
