import { mockDelay, setAuthToken } from "./client";
import type { AuthResult } from "./types";

export async function login(email: string, _password: string): Promise<AuthResult> {
  const result = await mockDelay({
    token: "mock_flowforge_token",
    user: { id: "usr_demo", name: "Alex Rivera", email, initials: "AR" },
  });
  setAuthToken(result.token);
  return result;
}

export async function register(
  name: string,
  email: string,
  _password: string,
): Promise<AuthResult> {
  const result = await mockDelay({
    token: "mock_flowforge_token",
    user: {
      id: "usr_demo",
      name,
      email,
      initials: name
        .split(/\s+/)
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase(),
    },
  });
  setAuthToken(result.token);
  return result;
}
