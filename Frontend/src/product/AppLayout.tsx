import { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Bell,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FileClock,
  LayoutDashboard,
  LayoutTemplate,
  Menu,
  Plus,
  Search,
  Settings,
  Workflow,
  X,
} from "lucide-react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { getTemplates } from "../api/templates";
import { getWorkflows } from "../api/workflows";
import type { Template, Workflow as WorkflowType } from "../api/types";
import { DocumentMetadata } from "../metadata";
import { useAuth } from "./AuthContext";

const navigation = [
  { label: "Dashboard", to: "/app", icon: LayoutDashboard, end: true },
  { label: "Workflows", to: "/app/workflows", icon: Workflow },
  { label: "Executions", to: "/app/executions", icon: FileClock },
  { label: "Templates", to: "/app/templates", icon: LayoutTemplate },
  { label: "Analytics", to: "/app/analytics", icon: BarChart3, phase: true },
  { label: "Settings", to: "/app/settings", icon: Settings },
];

const pageCommands = navigation.map((item) => ({ label: item.label, to: item.to, group: "Pages" }));

function breadcrumb(pathname: string) {
  const parts = pathname.split("/").filter(Boolean).slice(1);
  if (!parts.length) return ["Dashboard"];
  return parts.map((part) =>
    part === "new"
      ? "New workflow"
      : part.startsWith("wf_")
        ? "Builder"
        : part.startsWith("run_")
          ? "Execution detail"
          : part.charAt(0).toUpperCase() + part.slice(1),
  );
}

export function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [sidebarUserOpen, setSidebarUserOpen] = useState(false);
  const [topUserOpen, setTopUserOpen] = useState(false);
  const [workflows, setWorkflows] = useState<WorkflowType[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const paletteInput = useRef<HTMLInputElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();

  useEffect(() => {
    const refreshPalette = () => {
      Promise.all([getWorkflows(), getTemplates()])
        .then(([workflowData, templateData]) => {
          setWorkflows(workflowData);
          setTemplates(templateData);
        })
        .catch(() => {});
    };
    refreshPalette();
    window.addEventListener("flowforge:workflows-changed", refreshPalette);
    return () => window.removeEventListener("flowforge:workflows-changed", refreshPalette);
  }, [user?.id]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(true);
      }
      if (event.key === "Escape") {
        setPaletteOpen(false);
        setDrawerOpen(false);
        setNotificationsOpen(false);
        setSidebarUserOpen(false);
        setTopUserOpen(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (paletteOpen) window.setTimeout(() => paletteInput.current?.focus(), 0);
  }, [paletteOpen]);
  useEffect(() => {
    setDrawerOpen(false);
    setNotificationsOpen(false);
    setSidebarUserOpen(false);
    setTopUserOpen(false);
  }, [location.pathname]);

  const commands = useMemo(() => {
    const items = [
      ...pageCommands,
      ...workflows.map((item) => ({
        label: item.name,
        to: `/app/workflows/${item.id}`,
        group: "Workflows",
      })),
      ...templates.map((item) => ({ label: item.name, to: "/app/templates", group: "Templates" })),
    ];
    return items.filter((item) => item.label.toLowerCase().includes(query.toLowerCase()));
  }, [query, templates, workflows]);

  const go = (to: string) => {
    navigate(to);
    setPaletteOpen(false);
    setQuery("");
  };
  const logout = () => {
    signOut();
    navigate("/login");
  };

  return (
    <div className={`product-shell ${collapsed ? "sidebar-collapsed" : ""}`}>
      <DocumentMetadata />
      {drawerOpen && (
        <button
          className="product-drawer-backdrop"
          aria-label="Close navigation"
          onClick={() => setDrawerOpen(false)}
        />
      )}
      <aside className={`product-sidebar ${drawerOpen ? "drawer-open" : ""}`}>
        <div className="product-sidebar-head">
          <Link to="/" className="product-logo" aria-label="FlowForge home">
            <span className="bolt">ϟ</span>
            <strong>FlowForge</strong>
          </Link>
          <button
            className="product-sidebar-close"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={18} />
          </button>
        </div>
        <nav aria-label="Application navigation">
          {navigation.map(({ label, to, icon: Icon, end, phase }) => (
            <NavLink key={to} to={to} end={end} title={collapsed ? label : undefined}>
              {({ isActive }) => (
                <span className={isActive ? "active" : ""}>
                  <Icon size={17} />
                  <b>{label}</b>
                  {phase && <small>Phase 3</small>}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="product-sidebar-bottom">
          <a href="/docs" target="_blank" rel="noreferrer">
            <BookOpen size={16} />
            <b>Docs</b>
            <ChevronRight size={13} />
          </a>
          <Link to="/contact">
            <CircleHelp size={16} />
            <b>Help</b>
          </Link>
          <div className="product-user-wrap">
            <button
              className="product-user-card"
              onClick={() => setSidebarUserOpen(!sidebarUserOpen)}
              aria-expanded={sidebarUserOpen}
            >
              <span>
                {user?.avatarUrl ? (
                  <img src={user.avatarUrl} alt={user.name} />
                ) : (
                  (user?.initials ?? "?")
                )}
              </span>
              <b>
                {user?.name ?? "User"}
                <small>{user?.email ?? ""}</small>
              </b>
              <ChevronDown size={14} />
            </button>
            {sidebarUserOpen && (
              <div className="product-user-menu">
                <Link to="/app/settings">
                  <Settings size={14} />
                  Settings
                </Link>
                <button onClick={logout}>Sign out</button>
              </div>
            )}
          </div>
        </div>
        <button
          className="product-collapse"
          onClick={() => setCollapsed(!collapsed)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight /> : <ChevronLeft />}
        </button>
      </aside>
      <div className="product-main">
        <header className="product-topbar">
          <div className="product-topbar-left">
            <button
              className="product-mobile-menu"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={19} />
            </button>
            <div className="product-breadcrumb">
              <Link to="/app">App</Link>
              {breadcrumb(location.pathname).map((item) => (
                <span key={item}>
                  <ChevronRight size={12} />
                  {item}
                </span>
              ))}
            </div>
          </div>
          <button className="product-search-trigger" onClick={() => setPaletteOpen(true)}>
            <Search size={15} />
            <span>Search anything…</span>
            <kbd>⌘ K</kbd>
          </button>
          <div className="product-top-actions">
            <Link className="product-button product-button-primary" to="/app/workflows/new">
              <Plus size={15} />
              <span>New workflow</span>
            </Link>
            <div className="product-popover-wrap">
              <button
                className="product-icon-button"
                onClick={() => setNotificationsOpen(!notificationsOpen)}
                aria-label="Notifications"
                aria-expanded={notificationsOpen}
              >
                <Bell size={17} />
                {user?.id === "usr_demo" && <i />}
              </button>
              {notificationsOpen && (
                <div className="product-popover notification-popover">
                  <strong>Notifications</strong>
                  {user?.id === "usr_demo" ? (
                    <>
                      <div>
                        <span className="status-success" />
                        Weekly digest completed<small>Sample data · 12 min ago</small>
                      </div>
                      <div>
                        <span className="status-failed" />
                        API step needs attention<small>Sample data · 28 min ago</small>
                      </div>
                    </>
                  ) : (
                    <div>
                      <small>No notifications yet. Run a workflow to see activity here.</small>
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="product-popover-wrap">
              <button
                className="product-top-avatar"
                onClick={() => setTopUserOpen(!topUserOpen)}
                aria-label="Open user menu"
                aria-expanded={topUserOpen}
              >
                {user?.avatarUrl ? (
                  <img src={user.avatarUrl} alt={user.name} />
                ) : (
                  (user?.initials ?? "?")
                )}
              </button>
              {topUserOpen && (
                <div className="product-top-user-menu">
                  <Link to="/app/settings">
                    <Settings size={14} />
                    Settings
                  </Link>
                  <button onClick={logout}>Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <div
          className={`product-content ${location.pathname.startsWith("/app/workflows/") ? "builder-content" : ""}`}
        >
          <Outlet />
        </div>
      </div>
      {paletteOpen && (
        <div
          className="command-backdrop"
          onMouseDown={(event) => event.target === event.currentTarget && setPaletteOpen(false)}
        >
          <div
            className="command-palette"
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
          >
            <div>
              <Search size={17} />
              <input
                ref={paletteInput}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search workflows, templates, and pages…"
              />
              <kbd>Esc</kbd>
            </div>
            <ul>
              {commands.length ? (
                commands.map((item) => (
                  <li key={`${item.group}-${item.label}`}>
                    <button onClick={() => go(item.to)}>
                      <span>
                        {item.label}
                        <small>{item.group}</small>
                      </span>
                      <ArrowMark />
                    </button>
                  </li>
                ))
              ) : (
                <li className="command-empty">No matching sample data.</li>
              )}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function ArrowMark() {
  return <span aria-hidden="true">↗</span>;
}
