export type WorkflowStatus = "draft" | "active" | "paused";
export type NodeType = "trigger" | "action" | "condition" | "api" | "agent";

export type Position = { x: number; y: number };

export type Node = {
  id: string;
  type: NodeType;
  label: string;
  position: Position;
  config: Record<string, unknown>;
};

export type Edge = {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
  condition?: string;
};

export type Workflow = {
  id: string;
  name: string;
  description?: string;
  schedule?: string;
  errorHandling?: string;
  userId?: string;
  status: WorkflowStatus;
  nodes: Node[];
  edges: Edge[];
  trigger: string;
  updatedAt: string;
};

export type ExecutionStatus = "success" | "failed" | "running" | "retrying" | "skipped";

export type ExecutionStep = {
  id?: string;
  nodeId: string;
  status: ExecutionStatus;
  startedAt: string;
  completedAt?: string | null;
  durationMs: number;
  duration?: number;
  input: unknown;
  output: unknown;
  error?: string;
  retryCount: number;
};

export type Execution = {
  id: string;
  executionId?: string;
  workflowId: string;
  status: ExecutionStatus;
  triggerType?: string;
  triggerPayload?: unknown;
  output?: unknown;
  error?: string;
  startedAt: string;
  completedAt?: string | null;
  durationMs: number;
  steps: ExecutionStep[];
};

export type RegistryFieldSchema = {
  type: string;
  label: string;
  required?: boolean;
  enum?: string[];
  default?: unknown;
};

export type RegistryEntry = {
  type: string;
  nodeType: NodeType;
  label: string;
  description: string;
  configSchema: Record<string, RegistryFieldSchema>;
};

export type RegistrySnapshot = {
  triggers: RegistryEntry[];
  actions: RegistryEntry[];
  conditionOperators: string[];
};

export type Template = {
  id: string;
  name: string;
  description: string;
  category: string;
  phase: 1 | 2 | 3;
  nodeCount: number;
  tags: string[];
  trigger: string;
  steps: { label: string; type: NodeType }[];
  connections: string[];
};

export type Analytics = {
  successRate: number;
  averageLatencyMs: number;
  failuresThisWeek: number;
  totalRuns: number;
  resourceUsage: number;
  dailyRuns: { day: string; success: number; failed: number }[];
  latencyTrend: { day: string; latencyMs: number }[];
  workflowFailures: {
    workflowId: string;
    workflowName: string;
    runs: number;
    failed: number;
    rate: number;
  }[];
  topFailingNodes: {
    workflowId: string;
    nodeId: string;
    label: string;
    count: number;
  }[];
  failurePatterns: { label: string; count: number; suggestion: string }[];
  failureRows: {
    id: string;
    errorType: string;
    count: number;
    workflowIds: string[];
    lastSeen: string;
    executionId: string;
  }[];
  suggestions: {
    id: string;
    title: string;
    description: string;
    workflowId: string;
    kind: "retry" | "latency" | "cache";
  }[];
};

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  initials: string;
};

export type AuthResult = { token: string; user: AuthUser };
