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
