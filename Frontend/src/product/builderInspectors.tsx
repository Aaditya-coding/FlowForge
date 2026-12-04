import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  KeyRound,
  Layers,
  Play,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { getWebhookEvents, sendWebhookTest, testApiConnection } from "../api/workflows";
import type {
  ApiConnectionTestResult,
  ConditionRuleGroup,
  ConditionRuleNode,
  HttpAuthConfig,
  HttpKeyValueRow,
  SwitchCaseRoute,
  WebhookEventRecord,
} from "../api/types";
import {
  COMMON_TIMEZONES,
  describeCronExpression,
  getNextCronRuns,
  isValidCronExpression,
  SCHEDULE_PRESETS,
} from "./cronUtils";
import {
  buildConditionGroupSummary,
  buildJsonataExpression,
  CONDITION_OPERATORS,
  isConditionRuleGroup,
  type ConditionOperatorOption,
  type VariableOption,
} from "./workflowCanvasUtils";

function parseHeadersToRows(rawHeaders: unknown, existingRows?: unknown): HttpKeyValueRow[] {
  if (Array.isArray(existingRows)) {
    return existingRows as HttpKeyValueRow[];
  }
  if (typeof rawHeaders === "string" && rawHeaders.trim()) {
    try {
      const parsed = JSON.parse(rawHeaders);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return Object.entries(parsed as Record<string, unknown>).map(([key, value]) => ({
          key,
          value: String(value ?? ""),
          enabled: true,
        }));
      }
    } catch {
      return [];
    }
  }
  if (rawHeaders && typeof rawHeaders === "object" && !Array.isArray(rawHeaders)) {
    return Object.entries(rawHeaders as Record<string, unknown>).map(([key, value]) => ({
      key,
      value: String(value ?? ""),
      enabled: true,
    }));
  }
  return [];
}

/**
 * A1 HTTP Request node inspector: method, URL, key-value headers, JSON/form-data body,
 * auth selector (None/Bearer/API Key/Basic), and Test Connection preview.
 */
export function HttpRequestInspector({
  config,
  updateConfig,
  mergeConfig,
}: {
  config: Record<string, unknown>;
  updateConfig: (key: string, value: unknown) => void;
  mergeConfig: (patch: Record<string, unknown>) => void;
}) {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ApiConnectionTestResult | null>(null);

  const method = String(config.method ?? "GET");
  const url = String(config.url ?? "");
  const bodyType = (String(config.bodyType ?? "json") === "form-data" ? "form-data" : "json") as
    | "json"
    | "form-data";
  const headerRows = useMemo(
    () => parseHeadersToRows(config.headers, config.headersList),
    [config.headers, config.headersList],
  );
  const formDataRows = useMemo(
    () =>
      Array.isArray(config.formData)
        ? (config.formData as HttpKeyValueRow[])
        : [],
    [config.formData],
  );
  const auth: HttpAuthConfig = (config.auth as HttpAuthConfig | undefined) ?? { type: "none" };

  const syncHeaders = (nextRows: HttpKeyValueRow[]) => {
    const obj: Record<string, string> = {};
    for (const row of nextRows) {
      if (row.enabled !== false && row.key.trim()) obj[row.key.trim()] = row.value;
    }
    mergeConfig({
      headersList: nextRows,
      headers: JSON.stringify(obj, null, 2),
    });
  };

  const updateAuth = (patch: Partial<HttpAuthConfig>) => {
    updateConfig("auth", { ...auth, ...patch });
  };

  const runTestConnection = async () => {
    if (!url.trim()) {
      setTestResult({
        ok: false,
        status: 0,
        durationMs: 0,
        data: null,
        error: "Enter a request URL before testing.",
      });
      return;
    }
    setTesting(true);
    try {
      const result = await testApiConnection({
        method,
        url,
        headers: headerRows,
        body: String(config.body ?? ""),
        bodyType,
        formData: formDataRows,
        auth,
      });
      setTestResult(result);
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <label>
        Method
        <select value={method} onChange={(event) => updateConfig("method", event.target.value)}>
          <option>GET</option>
          <option>POST</option>
          <option>PUT</option>
          <option>PATCH</option>
          <option>DELETE</option>
        </select>
      </label>

      <label>
        URL (supports {"{{trigger.data.*}}"} templates)
        <input
          value={url}
          onChange={(event) => updateConfig("url", event.target.value)}
          placeholder="https://api.example.com/items/{{trigger.data.id}}"
        />
      </label>

      <div className="inspector-subsection">
        <div className="inspector-subhead">
          <span>Headers ({headerRows.length})</span>
          <button
            type="button"
            onClick={() => syncHeaders([...headerRows, { key: "", value: "", enabled: true }])}
          >
            <Plus size={12} /> Add header
          </button>
        </div>
        {headerRows.map((row, index) => (
          <div className="inspector-kv-row" key={index}>
            <input
              aria-label={`Header key ${index + 1}`}
              placeholder="Header-Name"
              value={row.key}
              onChange={(event) => {
                const next = [...headerRows];
                next[index] = { ...row, key: event.target.value };
                syncHeaders(next);
              }}
            />
            <input
              aria-label={`Header value ${index + 1}`}
              placeholder="Value or {{input.token}}"
              value={row.value}
              onChange={(event) => {
                const next = [...headerRows];
                next[index] = { ...row, value: event.target.value };
                syncHeaders(next);
              }}
            />
            <button
              type="button"
              aria-label={`Remove header ${index + 1}`}
              onClick={() => syncHeaders(headerRows.filter((_, i) => i !== index))}
            >
              <Trash2 size={12} />
            </button>
          </div>
        ))}
      </div>

      <label>
        Authentication
        <select
          value={auth.type ?? "none"}
          onChange={(event) => updateAuth({ type: event.target.value as HttpAuthConfig["type"] })}
        >
          <option value="none">None</option>
          <option value="bearer">Bearer Token</option>
          <option value="api_key">API Key</option>
          <option value="basic">Basic Auth</option>
        </select>
      </label>

      {auth.type === "bearer" && (
        <label>
          <span className="inspector-icon-label">
            <KeyRound size={12} /> Bearer token
          </span>
          <input
            type="password"
            value={auth.token ?? ""}
            onChange={(event) => updateAuth({ token: event.target.value })}
            placeholder="Paste token or {{trigger.data.token}}"
          />
        </label>
      )}

      {auth.type === "api_key" && (
        <>
          <label>
            Placement
            <select
              value={auth.apiKeyLocation ?? "header"}
              onChange={(event) =>
                updateAuth({ apiKeyLocation: event.target.value as "header" | "query" })
              }
            >
              <option value="header">Header</option>
              <option value="query">Query parameter</option>
            </select>
          </label>
          <label>
            {auth.apiKeyLocation === "query" ? "Query parameter name" : "Header name"}
            <input
              value={
                auth.apiKeyLocation === "query"
                  ? auth.queryParamName ?? "api_key"
                  : auth.headerName ?? "x-api-key"
              }
              onChange={(event) =>
                auth.apiKeyLocation === "query"
                  ? updateAuth({ queryParamName: event.target.value })
                  : updateAuth({ headerName: event.target.value })
              }
            />
          </label>
          <label>
            API key value
            <input
              type="password"
              value={auth.token ?? ""}
              onChange={(event) => updateAuth({ token: event.target.value })}
              placeholder="Secret key"
            />
          </label>
        </>
      )}

      {auth.type === "basic" && (
        <>
          <label>
            Username
            <input
              value={auth.username ?? ""}
              onChange={(event) => updateAuth({ username: event.target.value })}
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={auth.password ?? ""}
              onChange={(event) => updateAuth({ password: event.target.value })}
            />
          </label>
        </>
      )}

      {!["GET", "HEAD"].includes(method) && (
        <div className="inspector-subsection">
          <div className="inspector-subhead">
            <span>Body format</span>
            <select
              aria-label="Body format"
              value={bodyType}
              onChange={(event) => updateConfig("bodyType", event.target.value)}
            >
              <option value="json">JSON</option>
              <option value="form-data">form-data</option>
            </select>
          </div>
          {bodyType === "json" ? (
            <textarea
              aria-label="JSON body"
              value={String(config.body ?? "{}")}
              onChange={(event) => updateConfig("body", event.target.value)}
              rows={4}
              placeholder='{"event": "{{trigger.data.event}}"}'
            />
          ) : (
            <>
              <button
                type="button"
                className="inspector-small-btn"
                onClick={() =>
                  updateConfig("formData", [...formDataRows, { key: "", value: "", enabled: true }])
                }
              >
                <Plus size={12} /> Add field
              </button>
              {formDataRows.map((row, index) => (
                <div className="inspector-kv-row" key={index}>
                  <input
                    placeholder="field"
                    value={row.key}
                    onChange={(event) => {
                      const next = [...formDataRows];
                      next[index] = { ...row, key: event.target.value };
                      updateConfig("formData", next);
                    }}
                  />
                  <input
                    placeholder="value"
                    value={row.value}
                    onChange={(event) => {
                      const next = [...formDataRows];
                      next[index] = { ...row, value: event.target.value };
                      updateConfig("formData", next);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateConfig(
                        "formData",
                        formDataRows.filter((_, i) => i !== index),
                      )
                    }
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      <button
        type="button"
        className="builder-inline-run"
        onClick={() => void runTestConnection()}
        disabled={testing}
      >
        <Play size={14} />
        {testing ? "Testing connection…" : "Test connection"}
      </button>

      {testResult && (
        <div className={`inspector-test-preview ${testResult.ok ? "ok" : "error"}`}>
          <header>
            <strong>{testResult.ok ? `HTTP ${testResult.status} OK` : testResult.error || `HTTP ${testResult.status}`}</strong>
            <small>{testResult.durationMs}ms</small>
          </header>
          <pre>
            {typeof testResult.data === "string"
              ? testResult.data
              : JSON.stringify(testResult.data ?? { error: testResult.error }, null, 2)}
          </pre>
        </div>
      )}
    </>
  );
}

function defaultRule(): ConditionRuleNode {
  return { field: "payload.status", operator: "equals", value: "ready" };
}

function RuleGroupEditor({
  group,
  variableOptions,
  onChange,
  depth = 0,
}: {
  group: ConditionRuleGroup;
  variableOptions: VariableOption[];
  onChange: (next: ConditionRuleGroup) => void;
  depth?: number;
}) {
  return (
    <div className={`inspector-rule-group depth-${Math.min(depth, 2)}`}>
      <div className="inspector-subhead">
        <select
          aria-label="Group logic combinator"
          value={group.combinator}
          onChange={(event) =>
            onChange({ ...group, combinator: event.target.value as "and" | "or" })
          }
        >
          <option value="and">AND (all match)</option>
          <option value="or">OR (any matches)</option>
        </select>
        <div className="inspector-rule-actions">
          <button
            type="button"
            onClick={() => onChange({ ...group, rules: [...group.rules, defaultRule()] })}
          >
            <Plus size={11} /> Rule
          </button>
          {depth < 2 && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...group,
                  rules: [...group.rules, { combinator: "and", rules: [defaultRule()] }],
                })
              }
            >
              <Layers size={11} /> Group
            </button>
          )}
        </div>
      </div>
      {group.rules.map((item, index) => {
        if (isConditionRuleGroup(item)) {
          return (
            <div className="inspector-nested-wrap" key={index}>
              <RuleGroupEditor
                group={item}
                variableOptions={variableOptions}
                depth={depth + 1}
                onChange={(updatedChild) => {
                  const nextRules = [...group.rules];
                  nextRules[index] = updatedChild;
                  onChange({ ...group, rules: nextRules });
                }}
              />
              {group.rules.length > 1 && (
                <button
                  type="button"
                  className="inspector-remove-link"
                  onClick={() =>
                    onChange({ ...group, rules: group.rules.filter((_, i) => i !== index) })
                  }
                >
                  <X size={11} /> Remove nested group
                </button>
              )}
            </div>
          );
        }

        const rule = item;
        return (
          <div className="inspector-rule-row" key={index}>
            <input
              list={`vars-${depth}-${index}`}
              value={rule.field ?? ""}
              placeholder="payload.amount"
              onChange={(event) => {
                const nextRules = [...group.rules];
                nextRules[index] = { ...rule, field: event.target.value };
                onChange({ ...group, rules: nextRules });
              }}
            />
            <datalist id={`vars-${depth}-${index}`}>
              {variableOptions.map((opt) => (
                <option value={opt.path} key={opt.path} />
              ))}
            </datalist>
            <select
              value={rule.operator ?? "equals"}
              onChange={(event) => {
                const nextRules = [...group.rules];
                nextRules[index] = { ...rule, operator: event.target.value };
                onChange({ ...group, rules: nextRules });
              }}
            >
              {CONDITION_OPERATORS.map((op) => (
                <option value={op.value} key={op.value}>
                  {op.label}
                </option>
              ))}
            </select>
            {rule.operator !== "exists" && (
              <input
                value={rule.value ?? ""}
                placeholder="Value"
                onChange={(event) => {
                  const nextRules = [...group.rules];
                  nextRules[index] = { ...rule, value: event.target.value };
                  onChange({ ...group, rules: nextRules });
                }}
              />
            )}
            {group.rules.length > 1 && (
              <button
                type="button"
                aria-label="Delete rule"
                onClick={() =>
                  onChange({ ...group, rules: group.rules.filter((_, i) => i !== index) })
                }
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * B5 & A2 Condition / Switch-Case Inspector supporting simple rule, nested AND/OR rule groups,
 * and multi-branch Switch/Case routing with optional parallel matching.
 */
export function ConditionSwitchInspector({
  config,
  variableOptions,
  mergeConfig,
  updateConfig,
}: {
  config: Record<string, unknown>;
  variableOptions: VariableOption[];
  mergeConfig: (patch: Record<string, unknown>) => void;
  updateConfig: (key: string, value: unknown) => void;
}) {
  const mode: "simple" | "group" | "switch" =
    config.mode === "switch" || Array.isArray(config.cases)
      ? "switch"
      : config.mode === "group" || Boolean(config.ruleGroup)
        ? "group"
        : "simple";

  const conditionField = String(config.field ?? "payload.status");
  const conditionOperator = String(config.operator ?? "equals") as ConditionOperatorOption["value"];
  const conditionValue = String(config.value ?? "");

  const ruleGroup: ConditionRuleGroup = (config.ruleGroup as ConditionRuleGroup | undefined) ?? {
    combinator: "and",
    rules: [{ field: conditionField, operator: conditionOperator, value: conditionValue }],
  };

  const cases: SwitchCaseRoute[] = Array.isArray(config.cases)
    ? (config.cases as SwitchCaseRoute[])
    : [
        {
          id: "case_1",
          handle: "case_1",
          label: "Case 1",
          field: conditionField,
          operator: conditionOperator,
          value: conditionValue,
        },
        {
          id: "case_2",
          handle: "case_2",
          label: "Case 2",
          field: "payload.tier",
          operator: "equals",
          value: "vip",
        },
      ];

  const switchMode = (nextMode: "simple" | "group" | "switch") => {
    if (nextMode === "simple") {
      mergeConfig({
        mode: "simple",
        ruleGroup: undefined,
        cases: undefined,
        field: conditionField,
        operator: conditionOperator,
        value: conditionValue,
        expression: buildJsonataExpression(conditionField, conditionOperator, conditionValue),
      });
    } else if (nextMode === "group") {
      mergeConfig({
        mode: "group",
        cases: undefined,
        field: undefined,
        operator: undefined,
        value: undefined,
        expression: undefined,
        ruleGroup,
      });
    } else {
      mergeConfig({
        mode: "switch",
        ruleGroup: undefined,
        field: undefined,
        operator: undefined,
        value: undefined,
        expression: undefined,
        cases,
        defaultHandle: "default",
      });
    }
  };

  return (
    <>
      <label>
        Branching mode
        <select
          value={mode}
          onChange={(event) => switchMode(event.target.value as typeof mode)}
        >
          <option value="simple">If / Else (single rule + JSONata)</option>
          <option value="group">Nested AND / OR Rules</option>
          <option value="switch">Switch / Case (multiple branches)</option>
        </select>
      </label>

      {mode === "simple" && (
        <>
          <label>
            Pick upstream variable
            <select
              value={
                variableOptions.some((opt) => opt.path === conditionField)
                  ? conditionField
                  : "__custom__"
              }
              onChange={(event) => {
                if (event.target.value !== "__custom__") {
                  mergeConfig({
                    field: event.target.value,
                    operator: conditionOperator,
                    value: conditionValue,
                    expression: buildJsonataExpression(
                      event.target.value,
                      conditionOperator,
                      conditionValue,
                    ),
                  });
                }
              }}
            >
              {variableOptions.map((opt) => (
                <option value={opt.path} key={opt.path}>
                  {opt.label} ({opt.path})
                </option>
              ))}
              <option value="__custom__">Custom variable path…</option>
            </select>
          </label>
          <label>
            Variable path
            <input
              value={conditionField}
              onChange={(event) =>
                mergeConfig({
                  field: event.target.value,
                  operator: conditionOperator,
                  value: conditionValue,
                  expression: buildJsonataExpression(
                    event.target.value,
                    conditionOperator,
                    conditionValue,
                  ),
                })
              }
              placeholder="payload.amount"
            />
          </label>
          <label>
            Operator
            <select
              value={conditionOperator}
              onChange={(event) => {
                const nextOp = event.target.value as ConditionOperatorOption["value"];
                mergeConfig({
                  field: conditionField,
                  operator: nextOp,
                  value: conditionValue,
                  expression: buildJsonataExpression(conditionField, nextOp, conditionValue),
                });
              }}
            >
              {CONDITION_OPERATORS.map((op) => (
                <option value={op.value} key={op.value}>
                  {op.label}
                </option>
              ))}
            </select>
          </label>
          {conditionOperator !== "exists" && (
            <label>
              Compare value
              <input
                value={conditionValue}
                onChange={(event) =>
                  mergeConfig({
                    field: conditionField,
                    operator: conditionOperator,
                    value: event.target.value,
                    expression: buildJsonataExpression(
                      conditionField,
                      conditionOperator,
                      event.target.value,
                    ),
                  })
                }
                placeholder="ready or 100"
              />
            </label>
          )}
          <label>
            JSONata expression (evaluated at runtime)
            <textarea
              value={String(config.expression ?? "")}
              onChange={(event) => updateConfig("expression", event.target.value)}
              rows={3}
            />
            <small>True branch executes when truthy; False branch executes otherwise.</small>
          </label>
        </>
      )}

      {mode === "group" && (
        <>
          <RuleGroupEditor
            group={ruleGroup}
            variableOptions={variableOptions}
            onChange={(nextGroup) => updateConfig("ruleGroup", nextGroup)}
          />
          <small className="inspector-registry-note">
            Preview: {buildConditionGroupSummary(ruleGroup)}
          </small>
        </>
      )}

      {mode === "switch" && (
        <>
          <div className="inspector-subsection">
            <div className="inspector-subhead">
              <span>Output branches ({cases.length} + Default)</span>
              <button
                type="button"
                onClick={() => {
                  const nextNum = cases.length + 1;
                  const handle = `case_${Date.now().toString(36)}_${nextNum}`;
                  updateConfig("cases", [
                    ...cases,
                    {
                      id: handle,
                      handle,
                      label: `Case ${nextNum}`,
                      field: "payload.status",
                      operator: "equals",
                      value: "",
                    },
                  ]);
                }}
              >
                <Plus size={12} /> Add branch
              </button>
            </div>

            {cases.map((route, index) => (
              <div className="inspector-switch-case" key={route.id || index}>
                <div className="inspector-switch-case-head">
                  <input
                    aria-label={`Case ${index + 1} label`}
                    value={route.label}
                    onChange={(event) => {
                      const next = [...cases];
                      next[index] = { ...route, label: event.target.value };
                      updateConfig("cases", next);
                    }}
                  />
                  {cases.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove branch ${index + 1}`}
                      onClick={() =>
                        updateConfig(
                          "cases",
                          cases.filter((_, i) => i !== index),
                        )
                      }
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
                <div className="inspector-rule-row">
                  <input
                    value={route.field}
                    placeholder="payload.tier"
                    onChange={(event) => {
                      const next = [...cases];
                      next[index] = { ...route, field: event.target.value };
                      updateConfig("cases", next);
                    }}
                  />
                  <select
                    value={route.operator}
                    onChange={(event) => {
                      const next = [...cases];
                      next[index] = { ...route, operator: event.target.value };
                      updateConfig("cases", next);
                    }}
                  >
                    {CONDITION_OPERATORS.map((op) => (
                      <option value={op.value} key={op.value}>
                        {op.label}
                      </option>
                    ))}
                  </select>
                  {route.operator !== "exists" && (
                    <input
                      value={route.value}
                      placeholder="Value"
                      onChange={(event) => {
                        const next = [...cases];
                        next[index] = { ...route, value: event.target.value };
                        updateConfig("cases", next);
                      }}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>

          <label className="inspector-toggle">
            <input
              type="checkbox"
              checked={Boolean(config.allowMultipleTrue)}
              onChange={(event) => updateConfig("allowMultipleTrue", event.target.checked)}
            />
            <span />
            <b>Parallel execution (run all matching branches)</b>
          </label>
          <small className="inspector-registry-note">
            Unmatched payloads route automatically to the <b>Default</b> handle.
          </small>
        </>
      )}
    </>
  );
}

/**
 * A3 Schedule Trigger UI: preset selector, cron expression input with human-readable preview,
 * timezone selector, next 5 scheduled runs preview, and schedule enable toggle.
 */
export function ScheduleTriggerInspector({
  config,
  updateConfig,
  mergeConfig,
}: {
  config: Record<string, unknown>;
  updateConfig: (key: string, value: unknown) => void;
  mergeConfig: (patch: Record<string, unknown>) => void;
}) {
  const interval = String(config.interval ?? "Every weekday");
  const cron = String(config.cron ?? "0 9 * * 1-5");
  const timezone = String(config.timezone ?? "UTC");
  const enabled = config.enabled !== false;

  const cronValid = isValidCronExpression(cron);
  const readable = useMemo(() => describeCronExpression(cron), [cron]);
  const nextRuns = useMemo(() => getNextCronRuns(cron, 5, timezone), [cron, timezone]);

  return (
    <>
      <label className="inspector-toggle">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => updateConfig("enabled", event.target.checked)}
        />
        <span />
        <b>Schedule enabled</b>
      </label>

      <label>
        Interval preset
        <select
          value={interval}
          onChange={(event) => {
            const preset = SCHEDULE_PRESETS.find((item) => item.label === event.target.value);
            mergeConfig({
              interval: event.target.value,
              ...(preset?.cron ? { cron: preset.cron } : {}),
            });
          }}
        >
          {SCHEDULE_PRESETS.map((preset) => (
            <option value={preset.label} key={preset.label}>
              {preset.label}
            </option>
          ))}
        </select>
      </label>

      <label>
        Cron expression (5 fields)
        <input
          value={cron}
          onChange={(event) =>
            mergeConfig({ cron: event.target.value, interval: "Custom cron" })
          }
          placeholder="0 9 * * 1"
        />
        <small className={cronValid ? "" : "inspector-error-hint"}>{readable}</small>
      </label>

      <label>
        Timezone
        <select value={timezone} onChange={(event) => updateConfig("timezone", event.target.value)}>
          {COMMON_TIMEZONES.map((tz) => (
            <option value={tz} key={tz}>
              {tz}
            </option>
          ))}
        </select>
      </label>

      <div className="inspector-subsection">
        <div className="inspector-subhead">
          <span>Next 5 runs</span>
          <small>{timezone}</small>
        </div>
        {nextRuns.length > 0 ? (
          <ul className="inspector-next-runs">
            {nextRuns.map((run) => (
              <li key={run.iso}>{run.label}</li>
            ))}
          </ul>
        ) : (
          <small className="inspector-error-hint">Enter a valid 5-field cron to preview runs.</small>
        )}
      </div>
    </>
  );
}

/**
 * A4 Webhook Trigger UI: URL copy button, secret token manager, Test Webhook launcher,
 * and recent webhook event log viewer.
 */
export function WebhookTriggerInspector({
  config,
  workflowId,
  hasSavedOnServer,
  inboundWebhookUrl,
  updateConfig,
  onCopied,
  onRunDetected,
}: {
  config: Record<string, unknown>;
  workflowId: string;
  hasSavedOnServer: boolean;
  inboundWebhookUrl: string;
  updateConfig: (key: string, value: unknown) => void;
  onCopied: (message: string) => void;
  onRunDetected?: (executionId: string) => void;
}) {
  const [testing, setTesting] = useState(false);
  const [events, setEvents] = useState<WebhookEventRecord[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [testNotice, setTestNotice] = useState("");

  useEffect(() => {
    if (!hasSavedOnServer) {
      setEvents([]);
      return;
    }
    let active = true;
    setLoadingEvents(true);
    void getWebhookEvents(workflowId)
      .then((rows) => {
        if (active) setEvents(rows);
      })
      .finally(() => {
        if (active) setLoadingEvents(false);
      });
    return () => {
      active = false;
    };
  }, [hasSavedOnServer, workflowId]);

  const triggerSampleWebhook = async () => {
    if (!hasSavedOnServer) {
      setTestNotice("Save the workflow first to send a live inbound webhook.");
      return;
    }
    setTesting(true);
    setTestNotice("");
    const samplePayload = {
      event: "webhook.test",
      userId: "usr_demo",
      amount: 150,
      sentAt: new Date().toISOString(),
    };
    try {
      const secret = String(config.secret ?? "").trim();
      const res = await sendWebhookTest(workflowId, {
        ...(secret ? { secret } : {}),
        payload: samplePayload,
      });
      setEvents((prev) => [
        {
          id: `local_${Date.now()}`,
          receivedAt: new Date().toISOString(),
          method: String(config.method ?? "POST"),
          statusCode: res.statusCode,
          executionId: res.executionId,
          payload: samplePayload,
        },
        ...prev.slice(0, 9),
      ]);
      setTestNotice(
        res.executionId
          ? `Webhook queued (HTTP ${res.statusCode}, execution ${res.executionId.slice(0, 8)}…)`
          : `Webhook accepted (HTTP ${res.statusCode}).`,
      );
      if (res.executionId) onRunDetected?.(res.executionId);
    } catch (reason) {
      setTestNotice(reason instanceof Error ? reason.message : "Webhook test failed.");
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <label>
        Inbound webhook endpoint
        <div className="builder-webhook-copy">
          <input value={inboundWebhookUrl} readOnly aria-label="Inbound webhook URL" />
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(inboundWebhookUrl);
              onCopied("Webhook URL copied.");
            }}
          >
            <Copy size={13} /> Copy
          </button>
        </div>
        <small>
          {hasSavedOnServer
            ? "Payload JSON is available downstream as trigger.data.*"
            : "Save workflow first to activate this inbound endpoint."}
        </small>
      </label>

      <label>
        HTTP method
        <select
          value={String(config.method ?? "POST")}
          onChange={(event) => updateConfig("method", event.target.value)}
        >
          <option>POST</option>
          <option>GET</option>
        </select>
      </label>

      <label>
        Path tag
        <input
          value={String(config.path ?? "/incoming")}
          onChange={(event) => updateConfig("path", event.target.value)}
          placeholder="/incoming"
        />
      </label>

      <label>
        Shared secret (x-webhook-secret)
        <div className="builder-webhook-copy">
          <input
            value={String(config.secret ?? "")}
            onChange={(event) => updateConfig("secret", event.target.value)}
            placeholder="Optional token for signature check"
          />
          <button
            type="button"
            title="Generate random secret"
            onClick={() => {
              const generated = `whsec_${Math.random().toString(36).slice(2, 14)}`;
              updateConfig("secret", generated);
              onCopied("Generated new webhook secret.");
            }}
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </label>

      <button
        type="button"
        className="builder-inline-run"
        onClick={() => void triggerSampleWebhook()}
        disabled={testing}
      >
        <Send size={14} />
        {testing ? "Sending test event…" : "Test webhook"}
      </button>
      {testNotice && <small className="inspector-registry-note">{testNotice}</small>}

      <div className="inspector-subsection">
        <div className="inspector-subhead">
          <span>Recent webhook events</span>
          <small>{loadingEvents ? "Loading…" : `${events.length}`}</small>
        </div>
        {events.length > 0 ? (
          <ul className="inspector-webhook-events">
            {events.slice(0, 5).map((ev) => (
              <li key={ev.id}>
                <strong>{ev.method} · HTTP {ev.statusCode}</strong>
                <span>{new Date(ev.receivedAt).toLocaleTimeString()}</span>
              </li>
            ))}
          </ul>
        ) : (
          <small className="inspector-registry-note">No recent inbound webhook calls yet.</small>
        )}
      </div>
    </>
  );
}

/**
 * A7 modal to save the active builder graph as a reusable template.
 */
export function SaveTemplateModal({
  defaultName,
  defaultDescription,
  saving,
  onSave,
  onClose,
}: {
  defaultName: string;
  defaultDescription: string;
  saving: boolean;
  onSave: (input: { name: string; description: string; category: string; isPublic: boolean }) => void;
  onClose: () => void;
}) {
  const [templateName, setTemplateName] = useState(defaultName);
  const [templateDesc, setTemplateDesc] = useState(defaultDescription);
  const [category, setCategory] = useState("Operations");
  const [isPublic, setIsPublic] = useState(false);

  return (
    <div
      className="workflow-dialog-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section className="workflow-dialog" role="dialog" aria-modal="true" aria-labelledby="save-tmpl-title">
        <h2 id="save-tmpl-title" className="display">
          Save as template
        </h2>
        <label>
          Template name
          <input
            value={templateName}
            onChange={(event) => setTemplateName(event.target.value)}
            placeholder="Webhook Alert Pipeline"
          />
        </label>
        <label>
          Category
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option>Support</option>
            <option>Marketing</option>
            <option>Operations</option>
            <option>Students</option>
            <option>Developers</option>
            <option>AI</option>
          </select>
        </label>
        <label>
          Description
          <textarea
            value={templateDesc}
            onChange={(event) => setTemplateDesc(event.target.value)}
            rows={3}
            placeholder="Describe what this workflow automates…"
          />
        </label>
        <label className="inspector-toggle">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(event) => setIsPublic(event.target.checked)}
          />
          <span />
          <b>Share publicly in workspace gallery</b>
        </label>
        <div>
          <button type="button" className="product-button product-button-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="product-button product-button-primary"
            disabled={saving || !templateName.trim()}
            onClick={() =>
              onSave({
                name: templateName.trim(),
                description: templateDesc.trim() || "Saved custom template.",
                category,
                isPublic,
              })
            }
          >
            <Check size={14} />
            {saving ? "Saving…" : "Save template"}
          </button>
        </div>
      </section>
    </div>
  );
}
