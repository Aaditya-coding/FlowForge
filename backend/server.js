const express = require('express');
const cors = require('cors');
require('dotenv').config();

const authRoutes = require('./routes/authRoutes');
const workflowRoutes = require('./routes/workflowRoutes');
const executionRoutes = require('./routes/executionRoutes');
const webhookRoutes = require('./routes/webhookRoutes');
const internalExecutionRoutes = require('./routes/internalExecutionRoutes');
const registryRoutes = require('./routes/registryRoutes');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Routes
app.use('/auth', authRoutes);
app.use('/workflows', workflowRoutes);
app.use('/executions', executionRoutes);
app.use('/webhooks', webhookRoutes);
app.use('/internal/executions', internalExecutionRoutes);
app.use('/', registryRoutes);

// Health check route (optional, useful for quick browser verification)
app.get('/', (req, res) => {
  res.json({ message: 'FlowForge Auth API is running' });
});

const PORT = process.env.PORT || 5000;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

module.exports = app;