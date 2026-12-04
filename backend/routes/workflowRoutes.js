const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const {
  listWorkflows,
  getWorkflowById,
  createWorkflow,
  updateWorkflow,
  updateWorkflowStatus,
  duplicateWorkflow,
  deleteWorkflow,
} = require('../controllers/workflowController');
const {
  executeWorkflow,
  listWorkflowExecutions,
  listWebhookEvents,
} = require('../controllers/executionController');
const {
  deleteWorkflowSchedule,
  getWorkflowSchedule,
  upsertWorkflowSchedule,
} = require('../controllers/scheduleController');

router.use(authMiddleware);

router.get('/', listWorkflows);
router.post('/:id/execute', executeWorkflow);
router.post('/:id/duplicate', duplicateWorkflow);
router.patch('/:id/status', updateWorkflowStatus);
router.get('/:id/executions', listWorkflowExecutions);
router.get('/:id/webhooks/events', listWebhookEvents);
router.get('/:id/schedule', getWorkflowSchedule);
router.put('/:id/schedule', upsertWorkflowSchedule);
router.post('/:id/schedule', upsertWorkflowSchedule);
router.delete('/:id/schedule', deleteWorkflowSchedule);
router.get('/:id', getWorkflowById);
router.post('/', createWorkflow);
router.put('/:id', updateWorkflow);
router.delete('/:id', deleteWorkflow);

module.exports = router;
