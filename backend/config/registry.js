const CONDITION_OPERATORS = [
  'equals',
  'not_equals',
  'greater_than',
  'greater_or_equal',
  'less_than',
  'less_or_equal',
  'contains',
  'not_contains',
  'exists',
];

const TRIGGER_REGISTRY = [
  {
    type: 'manual',
    nodeType: 'trigger',
    label: 'Manual',
    description: 'Start this workflow immediately from the builder or API.',
    configSchema: {
      payload: {
        type: 'json',
        label: 'Default payload',
        required: false,
        default: {},
      },
    },
  },
  {
    type: 'webhook',
    nodeType: 'trigger',
    label: 'Webhook',
    description: 'Trigger execution when an inbound HTTP request arrives.',
    configSchema: {
      path: {
        type: 'string',
        label: 'Webhook path',
        required: true,
        default: '/incoming',
      },
      method: {
        type: 'string',
        label: 'HTTP method',
        required: false,
        enum: ['POST', 'GET'],
        default: 'POST',
      },
      secret: {
        type: 'string',
        label: 'Shared secret (x-webhook-secret)',
        required: false,
        default: '',
      },
    },
  },
  {
    type: 'schedule',
    nodeType: 'trigger',
    label: 'Schedule',
    description: 'Run execution on a recurring cron schedule.',
    configSchema: {
      interval: {
        type: 'string',
        label: 'Interval preset',
        required: false,
        enum: ['Every minute', 'Every hour', 'Every weekday', 'Custom cron'],
        default: 'Every weekday',
      },
      cron: {
        type: 'string',
        label: 'Cron expression',
        required: true,
        default: '0 9 * * 1-5',
      },
    },
  },
];

const ACTION_REGISTRY = [
  {
    type: 'api',
    nodeType: 'api',
    label: 'HTTP / API request',
    description: 'Send an outbound HTTP request and pass response JSON downstream.',
    configSchema: {
      method: {
        type: 'string',
        label: 'Method',
        required: true,
        enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
        default: 'GET',
      },
      url: {
        type: 'string',
        label: 'URL',
        required: true,
        default: '',
      },
      headers: {
        type: 'json',
        label: 'Headers JSON',
        required: false,
        default: '{}',
      },
      body: {
        type: 'json',
        label: 'Request body',
        required: false,
        default: '{}',
      },
    },
  },
  {
    type: 'email',
    nodeType: 'action',
    label: 'Send email',
    description: 'Send an email notification to a target address.',
    configSchema: {
      to: { type: 'string', label: 'Recipient email', required: true, default: '' },
      subject: { type: 'string', label: 'Subject', required: true, default: '' },
      body: { type: 'string', label: 'Message body', required: false, default: '' },
    },
  },
  {
    type: 'slack',
    nodeType: 'action',
    label: 'Slack message',
    description: 'Post a formatted alert to a Slack channel or webhook.',
    configSchema: {
      channel: { type: 'string', label: 'Channel', required: true, default: '#automation' },
      message: { type: 'string', label: 'Message text', required: false, default: '' },
      webhookUrl: { type: 'string', label: 'Incoming webhook URL', required: false, default: '' },
    },
  },
  {
    type: 'database',
    nodeType: 'action',
    label: 'Write to sheet / database',
    description: 'Append or update structured execution output records.',
    configSchema: {
      destination: {
        type: 'string',
        label: 'Target table or sheet',
        required: true,
        default: 'Workflow records',
      },
      operation: {
        type: 'string',
        label: 'Operation',
        required: false,
        enum: ['insert', 'upsert', 'append'],
        default: 'insert',
      },
    },
  },
  {
    type: 'delay',
    nodeType: 'action',
    label: 'Delay',
    description: 'Pause workflow execution for a bounded duration.',
    configSchema: {
      duration: { type: 'string', label: 'Duration', required: true, default: '500ms' },
    },
  },
];

module.exports = {
  CONDITION_OPERATORS,
  TRIGGER_REGISTRY,
  ACTION_REGISTRY,
};
