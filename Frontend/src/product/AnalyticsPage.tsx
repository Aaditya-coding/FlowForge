import { useMemo, useState, type ReactNode } from "react";
import {
  Activity,
  ArrowRight,
  Bot,
  Clock3,
  Database,
  Gauge,
  Play,
  RefreshCw,
  Sparkles,
  Workflow as WorkflowIcon,
} from "lucide-react";
import { Link } from "react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getAnalytics } from "../api/analytics";
import { getWorkflows } from "../api/workflows";
import type { Analytics, Workflow } from "../api/types";
import {
  AppPageHeader,
  EmptyState,
  ErrorState,
  formatDate,
  formatDuration,
  LoadingState,
} from "./components";
import { useApi } from "./useApi";

type AnalyticsData = { analytics: Analytics; workflows: Workflow[] };

const chartTooltipStyle = {
  backgroundColor: "var(--card)",
  border: "1px solid var(--border)",
  borderRadius: 9,
  color: "var(--ink)",
  fontSize: 10,
};

export function AnalyticsPage() {
  const resource = useApi<AnalyticsData>(async () => {
    const [analytics, workflows] = await Promise.all([getAnalytics(), getWorkflows()]);
    return { analytics, workflows };
  }, []);
  const [range, setRange] = useState<"7" | "30" | "90">("7");
  const [workflowId, setWorkflowId] = useState("all");

  const view = useMemo(() => {
    if (!resource.data) return null;
    const { analytics } = resource.data;
    const workflowMetric = analytics.workflowFailures.find(
      (workflow) => workflow.workflowId === workflowId,
    );
    const rangeFactor = range === "7" ? 1 : range === "30" ? 3.6 : 9.8;
    const workflowFactor =
      workflowId === "all"
        ? 1
        : (workflowMetric?.runs ?? analytics.totalRuns / 3) / analytics.totalRuns;
    const factor = rangeFactor * workflowFactor;
    const runs = analytics.dailyRuns.map((day) => ({
      ...day,
      success: Math.max(0, Math.round(day.success * factor)),
      failed: Math.max(0, Math.round(day.failed * factor)),
    }));
    return {
      totalRuns: Math.round(analytics.totalRuns * factor),
      successRate:
        workflowId === "all"
          ? analytics.successRate
          : 100 - (workflowMetric?.rate ?? 100 - analytics.successRate),
      averageLatencyMs:
        workflowId === "all"
          ? analytics.averageLatencyMs
          : Math.round(
              analytics.averageLatencyMs *
                (workflowId === "wf_digest" ? 1.24 : workflowId === "wf_support" ? 0.94 : 0.82),
            ),
      resourceUsage: Math.min(96, Math.round(analytics.resourceUsage * Math.sqrt(rangeFactor))),
      runs,
      latency: analytics.latencyTrend.map((day) => ({
        ...day,
        latencyMs:
          workflowId === "all"
            ? day.latencyMs
            : Math.round(day.latencyMs * (workflowId === "wf_digest" ? 1.2 : 0.9)),
      })),
      workflowFailures:
        workflowId === "all"
          ? analytics.workflowFailures
          : analytics.workflowFailures.filter((item) => item.workflowId === workflowId),
      nodes:
        workflowId === "all"
          ? analytics.topFailingNodes
          : analytics.topFailingNodes.filter((item) => item.workflowId === workflowId),
      failureRows: analytics.failureRows.filter(
        (row) => workflowId === "all" || row.workflowIds.includes(workflowId),
      ),
      suggestions: analytics.suggestions.filter(
        (suggestion) => workflowId === "all" || suggestion.workflowId === workflowId,
      ),
    };
  }, [range, resource.data, workflowId]);

  if (resource.loading) return <LoadingState label="Preparing analytics…" />;
  if (resource.error) return <ErrorState message={resource.error} retry={resource.reload} />;
  if (!resource.data || !view || resource.data.analytics.totalRuns === 0)
    return (
      <EmptyState
        title="No analytics yet."
        text="Run workflows to begin building an observable history."
        action={
          <Link className="product-button product-button-primary" to="/app/workflows">
            Browse workflows
          </Link>
        }
      />
    );

  return (
    <>
      <AppPageHeader
        eyebrow="Phase 3 · AI & Analytics"
        title="Analytics"
        description="Understand reliability, latency, and resource patterns across every sample workflow."
      />
      <section className="analytics-controls" aria-label="Analytics filters">
        <div>
          <span>Scope</span>
          <label>
            Date range
            <select
              value={range}
              onChange={(event) => setRange(event.target.value as typeof range)}
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
            </select>
          </label>
          <label>
            Workflow
            <select value={workflowId} onChange={(event) => setWorkflowId(event.target.value)}>
              <option value="all">All workflows</option>
              {resource.data.workflows.map((workflow) => (
                <option value={workflow.id} key={workflow.id}>
                  {workflow.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <span className="analytics-phase-chip">
          <Sparkles size={12} />
          Phase 3 · AI & Analytics
        </span>
      </section>

      <section className="analytics-kpi-grid" aria-label="Analytics summary">
        <AnalyticsKpi
          icon={Play}
          label="Total runs"
          value={String(view.totalRuns)}
          note={`Across the last ${range} days`}
          trend="+12.4%"
        />
        <AnalyticsKpi
          icon={Activity}
          label="Success rate"
          value={`${view.successRate.toFixed(1)}%`}
          note="Completed without errors"
          trend="+1.8%"
        />
        <AnalyticsKpi
          icon={Clock3}
          label="Average latency"
          value={formatDuration(view.averageLatencyMs)}
          note="End-to-end duration"
          trend="-6.2%"
        />
        <AnalyticsKpi
          icon={Gauge}
          label="Resource usage"
          value={`${view.resourceUsage}%`}
          note="Of sample allocation"
          trend="+3.1%"
          usage={view.resourceUsage}
        />
      </section>

      <div className="analytics-chart-grid">
        <ChartCard title="Runs over time" description="Successful and failed executions">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={view.runs}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--ink-muted)", fontSize: 9 }}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--ink-muted)", fontSize: 9 }}
              />
              <Tooltip contentStyle={chartTooltipStyle} cursor={{ fill: "var(--surface)" }} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 9 }} />
              <Bar
                dataKey="success"
                name="Success"
                stackId="runs"
                fill="var(--success)"
                radius={[0, 0, 3, 3]}
              />
              <Bar
                dataKey="failed"
                name="Failed"
                stackId="runs"
                fill="var(--error)"
                radius={[3, 3, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Latency trend" description="Average execution duration">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={view.latency}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--ink-muted)", fontSize: 9 }}
              />
              <YAxis
                tickFormatter={(value) => `${value / 1000}s`}
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--ink-muted)", fontSize: 9 }}
              />
              <Tooltip
                contentStyle={chartTooltipStyle}
                formatter={(value) => [`${Number(value) / 1000}s`, "Latency"]}
              />
              <Line
                type="monotone"
                dataKey="latencyMs"
                stroke="var(--accent)"
                strokeWidth={2.5}
                dot={{ fill: "var(--card)", stroke: "var(--accent)", strokeWidth: 2, r: 3 }}
                activeDot={{ r: 5, fill: "var(--accent)" }}
              />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Failure rate by workflow" description="Share of runs with errors">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={view.workflowFailures}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="workflowName"
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--ink-muted)", fontSize: 8 }}
              />
              <YAxis
                tickFormatter={(value) => `${value}%`}
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--ink-muted)", fontSize: 9 }}
              />
              <Tooltip
                contentStyle={chartTooltipStyle}
                formatter={(value) => [`${value}%`, "Failure rate"]}
                cursor={{ fill: "var(--surface)" }}
              />
              <Bar dataKey="rate" fill="var(--error)" radius={[4, 4, 0, 0]} maxBarSize={48} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Top failing nodes" description="Nodes producing the most errors">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={view.nodes} layout="vertical" margin={{ left: 15 }}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" horizontal={false} />
              <XAxis
                type="number"
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--ink-muted)", fontSize: 9 }}
              />
              <YAxis
                type="category"
                dataKey="label"
                width={110}
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--ink-muted)", fontSize: 8 }}
              />
              <Tooltip contentStyle={chartTooltipStyle} cursor={{ fill: "var(--surface)" }} />
              <Bar
                dataKey="count"
                name="Failures"
                fill="var(--accent-soft)"
                radius={[0, 4, 4, 0]}
                maxBarSize={26}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <section className="analytics-failure-table">
        <header>
          <div>
            <h2 className="display">Failure patterns</h2>
            <p>Recurring errors grouped across the selected scope.</p>
          </div>
          <span>{view.failureRows.length} patterns</span>
        </header>
        {!view.failureRows.length ? (
          <div className="analytics-table-empty">No failure patterns match this workflow.</div>
        ) : (
          <div className="product-table-wrap">
            <table className="product-table">
              <thead>
                <tr>
                  <th>Error type</th>
                  <th>Count</th>
                  <th>Affected workflows</th>
                  <th>Last seen</th>
                  <th>Execution</th>
                </tr>
              </thead>
              <tbody>
                {view.failureRows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.errorType}</strong>
                    </td>
                    <td>
                      <span className="analytics-failure-count">{row.count}</span>
                    </td>
                    <td>
                      {row.workflowIds
                        .map(
                          (id) =>
                            resource.data!.workflows.find((workflow) => workflow.id === id)?.name ??
                            id,
                        )
                        .join(", ")}
                    </td>
                    <td>{formatDate(row.lastSeen)}</td>
                    <td>
                      <Link to={`/app/executions/${row.executionId}`}>
                        View run <ArrowRight size={12} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="analytics-suggestions">
        <header>
          <span>
            <Bot />
          </span>
          <div>
            <small>Phase 3 · AI</small>
            <h2 className="display">Suggested improvements</h2>
            <p>Recommendations generated from sample execution patterns.</p>
          </div>
        </header>
        {!view.suggestions.length ? (
          <div className="analytics-table-empty">No suggestions for this workflow yet.</div>
        ) : (
          <div>
            {view.suggestions.map((suggestion) => (
              <article key={suggestion.id}>
                <span>
                  {suggestion.kind === "retry" ? (
                    <RefreshCw />
                  ) : suggestion.kind === "latency" ? (
                    <Clock3 />
                  ) : (
                    <Database />
                  )}
                </span>
                <div>
                  <small>{suggestion.kind}</small>
                  <h3 className="display">{suggestion.title}</h3>
                  <p>{suggestion.description}</p>
                </div>
                <Link to={`/app/workflows/${suggestion.workflowId}`}>
                  Open workflow <ArrowRight size={12} />
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function AnalyticsKpi({
  icon: Icon,
  label,
  value,
  note,
  trend,
  usage,
}: {
  icon: typeof Play;
  label: string;
  value: string;
  note: string;
  trend: string;
  usage?: number;
}) {
  return (
    <article className="analytics-kpi">
      <header>
        <span>
          <Icon />
        </span>
        <small>{trend}</small>
      </header>
      <p>{label}</p>
      <strong className="display">{value}</strong>
      <footer>
        <span>{note}</span>
        {usage !== undefined && (
          <i>
            <b style={{ width: `${usage}%` }} />
          </i>
        )}
      </footer>
    </article>
  );
}

function ChartCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="analytics-chart-card">
      <header>
        <div>
          <h2 className="display">{title}</h2>
          <p>{description}</p>
        </div>
      </header>
      <div>{children}</div>
    </section>
  );
}
