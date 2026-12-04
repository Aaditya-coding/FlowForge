# FlowForge API Contracts — Authentication (`/auth`)

**Base URL:** `http://localhost:5000`

---

## 1. Register User
* **Endpoint:** `POST /auth/register`
* **Auth Required:** No

**Request Body (`application/json`):**
```json
{
  "name": "Pawni",
  "email": "pawni@test.com",
  "password": "Password123"
}
```

**Success Response (`201 Created`):**
```json
{
  "message": "User registered successfully",
  "token": "<jwt_token>",
  "user": {
    "id": 1,
    "name": "Pawni",
    "email": "pawni@test.com"
  }
}
```

**Error Responses:**
* `400 Bad Request` — `{ "message": "Name, email, and password are required." }`
* `409 Conflict` — `{ "message": "User with this email already exists." }`

---

## 2. Login User
* **Endpoint:** `POST /auth/login`
* **Auth Required:** No

**Request Body (`application/json`):**
```json
{
  "email": "pawni@test.com",
  "password": "Password123"
}
```

**Success Response (`200 OK`):**
```json
{
  "message": "Login successful",
  "token": "<jwt_token>",
  "user": {
    "id": 1,
    "name": "Pawni",
    "email": "pawni@test.com"
  }
}
```

**Error Responses:**
* `400 Bad Request` — `{ "message": "Email and password are required." }`
* `401 Unauthorized` — `{ "message": "Invalid email or password." }`

---

## 3. Logout User
* **Endpoint:** `POST /auth/logout`
* **Auth Required:** No

**Success Response (`200 OK`):**
```json
{
  "message": "Logged out successfully"
}
```

---

## 4. Get Current User
* **Endpoint:** `GET /auth/me`
* **Auth Required:** Yes (`Authorization: Bearer <jwt_token>`)

**Success Response (`200 OK`):**
```json
{
  "user": {
    "id": 1,
    "name": "Pawni",
    "email": "pawni@test.com"
  }
}
```

**Error Responses:**
* `401 Unauthorized` — `{ "message": "No token provided, authorization denied." }` or `{ "message": "Token is not valid." }`

---

## 5. Forgot Password
* **Endpoint:** `POST /auth/forgot-password`
* **Auth Required:** No

**Request Body (`application/json`):**
```json
{
  "email": "pawni@test.com"
}
```

**Success Response (`200 OK`):**
```json
{
  "message": "Password reset instructions sent if the account exists."
}
```

**Error Responses:**
* `400 Bad Request` — `{ "message": "Email is required." }`
* `404 Not Found` — `{ "message": "No account found with that email." }`

---

## 6. List Configured OAuth Providers
* **Endpoint:** `GET /auth/providers`
* **Auth Required:** No

**Success Response (`200 OK`):**
```json
{
  "providers": {
    "google": false,
    "github": false
  }
}
```

## 7. OAuth Sign-In & Callback
* **Start:** `GET /auth/oauth/:provider?redirect=<frontend_url>` (`google` | `github`)
* **Callback:** `GET /auth/oauth/:provider/callback?code=...&state=...`
* Redirects back to the validated frontend `/login` or `/signup` page with `#oauth_token=<jwt_token>` on success or `?oauth_error=<message>` on error.

---

# FlowForge API Contracts — Workflows (`/workflows`)

**Base URL:** `http://localhost:5000`
**Authentication:** All `/workflows` endpoints require `Authorization: Bearer <jwt_token>`.

**Common Auth Error (`401 Unauthorized`):**
* `{ "message": "Unauthorized: No token provided." }`
* `{ "message": "Unauthorized: Invalid or expired token." }`

---

## 1. List Workflows
* **Endpoint:** `GET /workflows`
* **Auth Required:** Yes (`Authorization: Bearer <jwt_token>`)
* **Behavior:** Returns all workflows belonging to the authenticated user (`req.user.id`), ordered by `updatedAt` descending.

**Success Response (`200 OK`):**
```json
[
  {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "userId": "1",
    "name": "Lead Enrichment Pipeline",
    "description": "Enriches incoming CRM leads and notifies Slack",
    "status": "active",
    "trigger": "Webhook trigger",
    "schedule": "Trigger controlled",
    "errorHandling": "Stop and notify",
    "nodes": [
      {
        "id": "node_1",
        "type": "trigger",
        "label": "Webhook trigger",
        "position": { "x": 80, "y": 180 },
        "config": {}
      }
    ],
    "edges": [],
    "updatedAt": "2026-12-02T06:00:00.000Z"
  }
]
```

**Error Responses:**
* `401 Unauthorized` — Missing, invalid, or expired JWT token.

---

## 2. Get Workflow By ID
* **Endpoint:** `GET /workflows/:id`
* **Auth Required:** Yes (`Authorization: Bearer <jwt_token>`)

**Success Response (`200 OK`):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "userId": "1",
  "name": "Lead Enrichment Pipeline",
  "description": "Enriches incoming CRM leads and notifies Slack",
  "status": "active",
  "trigger": "Webhook trigger",
  "schedule": "Trigger controlled",
  "errorHandling": "Stop and notify",
  "nodes": [],
  "edges": [],
  "updatedAt": "2026-12-02T06:00:00.000Z"
}
```

**Error Responses:**
* `400 Bad Request` — `{ "message": "Invalid workflow ID format." }`
* `401 Unauthorized` — Missing, invalid, or expired JWT token.
* `403 Forbidden` — `{ "message": "Forbidden: You do not have access to this workflow." }`
* `404 Not Found` — `{ "message": "Workflow not found." }`

---

## 3. Create Workflow
* **Endpoint:** `POST /workflows`
* **Auth Required:** Yes (`Authorization: Bearer <jwt_token>`)

**Request Body (`application/json`):**
```json
{
  "name": "Lead Enrichment Pipeline",
  "description": "Enriches incoming CRM leads and notifies Slack",
  "status": "draft",
  "trigger": "Manual trigger",
  "schedule": "Trigger controlled",
  "errorHandling": "Stop and notify",
  "nodes": [
    {
      "id": "node_1",
      "type": "trigger",
      "label": "Manual trigger",
      "position": { "x": 80, "y": 180 },
      "config": {}
    }
  ],
  "edges": []
}
```
* Required: `name` (non-empty string).
* Optional (with defaults): `description` (`""`), `status` (`"draft"`, one of `"draft" | "active" | "paused"`), `trigger` (`"Manual trigger"`), `schedule` (`"Trigger controlled"`), `errorHandling` (`"Stop and notify"`), `nodes` (`[]` array; each node requires non-empty `id` and finite numeric `position: { x, y }`), `edges` (`[]` array; each edge requires non-empty `id`, `source`, `target`, and supports optional `sourceHandle`, `targetHandle`, `condition` strings).

**Success Response (`201 Created`):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "userId": "1",
  "name": "Lead Enrichment Pipeline",
  "description": "Enriches incoming CRM leads and notifies Slack",
  "status": "draft",
  "trigger": "Manual trigger",
  "schedule": "Trigger controlled",
  "errorHandling": "Stop and notify",
  "nodes": [
    {
      "id": "node_1",
      "type": "trigger",
      "label": "Manual trigger",
      "position": { "x": 80, "y": 180 },
      "config": {}
    }
  ],
  "edges": [],
  "updatedAt": "2026-12-02T06:00:00.000Z"
}
```

**Error Responses:**
* `400 Bad Request` — Validation error (e.g., `{ "message": "Workflow name must be a non-empty string." }`, `{ "message": "Each node must include a valid position with numeric x and y coordinates." }`, `{ "message": "Each edge must be an object with non-empty string id, source, and target." }`, `{ "message": "Status must be one of 'draft', 'active', or 'paused'." }`).
* `401 Unauthorized` — Missing, invalid, or expired JWT token.

---

## 4. Update Workflow
* **Endpoint:** `PUT /workflows/:id`
* **Auth Required:** Yes (`Authorization: Bearer <jwt_token>`)

**Request Body (`application/json`):**
Any subset or full set of workflow fields (`name`, `description`, `status`, `trigger`, `schedule`, `errorHandling`, `nodes`, `edges`). Updates `updated_at` to `CURRENT_TIMESTAMP`.

```json
{
  "name": "Lead Enrichment Pipeline v2",
  "status": "active",
  "nodes": [],
  "edges": []
}
```

**Success Response (`200 OK`):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "userId": "1",
  "name": "Lead Enrichment Pipeline v2",
  "description": "Enriches incoming CRM leads and notifies Slack",
  "status": "active",
  "trigger": "Manual trigger",
  "schedule": "Trigger controlled",
  "errorHandling": "Stop and notify",
  "nodes": [],
  "edges": [],
  "updatedAt": "2026-12-02T06:05:00.000Z"
}
```

**Error Responses:**
* `400 Bad Request` — Invalid UUID format or invalid field values (`name`, `status`, `nodes`, `edges`, etc.).
* `401 Unauthorized` — Missing, invalid, or expired JWT token.
* `403 Forbidden` — `{ "message": "Forbidden: You do not have access to this workflow." }`
* `404 Not Found` — `{ "message": "Workflow not found." }`

---

## 5. Delete Workflow
* **Endpoint:** `DELETE /workflows/:id`
* **Auth Required:** Yes (`Authorization: Bearer <jwt_token>`)

**Success Response (`200 OK`):**
```json
{
  "message": "Workflow deleted successfully"
}
```

**Error Responses:**
* `400 Bad Request` — `{ "message": "Invalid workflow ID format." }`
* `401 Unauthorized` — Missing, invalid, or expired JWT token.
* `403 Forbidden` — `{ "message": "Forbidden: You do not have access to this workflow." }`
* `404 Not Found` — `{ "message": "Workflow not found." }`


---

# FlowForge API Contracts — Registry, Webhooks & Executions (B4–B7)

## 1. Trigger & Action Registries (B4)
* `GET /triggers` — Public catalog `{ "triggers": [...] }` (`manual`, `webhook`, `schedule`)
* `GET /actions` — Public catalog `{ "actions": [...] }` (`api`, `email`, `slack`, `database`, `delay`)
* `GET /registry` — Combined `{ "triggers": [...], "actions": [...], "conditionOperators": [...] }`

## 2. Inbound Webhook Trigger (B4)
* `POST /webhooks/:workflowId`
* Optional header: `x-webhook-secret` (enforced when webhook node configures `config.secret`).
* Returns `202 Accepted`: `{ "message", "executionId", "workflowId", "status": "running", "triggerType": "webhook", "startedAt" }`

## 3. Execute Workflow (B6)
* `POST /workflows/:id/execute` (`Authorization: Bearer <jwt_token>`)
* Body (optional): `{ "triggerType": "manual", "payload": {} }`
* Creates an `executions` row (`status: "running"`), enqueues the job in BullMQ (`flowforge-workflow-executions`), and returns `202 Accepted`.

## 4. Execution History & Step Logs (B7)
* `GET /executions` (`Authorization: Bearer <jwt_token>`, optional `?workflowId=<uuid>`)
* `GET /workflows/:id/executions` (`Authorization: Bearer <jwt_token>`)
* `GET /executions/:id` (`Authorization: Bearer <jwt_token>`)
* `GET /executions/:id/steps` (`Authorization: Bearer <jwt_token>`)

## 5. Internal Engine Reporting (B6–B7)
* Protected by `x-engine-secret: <ENGINE_INTERNAL_SECRET>`.
* `POST /internal/executions/:id/steps` — Upserts real-time `execution_steps` record (`nodeId`, `status`, `input`, `output`, `error`, `duration`, `retryCount`).
* `PATCH /internal/executions/:id/complete` — Finalizes `executions` (`status`: `"success" | "failed"`, `output`, `error`, `durationMs`, `completedAt`, optional batch `steps`).


---

# FlowForge API Contracts — A-Series Capabilities (A1–A8)

## 1. Credentials Vault & HTTP Connector (A1)
* `GET /credentials` (`Authorization: Bearer <jwt_token>`) — Lists owned credentials (`id`, `userId`, `name`, `authType`, `hasSecret`, `createdAt`). Plaintext secrets and `encrypted_payload` are never returned.
* `GET /credentials/:id` (`Authorization: Bearer <jwt_token>`) — Returns metadata for a single owned credential.
* `POST /credentials` (`Authorization: Bearer <jwt_token>`) — Encrypts secret payload with AES-256-GCM (`bearer`, `api_key`, `basic`) and returns `201` credential metadata.
* `PUT /credentials/:id` (`Authorization: Bearer <jwt_token>`) — Updates and re-encrypts an owned credential.
* `DELETE /credentials/:id` (`Authorization: Bearer <jwt_token>`) — Deletes an owned credential (`200 { "message" }`).
* `POST /api-connector/test` (`Authorization: Bearer <jwt_token>`) — Executes outbound HTTP test server-side with SSRF validation, timeout clamping (500–30000ms), per-user rate limiting, and optional `credentialId` or inline `auth`. Returns `{ "ok", "status", "durationMs", "data", "viaConnector": true, "error"? }`.
* `POST /internal/http-connector/execute` (`x-engine-secret: <ENGINE_INTERNAL_SECRET>`) — Runtime proxy called by Engine's `actionExecutor.ts`; resolves `credentialId` or inline `auth`, enforces SSRF/timeout guards, and returns `{ "status", "ok", "headers", "data", "viaConnector": true }`.

## 2. Complex Condition Validation (A2)
* `POST /workflows` & `PUT /workflows/:id` validate condition node configs (`validateConditionNodeConfig`) for:
  * Simple rules (`field`, `operator`, `value`, `expression`)
  * Nested AND/OR rule groups (`config.ruleGroup`: `{ "combinator": "and" | "or", "rules": [...] }`)
  * Multi-branch Switch/Case routing (`config.mode === "switch"`, `config.cases[]`, `config.defaultHandle`)
  * Multi-branch edge `sourceHandle`, `targetHandle`, and `condition` metadata.

## 3. Cron Schedules (A3)
* Saving a workflow with a schedule trigger node (`config.cron`, `config.timezone`, `config.enabled`) automatically syncs the `schedules` table and BullMQ repeatable job (`{ repeat: { pattern: cron, tz: timezone } }`), computing `next_run_at` and firing `triggerType: "scheduled"` executions when workflow `status === "active"`.
* `GET /schedules` (`Authorization: Bearer <jwt_token>`) — Lists user schedules.
* `GET /workflows/:id/schedule` (`Authorization: Bearer <jwt_token>`) — Returns schedule for owned workflow.
* `PUT /workflows/:id/schedule` & `POST /workflows/:id/schedule` (`Authorization: Bearer <jwt_token>`) — Creates/updates `{ "cron", "timezone", "enabled" }` and syncs BullMQ repeatable job.
* `DELETE /workflows/:id/schedule` (`Authorization: Bearer <jwt_token>`) — Removes schedule and BullMQ repeatable job.
* `PATCH /schedules/:id` & `DELETE /schedules/:id` (`Authorization: Bearer <jwt_token>`) — Updates or removes an owned schedule by ID.

## 4. Webhook Event Logging (A4)
* `POST /webhooks/:workflowId` & `GET /webhooks/:workflowId` — Logs every inbound call into `webhook_events` (`method`, `status_code`, `execution_id`, `payload`, `received_at`) and enqueues execution when active/draft and secret matches.
* `GET /workflows/:id/webhooks/events` (`Authorization: Bearer <jwt_token>`) — Returns the 20 most recent `WebhookEventRecord` entries (`[{ "id", "receivedAt", "method", "statusCode", "executionId"?, "payload" }]`).

## 5. Real-Time Execution SSE Stream (A5)
* `GET /executions/:id/stream` (`Authorization: Bearer <jwt_token>` or `?token=<jwt_token>`) — Subscribes to Redis Pub/Sub channel `flowforge:execution:${executionId}` and relays authorized JSON events (`node:started`, `node:completed`, `node:failed`, `node:retrying`, `node:skipped`, `execution:completed`) as `text/event-stream` (`event: <name>\ndata: <json>\n\n`).
* `GET /executions/stream` (`Authorization: Bearer <jwt_token>` or `?token=<jwt_token>`) — Relays user-scoped events from `flowforge:user:${ownerId}:executions`.

## 6. Per-Node Retry Configuration & Tracking (A6)
* `workflows.nodes` preserves per-node retry fields (`retryOnFailure`, `maxRetries`, `backoffStrategy`, `retryDelayMs`, `retryOnErrors`).
* `POST /internal/executions/:id/steps` persists `retry_count` updates sent by Engine when `status === "retrying"` as well as final `success`/`failed` states.

## 7. Templates & AI Recommendations (A7)
* `GET /templates` (`Authorization: Bearer <jwt_token>`) — Returns public seeded starter templates and user custom templates (`Template[]`).
* `POST /templates` (`Authorization: Bearer <jwt_token>`) — Saves a custom template (`201 Template`).
* `POST /templates/:id/clone` (`Authorization: Bearer <jwt_token>`) — Clones `template.definition` (or `steps`) into a new `draft` workflow (`201 Workflow`).
* `GET /templates/recommended` (`Authorization: Bearer <jwt_token>`) — Fetches user workflows, recent executions, and accessible templates, and calls `@flowforge/ai`'s `recommendTemplatesForUser` (`[{ "templateId", "name", "score", "reason", "source" }]`).

## 8. Workflow Lifecycle Management (A8)
* `PATCH /workflows/:id/status` (`Authorization: Bearer <jwt_token>`) — Body `{ "status": "active" | "paused" | "draft" }`; updates DB status and pauses/resumes any BullMQ repeatable schedule.
* `POST /workflows/:id/duplicate` (`Authorization: Bearer <jwt_token>`) — Deep-clones owned workflow (`name + " copy"`, `status: "draft"`, new UUID) with zero execution history (`201 Workflow`).
* `DELETE /workflows/:id` (`Authorization: Bearer <jwt_token>`) — Removes any BullMQ repeatable cron jobs and cascade-deletes executions, steps, schedules, and webhook events (`200 { "message" }`).
