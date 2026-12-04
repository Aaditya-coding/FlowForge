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

export type HttpKeyValueRow = {
  key: string;
  value: string;
  enabled?: boolean;
};

export type HttpAuthConfig = {
  type: "none" | "bearer" | "api_key" | "basic";
  token?: string;
  headerName?: string;
  apiKeyLocation?: "header" | "query";
  queryParamName?: string;
  username?: string;
  password?: string;
};

export type ConditionRuleNode = {
  id?: string;
  field?: string;
  operator?: string;
  value?: string;
  expression?: string;
};

export type ConditionRuleGroup = {
  combinator: "and" | "or";
  rules: Array<ConditionRuleNode | ConditionRuleGroup>;
};

export type SwitchCaseRoute = {
  id: string;
  label: string;
  handle: string;
  field: string;
  operator: string;
  value: string;
  expression?: string;
};

export type RetryPolicyConfig = {
  maxRetries?: number;
  maxAttempts?: number;
  backoffStrategy?: "exponential" | "fixed" | "none";
  backoff?: string;
  retryDelayMs?: number;
  retryOnErrors?: string;
  retryOnFailure?: boolean;
};

export type WebhookEventRecord = {
  id: string;
  receivedAt: string;
  method: string;
  statusCode: number;
  executionId?: string;
  payload: unknown;
};

export type ApiConnectionTestResult = {
  ok: boolean;
  status: number;
  durationMs: number;
  data: unknown;
  viaConnector?: boolean;
  error?: string;
};

export type LiveExecutionEvent = {
  event: string;
  executionId: string;
  workflowId: string;
  nodeId?: string;
  timestamp: string;
  attempt?: number;
  maxAttempts?: number;
  durationMs?: number;
  status?: ExecutionStatus;
  input?: unknown;
  output?: unknown;
  error?: string;
};

export type TemplateRecommendation = {
  templateId: string;
  name: string;
  score: number;
  reason: string;
  source: "gemini" | "heuristic";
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
  definition?: { nodes: Node[]; edges: Edge[] };
  isPublic?: boolean;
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
