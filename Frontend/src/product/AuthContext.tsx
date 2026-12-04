import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  completeOAuthSession,
  computeInitials,
  getMe,
  login as loginRequest,
  logout as logoutRequest,
  register as registerRequest,
} from "../api/auth";
import { setActiveUser, setAuthToken } from "../api/client";
import type { AuthResult, AuthUser } from "../api/types";

type AuthContextValue = {
  isLoggedIn: boolean;
  user: AuthUser | null;
  login: (email: string, password: string, remember?: boolean) => Promise<void>;
  loginWithToken: (token: string, remember?: boolean) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  updateProfile: (name: string, email: string) => void;
  deleteCurrentAccount: () => void;
  signOut: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const SESSION_KEY = "flowforge_auth_session";

function readSession(): AuthResult | null {
  try {
    const value = sessionStorage.getItem(SESSION_KEY) ?? localStorage.getItem(SESSION_KEY);
    return value ? (JSON.parse(value) as AuthResult) : null;
  } catch {
    return null;
  }
}

function persistSession(result: AuthResult, remember = false) {
  const serialized = JSON.stringify(result);
  try {
    sessionStorage.setItem(SESSION_KEY, serialized);
    if (remember) localStorage.setItem(SESSION_KEY, serialized);
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage errors.
  }
}

function clearSessionStorage() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage errors.
  }
}

function clearUserScopedCache(userId: string) {
  try {
    localStorage.removeItem(`flowforge_workflows_${userId}`);
    localStorage.removeItem(`flowforge_executions_${userId}`);
    localStorage.removeItem(`flowforge_settings_${userId}`);
  } catch {
    // Ignore storage errors.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthResult | null>(() => {
    const initial = readSession();
    setAuthToken(initial?.token ?? null);
    setActiveUser(initial?.user ?? null);
    return initial;
  });

  useEffect(() => {
    setAuthToken(session?.token ?? null);
    setActiveUser(session?.user ?? null);
  }, [session?.token, session?.user]);

  useEffect(() => {
    const existing = readSession();
    if (!existing?.token) return;

    setAuthToken(existing.token);
    setActiveUser(existing.user);
    getMe()
      .then((freshUser) => {
        const updated = { token: existing.token, user: freshUser };
        const remembered = Boolean(localStorage.getItem(SESSION_KEY));
        persistSession(updated, remembered);
        setSession(updated);
      })
      .catch(() => {
        clearSessionStorage();
        setAuthToken(null);
        setActiveUser(null);
        setSession(null);
      });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      isLoggedIn: Boolean(session),
      user: session?.user ?? null,
      login: async (email, password, remember = false) => {
        const result = await loginRequest(email, password);
        persistSession(result, remember);
        setActiveUser(result.user);
        setSession(result);
      },
      loginWithToken: async (token, remember = true) => {
        const result = await completeOAuthSession(token);
        persistSession(result, remember);
        setActiveUser(result.user);
        setSession(result);
      },
      register: async (name, email, password) => {
        const result = await registerRequest(name, email, password);
        persistSession(result, false);
        setActiveUser(result.user);
        setSession(result);
      },
      updateProfile: (name, email) => {
        setSession((current) => {
          if (!current) return current;
          const nextName = name.trim() || current.user.name;
          const updatedUser: AuthUser = {
            ...current.user,
            name: nextName,
            email: email.trim() || current.user.email,
            initials: computeInitials(nextName),
          };
          const updatedSession = { ...current, user: updatedUser };
          const remembered = Boolean(localStorage.getItem(SESSION_KEY));
          persistSession(updatedSession, remembered);
          setActiveUser(updatedUser);
          return updatedSession;
        });
      },
      deleteCurrentAccount: () => {
        const userId = session?.user.id;
        if (userId) clearUserScopedCache(userId);
        void logoutRequest();
        clearSessionStorage();
        setAuthToken(null);
        setActiveUser(null);
        setSession(null);
      },
      signOut: () => {
        void logoutRequest();
        clearSessionStorage();
        setAuthToken(null);
        setActiveUser(null);
        setSession(null);
      },
    }),
    [session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}