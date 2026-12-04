import { getActiveUserId, mockDelay } from "./client";
import { getExecutions } from "./executions";
import { analyticsSample } from "./mock-data";
import { getWorkflows } from "./workflows";
import type { Analytics, Execution, Workflow } from "./types";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function emptyAnalytics(): Analytics {
  return {
    successRate: 0,
    averageLatencyMs: 0,
    failuresThisWeek: 0,
    totalRuns: 0,
    resourceUsage: 0,
    dailyRuns: DAYS.map((day) => ({ day, success: 0, failed: 0 })),
    latencyTrend: DAYS.map((day) => ({ day, latencyMs: 0 })),
    workflowFailures: [],
    topFailingNodes: [],
    failurePatterns: [],
    failureRows: [],
    suggestions: [],
  };
}

function buildUserAnalytics(workflows: Workflow[], executions: Execution[]): Analytics {
  if (!executions.length) return emptyAnalytics();

  const totalRuns = executions.length;
  const failedExecutions = executions.filter((item) => item.status === "failed");
  const failuresThisWeek = failedExecutions.length;
  const successRate = Number((((totalRuns - failuresThisWeek) / totalRuns) * 100).toFixed(1));
  const averageLatencyMs = Math.round(
    executions.reduce((sum, item) => sum + item.durationMs, 0) / totalRuns,
  );

  const dayMap = new Map(DAYS.map((day) => [day, { success: 0, failed: 0, latencies: [] as number[] }]));
  executions.forEach((execution) => {
    const jsDay = new Date(execution.startedAt).getDay();
    const label = DAYS[(jsDay + 6) % 7] ?? "Mon";
    const bucket = dayMap.get(label)!;
    if (execution.status === "failed") bucket.failed += 1;
    else bucket.success += 1;
    bucket.latencies.push(execution.durationMs);
  });

  const dailyRuns = DAYS.map((day) => ({
    day,
    success: dayMap.get(day)!.success,
    failed: dayMap.get(day)!.failed,
  }));
  const latencyTrend = DAYS.map((day) => {
    const list = dayMap.get(day)!.latencies;
    const avg = list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : 0;
    return { day, latencyMs: avg };
  });

  const workflowFailures = workflows.map((workflow) => {
    const runs = executions.filter((item) => item.workflowId === workflow.id);
    const failed = runs.filter((item) => item.status === "failed").length;
    return {
      workflowId: workflow.id,
      workflowName: workflow.name,
      runs: runs.length,
      failed,
      rate: runs.length ? Number(((failed / runs.length) * 100).toFixed(1)) : 0,
    };
  });

  return {
    successRate,
    averageLatencyMs,
    failuresThisWeek,
    totalRuns,
    resourceUsage: Math.min(96, Math.max(4, totalRuns * 4)),
    dailyRuns,
    latencyTrend,
    workflowFailures,
    topFailingNodes: [],
    failurePatterns: [],
    failureRows: [],
    suggestions: [],
  };
}

export async function getAnalytics(): Promise<Analytics> {
  if (getActiveUserId() === "usr_demo") {
    return mockDelay(structuredClone(analyticsSample));
  }
  const [workflows, executions] = await Promise.all([
    getWorkflows().catch(() => [] as Workflow[]),
    getExecutions().catch(() => [] as Execution[]),
  ]);
  return buildUserAnalytics(workflows, executions);
}
