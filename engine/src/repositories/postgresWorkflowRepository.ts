import { Pool } from "pg";
import type { WorkflowRepository } from "../guards/ownershipGuard";
import type { WorkflowRecord } from "../types/authContext";
import type { WorkflowEdge, WorkflowNode, WorkflowStatus } from "../types/workflow";

export interface QueryResultRow {
  [column: string]: unknown;
}

export interface QueryExecutor {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[]
  ): Promise<{ rows: T[] }>;
}

interface WorkflowDbRow extends QueryResultRow {
  id: string;
  user_id: number | string;
  name: string;
  description?: string | null;
  status?: string | null;
  trigger_type?: string | null;
  schedule?: string | null;
  error_handling?: string | null;
  nodes?: unknown;
  edges?: unknown;
  updated_at?: string | Date | null;
}

const VALID_STATUSES = new Set<WorkflowStatus>(["draft", "active", "paused"]);

function normalizeStatus(status: unknown): WorkflowStatus {
  if (typeof status === "string" && VALID_STATUSES.has(status as WorkflowStatus)) {
    return status as WorkflowStatus;
  }
  return "draft";
}

function parseJsonArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) {
    return value as T[];
  }
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mapRowToWorkflowRecord(row: WorkflowDbRow): WorkflowRecord {
  return {
    id: String(row.id),
    ownerId: String(row.user_id),
    name: row.name,
    description: row.description ?? "",
    status: normalizeStatus(row.status),
    trigger: row.trigger_type ?? "Manual trigger",
    schedule: row.schedule ?? undefined,
    errorHandling: row.error_handling ?? undefined,
    nodes: parseJsonArray<WorkflowNode>(row.nodes),
    edges: parseJsonArray<WorkflowEdge>(row.edges),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
  };
}

export function createPgPool(
  databaseUrl = process.env.DATABASE_URL,
  useSsl = process.env.DB_SSL === "true"
): Pool {
  return new Pool({
    connectionString: databaseUrl,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  });
}

export class PostgresWorkflowRepository implements WorkflowRepository {
  private readonly db: QueryExecutor;
  private readonly ownsPool: boolean;

  constructor(db?: QueryExecutor) {
    if (db) {
      this.db = db;
      this.ownsPool = false;
    } else {
      this.db = createPgPool();
      this.ownsPool = true;
    }
  }

  async getWorkflowById(workflowId: string): Promise<WorkflowRecord | null> {
    if (!workflowId || !workflowId.trim()) {
      return null;
    }

    const result = await this.db.query<WorkflowDbRow>(
      `SELECT id, user_id, name, description, status, trigger_type, schedule, error_handling, nodes, edges, updated_at
       FROM workflows
       WHERE id::text = $1
       LIMIT 1`,
      [workflowId]
    );

    const row = result.rows[0];
    return row ? mapRowToWorkflowRecord(row) : null;
  }

  async listWorkflowsByOwner(ownerId: string): Promise<WorkflowRecord[]> {
    if (!ownerId || !ownerId.trim()) {
      return [];
    }

    const result = await this.db.query<WorkflowDbRow>(
      `SELECT id, user_id, name, description, status, trigger_type, schedule, error_handling, nodes, edges, updated_at
       FROM workflows
       WHERE user_id::text = $1
       ORDER BY updated_at DESC`,
      [ownerId]
    );

    return result.rows.map(mapRowToWorkflowRecord);
  }

  async close(): Promise<void> {
    if (this.ownsPool && this.db instanceof Pool) {
      await this.db.end();
    }
  }
}
