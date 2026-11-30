import { useEffect } from "react";
import { Outlet, useLocation } from "react-router";
import { Footer, Navbar } from "./components";
import { DocumentMetadata } from "./metadata";

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname]);
  return null;
}

export function Layout() {
  return (
    <div className="min-h-screen overflow-clip bg-[var(--bg)] text-[var(--ink)]">
      <ScrollToTop />
      <DocumentMetadata />
      <Navbar />
      <main>
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
