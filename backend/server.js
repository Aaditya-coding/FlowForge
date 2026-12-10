const express = require('express');
const cors = require('cors');
require('dotenv').config();

const db = require('./config/db');
const { ensureSchema } = require('./db/ensureSchema');
const authRoutes = require('./routes/authRoutes');
const workflowRoutes = require('./routes/workflowRoutes');
const executionRoutes = require('./routes/executionRoutes');
const webhookRoutes = require('./routes/webhookRoutes');
const internalExecutionRoutes = require('./routes/internalExecutionRoutes');
const internalConnectorRoutes = require('./routes/internalConnectorRoutes');
const registryRoutes = require('./routes/registryRoutes');
const templateRoutes = require('./routes/templateRoutes');
const scheduleRoutes = require('./routes/scheduleRoutes');
const credentialRoutes = require('./routes/credentialRoutes');
const apiConnectorRoutes = require('./routes/apiConnectorRoutes');
const { scheduleQueueClient } = require('./config/queue');
const { handleScheduledTick } = require('./controllers/scheduleController');

const app = express();
app.set('trust proxy', 1);

function buildCorsOptions() {
  const rawOrigin = String(process.env.CORS_ORIGIN || '').trim();
  if (!rawOrigin || rawOrigin === '*') {
    return undefined;
  }
  const allowedOrigins = new Set(
    rawOrigin
      .split(',')
      .map((entry) => entry.trim().replace(/\/+$/, ''))
      .filter(Boolean)
  );
  return {
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, '');
      if (allowedOrigins.has(normalized)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin '${origin}' not allowed by CORS`));
    },
  };
}

// Middleware
app.use(cors(buildCorsOptions()));
app.use(express.json());

// Routes
app.use('/auth', authRoutes);
app.use('/workflows', workflowRoutes);
app.use('/executions', executionRoutes);
app.use('/webhooks', webhookRoutes);
app.use('/internal/executions', internalExecutionRoutes);
app.use('/internal/http-connector', internalConnectorRoutes);
app.use('/templates', templateRoutes);
app.use('/schedules', scheduleRoutes);
app.use('/credentials', credentialRoutes);
app.use('/api-connector', apiConnectorRoutes);
app.use('/', registryRoutes);

// Root & UptimeRobot / Render health check endpoints
app.get('/', (req, res) => {
  res.json({ message: 'FlowForge API is running', health: '/health' });
});

app.get('/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    return res.status(200).json({
      ok: true,
      status: 'healthy',
      service: 'flowforge-backend',
      db: 'connected',
      uptimeSec: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return res.status(503).json({
      ok: false,
      status: 'degraded',
      service: 'flowforge-backend',
      db: 'disconnected',
      error: error instanceof Error ? error.message : 'Database health check failed.',
      timestamp: new Date().toISOString(),
    });
  }
});

const PORT = process.env.PORT || 5000;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });

  ensureSchema()
    .then((result) => {
      if (result.initialized) {
        console.log('[backend] PostgreSQL schema verified/initialized');
      }
      scheduleQueueClient.startScheduleWorker(handleScheduledTick);
    })
    .catch((err) => {
      const detail =
        err?.message ||
        (Array.isArray(err?.errors) ? err.errors.map((e) => e.message).join('; ') : '') ||
        String(err);
      console.error('[backend] Schema initialization warning:', detail);
      scheduleQueueClient.startScheduleWorker(handleScheduledTick);
    });
}

module.exports = app;
