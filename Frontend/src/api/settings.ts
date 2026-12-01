import { updateStoredPassword, verifyStoredPassword } from "./auth";
import {
  getActiveUser,
  getActiveUserId,
  mockDelay,
  mockFailure,
  readUserStorage,
  writeUserStorage,
} from "./client";

export type ApiKeyRecord = {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsed: string;
};

export type ConnectionRecord = {
  id: "slack" | "email" | "sheets" | "webhook";
  name: string;
  description: string;
  connected: boolean;
  detail: string;
};

export type SettingsSnapshot = {
  apiKeys: ApiKeyRecord[];
  connections: ConnectionRecord[];
  notifications: {
    failureAlerts: boolean;
    dailySummary: boolean;
  };
};

const demoApiKeys: ApiKeyRecord[] = [
  {
    id: "key_sample",
    name: "Development",
    prefix: "ff_test_••••••••91ad",
    createdAt: "Nov 18, 2026",
    lastUsed: "12 minutes ago",
  },
];

const defaultConnections = (email?: string, isDemo = false): ConnectionRecord[] => [
  {
    id: "slack",
    name: "Slack",
    description: "Send workflow messages and alerts to team channels.",
    connected: isDemo,
    detail: isDemo ? "Connected to #flowforge" : "Not connected",
  },
  {
    id: "email",
    name: "Email",
    description: "Deliver reports, reminders, and workflow notifications.",
    connected: isDemo,
    detail: isDemo ? (email ?? "alex@example.com") : "Not connected",
  },
  {
    id: "sheets",
    name: "Google Sheets",
    description: "Read and write rows from workflow steps.",
    connected: false,
    detail: "Not connected",
  },
  {
    id: "webhook",
    name: "Webhook URL",
    description: "Receive external events through a workspace endpoint.",
    connected: isDemo,
    detail: isDemo ? "hooks.flowforge.test/w/••••8ad2" : "Not connected",
  },
];

function loadSettings(): SettingsSnapshot {
  const isDemo = getActiveUserId() === "usr_demo";
  const email = getActiveUser()?.email;
  return readUserStorage<SettingsSnapshot>("settings", () => ({
    apiKeys: isDemo ? structuredClone(demoApiKeys) : [],
    connections: defaultConnections(email, isDemo),
    notifications: { failureAlerts: true, dailySummary: false },
  }));
}

function saveSettings(snapshot: SettingsSnapshot) {
  writeUserStorage("settings", snapshot);
}

export async function getSettings(): Promise<SettingsSnapshot> {
  return mockDelay(structuredClone(loadSettings()));
}

export async function createApiKey(
  name: string,
): Promise<{ record: ApiKeyRecord; secret: string }> {
  if (!name.trim()) return mockFailure("Give this API key a name.");
  const secret = `ff_live_${crypto.randomUUID().replace(/-/g, "")}`;
  const record: ApiKeyRecord = {
    id: `key_${Date.now()}`,
    name: name.trim(),
    prefix: `${secret.slice(0, 12)}••••••••${secret.slice(-4)}`,
    createdAt: "Just now",
    lastUsed: "Never",
  };
  const snapshot = loadSettings();
  snapshot.apiKeys.unshift(record);
  saveSettings(snapshot);
  return mockDelay({ record: structuredClone(record), secret });
}

export async function revokeApiKey(id: string): Promise<void> {
  const snapshot = loadSettings();
  const index = snapshot.apiKeys.findIndex((key) => key.id === id);
  if (index < 0) return mockFailure("API key not found.");
  snapshot.apiKeys.splice(index, 1);
  saveSettings(snapshot);
  return mockDelay(undefined);
}

export async function setConnection(
  id: ConnectionRecord["id"],
  connected: boolean,
): Promise<ConnectionRecord> {
  const snapshot = loadSettings();
  const connection = snapshot.connections.find((item) => item.id === id);
  if (!connection) return mockFailure("Connection not found.");
  connection.connected = connected;
  connection.detail = connected ? "Connected · Local session" : "Not connected";
  saveSettings(snapshot);
  return mockDelay(structuredClone(connection));
}

export async function saveNotifications(next: SettingsSnapshot["notifications"]) {
  const snapshot = loadSettings();
  snapshot.notifications = { ...next };
  saveSettings(snapshot);
  return mockDelay({ ...snapshot.notifications });
}

export async function saveProfile(_name: string, _email: string): Promise<void> {
  return mockDelay(undefined);
}

export async function changePassword(current: string, next: string): Promise<void> {
  const result = updateStoredPassword(getActiveUserId(), current, next);
  if (!result.ok) {
    return mockFailure(result.error ?? "Current password is incorrect.");
  }
  return mockDelay(undefined);
}

export async function deleteAccount(password: string): Promise<void> {
  if (!password) {
    return mockFailure("Enter your password to confirm.");
  }
  if (!verifyStoredPassword(getActiveUserId(), password)) {
    return mockFailure("Incorrect password. Please try again.");
  }
  return mockDelay(undefined);
}
