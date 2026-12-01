import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  computeInitials,
  login as loginRequest,
  register as registerRequest,
  removeStoredAccount,
  updateStoredAccount,
} from "../api/auth";
import { setActiveUser, setAuthToken } from "../api/client";
import type { AuthResult, AuthUser } from "../api/types";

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
const SESSION_KEY = "flowforge_mock_session";

function readSession(): AuthResult | null {
  try {
    const sessionValue = sessionStorage.getItem(SESSION_KEY) ?? localStorage.getItem(SESSION_KEY);
    return sessionValue ? (JSON.parse(sessionValue) as AuthResult) : null;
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
  const [session, setSession] = useState<AuthResult | null>(() => {
    const initial = readSession();
    setAuthToken(initial?.token ?? null);
    setActiveUser(initial?.user ?? null);
    return initial;
  });

  useEffect(() => {
    setAuthToken(session?.token ?? null);
    setActiveUser(session?.user ?? null);
  }, [session]);

  const value = useMemo<AuthContextValue>(
    () => ({
      isLoggedIn: Boolean(session),
      user: session?.user ?? null,
      login: async (email, password, remember = false) => {
        const result = await loginRequest(email, password);
        persistSession(result, remember);
        setSession(result);
      },
      register: async (name, email, password) => {
        const result = await registerRequest(name, email, password);
        persistSession(result, true);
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
