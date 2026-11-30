import { mockDelay, mockFailure } from "./client";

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

const apiKeys: ApiKeyRecord[] = [
  {
    id: "key_sample",
    name: "Development",
    prefix: "ff_test_••••••••91ad",
    createdAt: "Nov 18, 2026",
    lastUsed: "12 minutes ago",
  },
];

const connections: ConnectionRecord[] = [
  {
    id: "slack",
    name: "Slack",
    description: "Send workflow messages and alerts to team channels.",
    connected: true,
    detail: "Connected to #flowforge",
  },
  {
    id: "email",
    name: "Email",
    description: "Deliver reports, reminders, and workflow notifications.",
    connected: true,
    detail: "alex@example.com",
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
    connected: true,
    detail: "hooks.flowforge.test/w/••••8ad2",
  },
];

let notifications = { failureAlerts: true, dailySummary: false };

export async function getSettings(): Promise<SettingsSnapshot> {
  return mockDelay({
    apiKeys: structuredClone(apiKeys),
    connections: structuredClone(connections),
    notifications: { ...notifications },
  });
}

export async function createApiKey(
  name: string,
): Promise<{ record: ApiKeyRecord; secret: string }> {
  if (!name.trim()) return mockFailure("Give this API key a name.");
  const secret = `ff_live_${crypto.randomUUID().replaceAll("-", "")}`;
  const record: ApiKeyRecord = {
    id: `key_${Date.now()}`,
    name: name.trim(),
    prefix: `${secret.slice(0, 12)}••••••••${secret.slice(-4)}`,
    createdAt: "Just now",
    lastUsed: "Never",
  };
  apiKeys.unshift(record);
  return mockDelay({ record: structuredClone(record), secret });
}

export async function revokeApiKey(id: string): Promise<void> {
  const index = apiKeys.findIndex((key) => key.id === id);
  if (index < 0) return mockFailure("API key not found.");
  apiKeys.splice(index, 1);
  return mockDelay(undefined);
}

export async function setConnection(
  id: ConnectionRecord["id"],
  connected: boolean,
): Promise<ConnectionRecord> {
  const connection = connections.find((item) => item.id === id);
  if (!connection) return mockFailure("Connection not found.");
  connection.connected = connected;
  connection.detail = connected ? "Connected · Sample" : "Not connected";
  return mockDelay(structuredClone(connection));
}

export async function saveNotifications(next: SettingsSnapshot["notifications"]) {
  notifications = { ...next };
  return mockDelay({ ...notifications });
}

export async function saveProfile(_name: string, _email: string): Promise<void> {
  return mockDelay(undefined);
}

export async function changePassword(_current: string, _next: string): Promise<void> {
  return mockDelay(undefined);
}

export async function deleteAccount(): Promise<void> {
  return mockDelay(undefined);
}
