CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS workflows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'paused')),
  trigger_type VARCHAR(100) NOT NULL DEFAULT 'Manual trigger',
  schedule VARCHAR(100) NOT NULL DEFAULT 'Trigger controlled',
  error_handling VARCHAR(100) NOT NULL DEFAULT 'Stop and notify',
  nodes JSONB NOT NULL DEFAULT '[]'::jsonb,
  edges JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_workflows_user_id ON workflows(user_id);

CREATE TABLE IF NOT EXISTS executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'success', 'failed')),
  trigger_type VARCHAR(50) NOT NULL DEFAULT 'manual',
  trigger_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  output JSONB,
  error TEXT,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_executions_workflow_id ON executions(workflow_id);
CREATE INDEX IF NOT EXISTS idx_executions_user_id ON executions(user_id);

CREATE TABLE IF NOT EXISTS execution_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  execution_id UUID NOT NULL REFERENCES executions(id) ON DELETE CASCADE,
  node_id VARCHAR(255) NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('running', 'success', 'failed', 'retrying', 'skipped')),
  input JSONB,
  output JSONB,
  error TEXT,
  duration INTEGER NOT NULL DEFAULT 0,
  retry_count INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_execution_steps_execution_id ON execution_steps(execution_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_execution_steps_execution_node_unique
  ON execution_steps(execution_id, node_id);


-- A1: Encrypted API Credentials Vault
CREATE TABLE IF NOT EXISTS credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  auth_type VARCHAR(20) NOT NULL CHECK (auth_type IN ('bearer', 'api_key', 'basic')),
  encrypted_payload TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_credentials_user_id ON credentials(user_id);

-- A3: Workflow Cron Schedules
CREATE TABLE IF NOT EXISTS schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID UNIQUE NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cron TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  enabled BOOLEAN NOT NULL DEFAULT true,
  next_run_at TIMESTAMPTZ,
  last_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_schedules_user_id ON schedules(user_id);

-- A4: Inbound Webhook Event Logs
CREATE TABLE IF NOT EXISTS webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  method VARCHAR(16) NOT NULL,
  status_code INTEGER NOT NULL,
  execution_id UUID,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_workflow_received
  ON webhook_events(workflow_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_events_user_id ON webhook_events(user_id);

-- A7: Workflow Templates (Public Starter + User Custom)
CREATE TABLE IF NOT EXISTS templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category VARCHAR(100) NOT NULL DEFAULT 'Operations',
  phase INTEGER NOT NULL DEFAULT 2,
  trigger_type VARCHAR(100) NOT NULL DEFAULT 'Manual trigger',
  node_count INTEGER NOT NULL DEFAULT 0,
  tags TEXT[] NOT NULL DEFAULT '{}'::text[],
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  connections JSONB NOT NULL DEFAULT '[]'::jsonb,
  definition JSONB,
  is_public BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_templates_user_id ON templates(user_id);
CREATE INDEX IF NOT EXISTS idx_templates_is_public ON templates(is_public);

-- Seed default starter templates idempotently
INSERT INTO templates (
  id, user_id, name, description, category, phase, trigger_type, node_count, tags, steps, connections, definition, is_public
) VALUES
  (
    '10000000-0000-4000-8000-000000000001',
    NULL,
    'Support request triage',
    'Classify urgency and route each request to the right queue.',
    'Support',
    3,
    'Inbound webhook',
    5,
    ARRAY['AI', 'Routing', 'SLA'],
    '[{"label":"Receive request","type":"trigger"},{"label":"Classify urgency","type":"agent"},{"label":"Urgent?","type":"condition"},{"label":"Alert support","type":"action"},{"label":"Log request","type":"action"}]'::jsonb,
    '["Support form","Team messaging"]'::jsonb,
    NULL,
    true
  ),
  (
    '10000000-0000-4000-8000-000000000002',
    NULL,
    'Customer feedback follow-up',
    'Detect unhappy responses and create a follow-up task.',
    'Support',
    2,
    'New form submission',
    4,
    ARRAY['Feedback', 'Recovery'],
    '[{"label":"New feedback","type":"trigger"},{"label":"Check sentiment","type":"condition"},{"label":"Create follow-up","type":"action"},{"label":"Notify owner","type":"action"}]'::jsonb,
    '["Feedback form","Task manager"]'::jsonb,
    NULL,
    true
  ),
  (
    '10000000-0000-4000-8000-000000000003',
    NULL,
    'Weekly campaign digest',
    'Collect campaign metrics and email a concise weekly report.',
    'Marketing',
    2,
    'Monday schedule',
    4,
    ARRAY['Reporting', 'Email'],
    '[{"label":"Monday 9:00","type":"trigger"},{"label":"Fetch campaign data","type":"api"},{"label":"Build summary","type":"action"},{"label":"Email report","type":"action"}]'::jsonb,
    '["Analytics API","Email"]'::jsonb,
    NULL,
    true
  ),
  (
    '10000000-0000-4000-8000-000000000004',
    NULL,
    'Qualified lead routing',
    'Score new leads and send qualified prospects to sales.',
    'Marketing',
    3,
    'Inbound webhook',
    5,
    ARRAY['Leads', 'AI', 'CRM'],
    '[{"label":"Capture lead","type":"trigger"},{"label":"Enrich company","type":"api"},{"label":"Score lead","type":"agent"},{"label":"Qualified?","type":"condition"},{"label":"Create CRM record","type":"action"}]'::jsonb,
    '["Lead form","CRM"]'::jsonb,
    NULL,
    true
  ),
  (
    '10000000-0000-4000-8000-000000000005',
    NULL,
    'Invoice approval path',
    'Validate invoices and route high-value requests for approval.',
    'Operations',
    2,
    'New form submission',
    5,
    ARRAY['Finance', 'Approvals'],
    '[{"label":"New invoice","type":"trigger"},{"label":"Validate fields","type":"condition"},{"label":"Above threshold?","type":"condition"},{"label":"Request approval","type":"action"},{"label":"Archive invoice","type":"action"}]'::jsonb,
    '["Invoice form","Database"]'::jsonb,
    NULL,
    true
  ),
  (
    '10000000-0000-4000-8000-000000000006',
    NULL,
    'Member onboarding',
    'Create a repeatable welcome checklist for every new member.',
    'Students',
    1,
    'Manual trigger',
    4,
    ARRAY['Clubs', 'Onboarding'],
    '[{"label":"New member","type":"trigger"},{"label":"Create checklist","type":"action"},{"label":"Send welcome email","type":"action"},{"label":"Notify committee","type":"action"}]'::jsonb,
    '["Email","Member directory"]'::jsonb,
    NULL,
    true
  ),
  (
    '10000000-0000-4000-8000-000000000007',
    NULL,
    'Event reminder sequence',
    'Send timely reminders before a student event begins.',
    'Students',
    1,
    'Schedule',
    3,
    ARRAY['Events', 'Reminders'],
    '[{"label":"Before event","type":"trigger"},{"label":"Load attendees","type":"api"},{"label":"Send reminders","type":"action"}]'::jsonb,
    '["Calendar","Email"]'::jsonb,
    NULL,
    true
  ),
  (
    '10000000-0000-4000-8000-000000000008',
    NULL,
    'API health monitor',
    'Check an endpoint and alert the team when reliability drops.',
    'Developers',
    2,
    'Schedule',
    4,
    ARRAY['API', 'Monitoring'],
    '[{"label":"Every five minutes","type":"trigger"},{"label":"Check endpoint","type":"api"},{"label":"Healthy?","type":"condition"},{"label":"Alert developers","type":"action"}]'::jsonb,
    '["HTTP endpoint","Team messaging"]'::jsonb,
    NULL,
    true
  ),
  (
    '10000000-0000-4000-8000-000000000009',
    NULL,
    'Release notes publisher',
    'Turn merged changes into a structured release summary.',
    'Developers',
    3,
    'Inbound webhook',
    4,
    ARRAY['AI', 'Releases'],
    '[{"label":"Release created","type":"trigger"},{"label":"Fetch merged changes","type":"api"},{"label":"Summarize changes","type":"agent"},{"label":"Publish notes","type":"action"}]'::jsonb,
    '["Source control","Documentation"]'::jsonb,
    NULL,
    true
  ),
  (
    '10000000-0000-4000-8000-000000000010',
    NULL,
    'AI document classifier',
    'Classify incoming documents and file them by topic.',
    'AI',
    3,
    'Inbound webhook',
    5,
    ARRAY['AI', 'Documents', 'Classification'],
    '[{"label":"Document uploaded","type":"trigger"},{"label":"Extract content","type":"api"},{"label":"Classify document","type":"agent"},{"label":"Choose folder","type":"condition"},{"label":"Save document","type":"action"}]'::jsonb,
    '["Document storage","AI provider"]'::jsonb,
    NULL,
    true
  )
ON CONFLICT (id) DO NOTHING;