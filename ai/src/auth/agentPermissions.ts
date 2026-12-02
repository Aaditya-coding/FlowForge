import { z } from 'zod';

export const UserAgentScopeSchema = z.object({
  userId: z.string().min(1, 'userId is required'),
  allowedWorkflowIds: z.array(z.string().min(1)),
  allowedTools: z.array(z.string().min(1)),
  rateLimitPerMinute: z.number().int().positive().default(30),
});

export type UserAgentScope = z.infer<typeof UserAgentScopeSchema>;

/**
 * Builds a default least-privilege scope for an authenticated user.
 */
export function createDefaultUserAgentScope(
  userId: string,
  allowedWorkflowIds: string[] = [],
  allowedTools: string[] = ['llm_prompt', 'code_transform']
): UserAgentScope {
  return UserAgentScopeSchema.parse({
    userId,
    allowedWorkflowIds,
    allowedTools,
    rateLimitPerMinute: 30,
  });
}

/**
 * Checks whether the user's AI agent is permitted to read or modify a workflow.
 */
export function canAccessWorkflow(scope: UserAgentScope, workflowId: string): boolean {
  return scope.allowedWorkflowIds.includes(workflowId);
}

/**
 * Checks whether the user's AI agent is permitted to invoke a specific tool/node type.
 */
export function canUseTool(scope: UserAgentScope, toolName: string): boolean {
  return scope.allowedTools.includes(toolName);
}