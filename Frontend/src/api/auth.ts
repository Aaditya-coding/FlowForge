import { mockDelay, mockFailure, setActiveUser, setAuthToken } from "./client";
import type { AuthResult, AuthUser } from "./types";

type StoredAccount = AuthUser & { password: string };

const ACCOUNTS_KEY = "flowforge_accounts_v1";

function readAccounts(): StoredAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    return raw ? (JSON.parse(raw) as StoredAccount[]) : [];
  } catch {
    return [];
  }
}

function writeAccounts(accounts: StoredAccount[]) {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // Ignore storage quota errors.
  }
}

export function computeInitials(name: string): string {
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return initials || "?";
}

function nameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "User";
  const words = local
    .replace(/[._-]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1));
  return words.join(" ") || "User";
}

function toUserId(email: string): string {
  return `usr_${email.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
}

export function updateStoredAccount(user: AuthUser) {
  const accounts = readAccounts();
  const index = accounts.findIndex(
    (item) => item.id === user.id || item.email.toLowerCase() === user.email.toLowerCase(),
  );
  if (index >= 0) {
    accounts[index] = { ...accounts[index], ...user };
    writeAccounts(accounts);
  }
}

export function removeStoredAccount(userId: string) {
  const accounts = readAccounts().filter((item) => item.id !== userId);
  writeAccounts(accounts);
  try {
    localStorage.removeItem(`flowforge_workflows_${userId}`);
    localStorage.removeItem(`flowforge_executions_${userId}`);
    localStorage.removeItem(`flowforge_settings_${userId}`);
  } catch {
    // Ignore storage cleanup errors.
  }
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
<<<<<<< HEAD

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
=======
>>>>>>> parent of d08d098 (Merge pull request #6 from Aaditya-coding/fix/b1-db-and-auth-wiring)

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
    };
    const result = await mockDelay({ token: `mock_token_${user.id}`, user });
    setAuthToken(result.token);
    setActiveUser(result.user);
    return result;
  }

  // First-time sign-in with an email not yet registered creates a clean, empty user workspace.
  const derivedName = nameFromEmail(normalizedEmail);
  const newUser: StoredAccount = {
    id: toUserId(normalizedEmail),
    name: derivedName,
    email: normalizedEmail,
    password,
    initials: computeInitials(derivedName),
  };
  writeAccounts([...accounts, newUser]);
  const user: AuthUser = {
    id: newUser.id,
    name: newUser.name,
    email: newUser.email,
    initials: newUser.initials,
  };
  const result = await mockDelay({ token: `mock_token_${user.id}`, user });
  setAuthToken(result.token);
  setActiveUser(result.user);
  return result;
}

export async function register(
  name: string,
  email: string,
  password: string,
): Promise<AuthResult> {
  const normalizedEmail = email.trim().toLowerCase();
  const trimmedName = name.trim();
  const accounts = readAccounts();
  if (accounts.some((item) => item.email.toLowerCase() === normalizedEmail)) {
    return mockFailure("An account with this email already exists.");
  }

  const newUser: StoredAccount = {
    id: toUserId(normalizedEmail),
    name: trimmedName,
    email: normalizedEmail,
    password,
    initials: computeInitials(trimmedName),
  };
  writeAccounts([...accounts, newUser]);

  const user: AuthUser = {
    id: newUser.id,
    name: newUser.name,
    email: newUser.email,
    initials: newUser.initials,
  };
  const result = await mockDelay({ token: `mock_token_${user.id}`, user });
  setAuthToken(result.token);
  setActiveUser(result.user);
  return result;
}
