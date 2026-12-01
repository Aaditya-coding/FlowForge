import { useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import {
  AlertTriangle,
  Bell,
  Camera,
  Check,
  ChevronRight,
  CircleUserRound,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  LockKeyhole,
  LogOut,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Sheet,
  ShieldAlert,
  Trash2,
  Unplug,
  Webhook,
  X,
} from "lucide-react";
import { Link, useNavigate } from "react-router";
import {
  changePassword,
  createApiKey,
  deleteAccount,
  getSettings,
  revokeApiKey,
  saveNotifications,
  saveProfile,
  setConnection,
  type ApiKeyRecord,
  type ConnectionRecord,
} from "../api/settings";
import { AppPageHeader, ErrorState, LoadingState } from "./components";
import { useAuth } from "./AuthContext";
import { useApi } from "./useApi";

type SettingsTab = "profile" | "keys" | "connections" | "notifications" | "danger";

const tabs: { id: SettingsTab; label: string; icon: typeof CircleUserRound }[] = [
  { id: "profile", label: "Profile", icon: CircleUserRound },
  { id: "keys", label: "API keys", icon: KeyRound },
  { id: "connections", label: "Connections", icon: Link2 },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "danger", label: "Delete account", icon: ShieldAlert },
];

const connectionIcons: Record<ConnectionRecord["id"], typeof Mail> = {
  slack: MessageSquare,
  email: Mail,
  sheets: Sheet,
  webhook: Webhook,
};

export function SettingsPage() {
  const [tab, setTab] = useState<SettingsTab>("profile");
  const [toast, setToast] = useState("");
  const settings = useApi(getSettings, []);
  return (
    <>
      <AppPageHeader
        eyebrow="Workspace preferences"
        title="Settings"
        description="Manage your profile, developer access, connections, and workspace preferences."
        action={<SignOutButton />}
      />
      {settings.loading ? (
        <LoadingState label="Loading workspace settings…" />
      ) : settings.error ? (
        <ErrorState message={settings.error} retry={settings.reload} />
      ) : settings.data ? (
        <div className="settings-shell">
          <aside className="settings-tabs" aria-label="Settings sections">
            {tabs.map(({ id, label, icon: Icon }) => (
              <button className={tab === id ? "active" : ""} onClick={() => setTab(id)} key={id}>
                <Icon />
                <span>{label}</span>
                <ChevronRight />
              </button>
            ))}
          </aside>
          <main className="settings-panel">
            {tab === "profile" && <ProfileSettings notify={setToast} />}
            {tab === "keys" && (
              <ApiKeySettings initialKeys={settings.data.apiKeys} notify={setToast} />
            )}
            {tab === "connections" && (
              <ConnectionSettings
                initialConnections={settings.data.connections}
                notify={setToast}
              />
            )}
            {tab === "notifications" && (
              <NotificationSettings initial={settings.data.notifications} notify={setToast} />
            )}
            {tab === "danger" && <DangerSettings />}
          </main>
        </div>
      ) : null}
      <footer className="settings-legal">
        <span>FlowForge prototype settings · Sample data</span>
        <div>
          <Link to="/legal/privacy">Privacy</Link>
          <Link to="/legal/terms">Terms</Link>
        </div>
      </footer>
      {toast && (
        <div className="workflow-toast settings-toast" role="status">
          <span>
            <Check />
            {toast}
          </span>
          <button onClick={() => setToast("")} aria-label="Dismiss notification">
            <X />
          </button>
        </div>
      )}
    </>
  );
}

function SignOutButton() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  return (
    <button
      className="product-button product-button-secondary"
      onClick={() => {
        signOut();
        navigate("/login");
      }}
    >
      <LogOut size={14} />
      Sign out
    </button>
  );
}

async function readAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file (PNG, JPG, WebP, or GIF).");
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not read that image file."));
      img.src = objectUrl;
    });
    const size = 240;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not process that image.");
    const minSide = Math.min(image.naturalWidth, image.naturalHeight);
    const sx = Math.max(0, (image.naturalWidth - minSide) / 2);
    const sy = Math.max(0, (image.naturalHeight - minSide) / 2);
    ctx.drawImage(image, sx, sy, minSide, minSide, 0, 0, size, size);
    const webp = canvas.toDataURL("image/webp", 0.88);
    return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.88);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function ProfileSettings({ notify }: { notify: (message: string) => void }) {
  const { user, updateProfile } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(user?.avatarUrl);
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" });
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    next: false,
    confirm: false,
  });
  const initials = useMemo(
    () =>
      name
        .split(/\s+/)
        .filter(Boolean)
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase(),
    [name],
  );
  const handleAvatarChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPhotoBusy(true);
    try {
      const dataUrl = await readAvatarFile(file);
      setAvatarUrl(dataUrl);
      updateProfile(name, email, dataUrl);
      notify("Profile photo updated.");
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : "Could not upload that photo.");
    } finally {
      setPhotoBusy(false);
    }
  };
  const removeAvatar = () => {
    setAvatarUrl(undefined);
    updateProfile(name, email, null);
    notify("Profile photo removed.");
  };
  const saveProfileForm = async (event: FormEvent) => {
    event.preventDefault();
    await saveProfile(name, email);
    updateProfile(name, email, avatarUrl ?? null);
    notify("Profile changes saved.");
  };
  const updatePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (!passwords.current || passwords.next.length < 8)
      return notify("Enter your current password and a new password with at least 8 characters.");
    if (passwords.next !== passwords.confirm) return notify("The new passwords do not match.");
    try {
      await changePassword(passwords.current, passwords.next);
      setPasswords({ current: "", next: "", confirm: "" });
      notify("Password updated in this local session.");
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : "Could not update password.");
    }
  };
  return (
    <div className="settings-section">
      <SettingsHeading
        title="Profile"
        description="Your personal details and sign-in credentials."
      />
      <form className="settings-card profile-settings-card" onSubmit={saveProfileForm}>
        <div className="settings-avatar-row">
          <span>
            {avatarUrl ? (
              <img src={avatarUrl} alt={name || "Profile photo"} />
            ) : (
              initials || "?"
            )}
          </span>
          <div>
            <strong>Profile photo</strong>
            <p>Upload a photo or use your display name initials ({initials || "?"}).</p>
          </div>
          <div className="settings-avatar-actions">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(event) => void handleAvatarChange(event)}
              aria-label="Upload profile photo"
            />
            <button
              type="button"
              className="product-button product-button-secondary"
              disabled={photoBusy}
              onClick={() => fileInputRef.current?.click()}
            >
              <Camera size={14} />
              {photoBusy ? "Uploading…" : avatarUrl ? "Change photo" : "Upload photo"}
            </button>
            {avatarUrl && (
              <button
                type="button"
                className="product-button product-button-secondary"
                onClick={removeAvatar}
              >
                <Trash2 size={14} />
                Remove
              </button>
            )}
          </div>
        </div>
        <div className="settings-two-fields">
          <SettingsField label="Full name">
            <input value={name} onChange={(event) => setName(event.target.value)} />
          </SettingsField>
          <SettingsField label="Email address">
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </SettingsField>
        </div>
        <div className="settings-card-actions">
          <button className="product-button product-button-primary">Save profile</button>
        </div>
      </form>
      <form className="settings-card password-settings-card" onSubmit={updatePassword}>
        <header>
          <span>
            <LockKeyhole />
          </span>
          <div>
            <h3 className="display">Change password</h3>
            <p>Use at least eight characters for this password form.</p>
          </div>
        </header>
        <SettingsField label="Current password">
          <div className="settings-password-input">
            <input
              type={showPasswords.current ? "text" : "password"}
              value={passwords.current}
              onChange={(event) => setPasswords({ ...passwords, current: event.target.value })}
            />
            <button
              type="button"
              onClick={() =>
                setShowPasswords((prev) => ({ ...prev, current: !prev.current }))
              }
              aria-label={showPasswords.current ? "Hide current password" : "Show current password"}
            >
              {showPasswords.current ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </SettingsField>
        <div className="settings-two-fields">
          <SettingsField label="New password">
            <div className="settings-password-input">
              <input
                type={showPasswords.next ? "text" : "password"}
                value={passwords.next}
                onChange={(event) => setPasswords({ ...passwords, next: event.target.value })}
              />
              <button
                type="button"
                onClick={() => setShowPasswords((prev) => ({ ...prev, next: !prev.next }))}
                aria-label={showPasswords.next ? "Hide new password" : "Show new password"}
              >
                {showPasswords.next ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </SettingsField>
          <SettingsField label="Confirm new password">
            <div className="settings-password-input">
              <input
                type={showPasswords.confirm ? "text" : "password"}
                value={passwords.confirm}
                onChange={(event) => setPasswords({ ...passwords, confirm: event.target.value })}
              />
              <button
                type="button"
                onClick={() =>
                  setShowPasswords((prev) => ({ ...prev, confirm: !prev.confirm }))
                }
                aria-label={
                  showPasswords.confirm
                    ? "Hide confirm new password"
                    : "Show confirm new password"
                }
              >
                {showPasswords.confirm ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </SettingsField>
        </div>
        <div className="settings-card-actions">
          <button className="product-button product-button-secondary">Update password</button>
        </div>
      </form>
    </div>
  );
}

function ApiKeySettings({
  initialKeys,
  notify,
}: {
  initialKeys: ApiKeyRecord[];
  notify: (message: string) => void;
}) {
  const [keys, setKeys] = useState(initialKeys);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [revealed, setRevealed] = useState<{ key: ApiKeyRecord; secret: string } | null>(null);
  const createKey = async () => {
    if (!name.trim()) return;
    const created = await createApiKey(name);
    setKeys((current) => [created.record, ...current]);
    setCreateOpen(false);
    setName("");
    setRevealed({ key: created.record, secret: created.secret });
  };
  const revoke = async (key: ApiKeyRecord) => {
    await revokeApiKey(key.id);
    setKeys((current) => current.filter((item) => item.id !== key.id));
    notify(`${key.name} key revoked.`);
  };
  return (
    <div className="settings-section">
      <SettingsHeading
        title="API keys"
        description="Create credentials for scripts and external integrations."
        action={
          <Link className="settings-doc-link" to="/docs/api-reference">
            API reference <ExternalLink />
          </Link>
        }
      />
      <div className="settings-callout">
        <KeyRound />
        <p>
          <strong>Keys are shown once.</strong> Store new credentials securely. These sample keys do
          not authenticate real requests.
        </p>
      </div>
      <section className="settings-card api-keys-card">
        <header>
          <div>
            <h3 className="display">Workspace keys</h3>
            <p>
              {keys.length} active sample key{keys.length === 1 ? "" : "s"}
            </p>
          </div>
          <button
            className="product-button product-button-primary"
            onClick={() => setCreateOpen(true)}
          >
            <Plus />
            Create key
          </button>
        </header>
        {keys.length ? (
          <div className="api-key-list">
            {keys.map((key) => (
              <article key={key.id}>
                <span>
                  <KeyRound />
                </span>
                <div>
                  <strong>{key.name}</strong>
                  <code>{key.prefix}</code>
                </div>
                <dl>
                  <div>
                    <dt>Created</dt>
                    <dd>{key.createdAt}</dd>
                  </div>
                  <div>
                    <dt>Last used</dt>
                    <dd>{key.lastUsed}</dd>
                  </div>
                </dl>
                <button onClick={() => void revoke(key)}>
                  <Trash2 />
                  Revoke
                </button>
              </article>
            ))}
          </div>
        ) : (
          <div className="settings-inline-empty">
            <KeyRound />
            <p>No API keys remain. Create one when you need developer access.</p>
          </div>
        )}
      </section>
      {createOpen && (
        <SettingsDialog title="Create API key" close={() => setCreateOpen(false)}>
          <p>Name the key so you can identify where it is used.</p>
          <SettingsField label="Key name">
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Production integration"
            />
          </SettingsField>
          <div className="settings-dialog-actions">
            <button
              className="product-button product-button-secondary"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </button>
            <button
              className="product-button product-button-primary"
              onClick={() => void createKey()}
              disabled={!name.trim()}
            >
              Create key
            </button>
          </div>
        </SettingsDialog>
      )}
      {revealed && (
        <SettingsDialog title="Copy your API key" close={() => setRevealed(null)}>
          <div className="api-key-reveal-warning">
            <AlertTriangle />
            <p>You will not be able to see this key again after closing this dialog.</p>
          </div>
          <code className="api-key-secret">{revealed.secret}</code>
          <div className="settings-dialog-actions">
            <button
              className="product-button product-button-primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(revealed.secret);
                  notify("API key copied.");
                } catch {
                  notify("Copy the key manually before closing.");
                }
              }}
            >
              <Copy />
              Copy key
            </button>
            <button
              className="product-button product-button-secondary"
              onClick={() => setRevealed(null)}
            >
              I saved it
            </button>
          </div>
        </SettingsDialog>
      )}
    </div>
  );
}

function ConnectionSettings({
  initialConnections,
  notify,
}: {
  initialConnections: ConnectionRecord[];
  notify: (message: string) => void;
}) {
  const [connections, setConnections] = useState(initialConnections);
  const toggle = async (id: ConnectionRecord["id"]) => {
    const connection = connections.find((item) => item.id === id);
    if (!connection) return;
    const updated = await setConnection(id, !connection.connected);
    setConnections((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    notify(
      `${connection.name} ${connection.connected ? "disconnected" : "connected"} in this UI demo.`,
    );
  };
  return (
    <div className="settings-section">
      <SettingsHeading
        title="Connections"
        description="Connect the services your workflows read from and write to."
      />
      <div className="settings-callout">
        <Link2 />
        <p>
          <strong>Front-end demonstration.</strong> Connect and disconnect actions update this
          browser view only.
        </p>
      </div>
      <section className="connection-list">
        {connections.map(({ id, name, description, connected, detail }) => {
          const Icon = connectionIcons[id];
          return (
            <article className="settings-card" key={id}>
              <span>
                <Icon />
              </span>
              <div>
                <h3>{name}</h3>
                <p>{description}</p>
                <small className={connected ? "connected" : ""}>
                  <i />
                  {detail}
                </small>
              </div>
              <button
                className={`product-button ${connected ? "product-button-secondary" : "product-button-primary"}`}
                onClick={() => void toggle(id)}
              >
                {connected ? (
                  <>
                    <Unplug />
                    Disconnect
                  </>
                ) : (
                  <>
                    <Link2 />
                    Connect
                  </>
                )}
              </button>
            </article>
          );
        })}
      </section>
    </div>
  );
}

function NotificationSettings({
  initial,
  notify,
}: {
  initial: { failureAlerts: boolean; dailySummary: boolean };
  notify: (message: string) => void;
}) {
  const [failure, setFailure] = useState(initial.failureAlerts);
  const [summary, setSummary] = useState(initial.dailySummary);
  return (
    <div className="settings-section">
      <SettingsHeading
        title="Notifications"
        description="Choose when FlowForge should send email updates."
      />
      <section className="settings-card notification-settings">
        <NotificationToggle
          icon={AlertTriangle}
          title="Execution failure alerts"
          description="Send an email whenever a workflow run fails."
          checked={failure}
          onChange={setFailure}
        />
        <NotificationToggle
          icon={RefreshCw}
          title="Daily activity summary"
          description="Receive a daily overview of runs, failures, and trends."
          checked={summary}
          onChange={setSummary}
        />
        <div className="settings-card-actions">
          <button
            className="product-button product-button-primary"
            onClick={async () => {
              await saveNotifications({ failureAlerts: failure, dailySummary: summary });
              notify("Notification preferences saved.");
            }}
          >
            Save preferences
          </button>
        </div>
      </section>
    </div>
  );
}

function DangerSettings() {
  const { deleteCurrentAccount } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const handleDelete = async (event: FormEvent) => {
    event.preventDefault();
    if (!password) return;
    setBusy(true);
    setError("");
    try {
      await deleteAccount(password);
      deleteCurrentAccount();
      navigate("/login");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete account.");
      setBusy(false);
    }
  };
  return (
    <div className="settings-section">
      <SettingsHeading
        title="Delete account"
        description="Permanently remove your account and local workspace data."
      />
      <form className="settings-card danger-settings" onSubmit={(event) => void handleDelete(event)}>
        <header>
          <span>
            <ShieldAlert />
          </span>
          <div>
            <h3 className="display">Delete account</h3>
            <p>This action clears your local account data and session, then returns you to sign in.</p>
          </div>
        </header>
        <div className="danger-warning">
          <AlertTriangle />
          <p>
            Enter your <strong>password</strong> to confirm. This action cannot be undone.
          </p>
        </div>
        <SettingsField label="Password">
          <div className="settings-password-input">
            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (error) setError("");
              }}
              placeholder="Enter your password"
              autoComplete="current-password"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </SettingsField>
        {error && (
          <p className="product-inline-error" role="alert">
            {error}
          </p>
        )}
        <div className="settings-card-actions">
          <button
            type="submit"
            className="settings-danger-button"
            disabled={!password || busy}
          >
            <Trash2 />
            {busy ? "Deleting…" : "Delete account"}
          </button>
        </div>
      </form>
    </div>
  );
}

function SettingsHeading({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="settings-section-heading">
      <div>
        <h2 className="display">{title}</h2>
        <p>{description}</p>
      </div>
      {action}
    </header>
  );
}

function SettingsField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="settings-field">
      <span>{label}</span>
      {children}
    </div>
  );
}

function NotificationToggle({
  icon: Icon,
  title,
  description,
  checked,
  onChange,
}: {
  icon: typeof Bell;
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="notification-toggle-row">
      <span>
        <Icon />
      </span>
      <div>
        <strong>{title}</strong>
        <p>{description}</p>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <i />
    </label>
  );
}

function SettingsDialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="settings-dialog-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && close()}
    >
      <section className="settings-dialog" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <h2 className="display">{title}</h2>
          <button onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
