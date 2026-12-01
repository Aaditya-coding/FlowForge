import { Navigate, Outlet } from "react-router";
import { useAuth } from "./AuthContext";

export function RedirectIfAuthenticated() {
  const { isLoggedIn } = useAuth();
  return isLoggedIn ? <Navigate to="/app" replace /> : <Outlet />;
}
