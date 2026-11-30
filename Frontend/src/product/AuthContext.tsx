import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { login as loginRequest, register as registerRequest } from "../api/auth";
import { setAuthToken } from "../api/client";
import type { AuthUser } from "../api/types";

type AuthContextValue = {
  isLoggedIn: boolean;
  user: AuthUser | null;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const SESSION_KEY = "flowforge_mock_session";

function readSession(): { token: string; user: AuthUser } | null {
  try {
    const value = sessionStorage.getItem(SESSION_KEY);
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState(readSession);
  useEffect(() => setAuthToken(session?.token ?? null), [session?.token]);

  const value = useMemo<AuthContextValue>(
    () => ({
      isLoggedIn: Boolean(session),
      user: session?.user ?? null,
      login: async (email, password) => {
        const result = await loginRequest(email, password);
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(result));
        setSession(result);
      },
      register: async (name, email, password) => {
        const result = await registerRequest(name, email, password);
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(result));
        setSession(result);
      },
      signOut: () => {
        sessionStorage.removeItem(SESSION_KEY);
        setAuthToken(null);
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
