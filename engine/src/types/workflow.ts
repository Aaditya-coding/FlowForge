export type WorkflowStatus = "draft" | "active" | "paused";

export type WorkflowNodeType = "trigger" | "action" | "condition" | "api" | "agent";

export interface NodePosition {
  x: number;
  y: number;
}

export interface WorkflowNode {
  id: string;
  type: WorkflowNodeType;
  label: string;
  position: NodePosition;
  config: Record<string, unknown>;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
  condition?: string;
}

export interface WorkflowDefinition {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  status: WorkflowStatus;
  trigger: string;
  schedule?: string;
  errorHandling?: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  updatedAt?: string;
}

export type WorkflowValidationIssueCode =
  | "MISSING_TRIGGER"
  | "DUPLICATE_NODE_ID"
  | "INVALID_NODE"
  | "INVALID_EDGE_ENDPOINT"
  | "SELF_LOOP"
  | "ORPHAN_NODE"
  | "CYCLE_DETECTED"
  | "MISSING_NODE_CONFIG";

export interface WorkflowValidationIssue {
  code: WorkflowValidationIssueCode;
  message: string;
  nodeId?: string;
  edgeId?: string;
}

export interface WorkflowValidationResult {
  valid: boolean;
  issues: WorkflowValidationIssue[];
  executionOrder: string[];
}
