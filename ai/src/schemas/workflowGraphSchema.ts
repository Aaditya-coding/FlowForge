import { z } from 'zod';

/**
 * High-level React Flow custom node renderer categories on the canvas.
 */
export const NODE_TYPES = [
  'trigger',
  'agent',
  'action',
  'condition',
  'transform',
] as const;

export const NodeTypeSchema = z.enum(NODE_TYPES);
export type NodeType = z.infer<typeof NodeTypeSchema>;

/**
 * All 14 draggable node types available in the FlowForge Builder Palette.
 */
export const PALETTE_TYPES = [
  'manual_trigger',
  'webhook_trigger',
  'schedule_trigger',
  'ai_agent',
  'llm_prompt',
  'rag_retriever',
  'http_request',
  'database_query',
  'send_email',
  'slack_message',
  'if_condition',
  'switch_router',
  'loop_iterator',
  'code_transform',
] as const;

export const PaletteTypeSchema = z.enum(PALETTE_TYPES);
export type PaletteType = z.infer<typeof PaletteTypeSchema>;

/**
 * Configuration schema for `agent` nodes (used by Inspector UI & Gemini execution).
 */
export const AgentNodeConfigSchema = z.object({
  prompt: z.string().min(1, 'Agent prompt cannot be empty'),
  model: z.string().min(1).default('gemini-2.5-flash'),
  temperature: z.number().min(0).max(2).default(0.7),
  systemInstruction: z.string().optional(),
  maxTokens: z.number().int().positive().optional(),
});

export type AgentNodeConfig = z.infer<typeof AgentNodeConfigSchema>;

/**
 * React Flow 2D canvas coordinates.
 */
export const NodePositionSchema = z.object({
  x: z.number(),
  y: z.number(),
});

/**
 * Individual node payload stored inside PostgreSQL `workflows.nodes` (JSONB)
 * and rendered by React Flow.
 */
export const WorkflowNodeSchema = z
  .object({
    id: z.string().min(1, 'Node id is required'),
    type: NodeTypeSchema,
    position: NodePositionSchema,
    data: z.object({
      label: z.string().min(1, 'Node label is required'),
      paletteType: PaletteTypeSchema,
      config: z.record(z.unknown()).default({}),
    }),
  })
  .superRefine((node, ctx) => {
    // Enforce strict AgentNodeConfigSchema whenever a node is an `agent`
    if (node.type === 'agent' || node.data.paletteType === 'ai_agent') {
      const result = AgentNodeConfigSchema.safeParse(node.data.config);
      if (!result.success) {
        for (const issue of result.error.issues) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['data', 'config', ...issue.path],
            message: issue.message,
          });
        }
      }
    }
  });

export type WorkflowNode = z.infer<typeof WorkflowNodeSchema>;

/**
 * Directed connection between two nodes in React Flow (`workflows.edges` JSONB).
 */
export const WorkflowEdgeSchema = z.object({
  id: z.string().min(1, 'Edge id is required'),
  source: z.string().min(1, 'Source node id is required'),
  target: z.string().min(1, 'Target node id is required'),
  sourceHandle: z.string().nullable().optional(),
  targetHandle: z.string().nullable().optional(),
  label: z.string().optional(),
  animated: z.boolean().optional(),
});

export type WorkflowEdge = z.infer<typeof WorkflowEdgeSchema>;

/**
 * Complete validated FlowForge workflow graph contract.
 */
export const WorkflowGraphSchema = z
  .object({
    nodes: z.array(WorkflowNodeSchema),
    edges: z.array(WorkflowEdgeSchema),
  })
  .superRefine((graph, ctx) => {
    const nodeIds = new Set<string>();

    graph.nodes.forEach((node, index) => {
      if (nodeIds.has(node.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['nodes', index, 'id'],
          message: `Duplicate node id "${node.id}" found in graph`,
        });
      }
      nodeIds.add(node.id);
    });

    graph.edges.forEach((edge, index) => {
      if (!nodeIds.has(edge.source)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['edges', index, 'source'],
          message: `Edge "${edge.id}" references missing source node "${edge.source}"`,
        });
      }
      if (!nodeIds.has(edge.target)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['edges', index, 'target'],
          message: `Edge "${edge.id}" references missing target node "${edge.target}"`,
        });
      }
    });
  });

export type WorkflowGraph = z.infer<typeof WorkflowGraphSchema>;

/**
 * Helper to validate unknown JSON (e.g., from Gemini structured output or API requests).
 */
export function validateWorkflowGraph(input: unknown): WorkflowGraph {
  return WorkflowGraphSchema.parse(input);
}