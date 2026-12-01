import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  getMe,
  login as loginRequest,
  logout as logoutRequest,
  register as registerRequest,
} from "../api/auth";
import { setAuthToken } from "../api/client";
import type { AuthUser } from "../api/types";

type AuthContextValue = {
  isLoggedIn: boolean;
  user: AuthUser | null;
  login: (email: string, password: string, remember?: boolean) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  updateProfile: (name: string, email: string, avatarUrl?: string | null) => void;
  deleteCurrentAccount: () => void;
  signOut: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const SESSION_KEY = "flowforge_auth_session";

function readSession(): AuthResult | null {
  try {
    const value = localStorage.getItem(SESSION_KEY);
    return value ? JSON.parse(value) : null;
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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState(readSession);

  useEffect(() => {
    setAuthToken(session?.token ?? null);
  }, [session?.token]);

  useEffect(() => {
    const existing = readSession();
    if (!existing?.token) return;

    setAuthToken(existing.token);
    getMe()
      .then((freshUser) => {
        const updated = { token: existing.token, user: freshUser };
        localStorage.setItem(SESSION_KEY, JSON.stringify(updated));
        setSession(updated);
      })
      .catch(() => {
        localStorage.removeItem(SESSION_KEY);
        setAuthToken(null);
        setSession(null);
      });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      isLoggedIn: Boolean(session),
      user: session?.user ?? null,
      login: async (email, password, remember = false) => {
        const result = await loginRequest(email, password);
        localStorage.setItem(SESSION_KEY, JSON.stringify(result));
        setSession(result);
      },
      register: async (name, email, password) => {
        const result = await registerRequest(name, email, password);
        localStorage.setItem(SESSION_KEY, JSON.stringify(result));
        setSession(result);
      },
      updateProfile: (name, email, avatarUrl) => {
        setSession((current) => {
          if (!current) return current;
          const nextAvatar =
            avatarUrl === null
              ? undefined
              : avatarUrl !== undefined
                ? avatarUrl
                : current.user.avatarUrl;
          const updatedUser: AuthUser = {
            ...current.user,
            name: name.trim() || current.user.name,
            email: email.trim() || current.user.email,
            initials: computeInitials(name.trim() || current.user.name),
            avatarUrl: nextAvatar,
          };
          const updatedSession = { ...current, user: updatedUser };
          const remembered = Boolean(localStorage.getItem(SESSION_KEY));
          persistSession(updatedSession, remembered);
          updateStoredAccount(updatedUser);
          setActiveUser(updatedUser);
          return updatedSession;
        });
      },
      deleteCurrentAccount: () => {
        const userId = session?.user.id;
        if (userId) removeStoredAccount(userId);
        clearSessionStorage();
        setAuthToken(null);
        setActiveUser(null);
        setSession(null);
      },
      signOut: () => {
        void logoutRequest();
        localStorage.removeItem(SESSION_KEY);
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