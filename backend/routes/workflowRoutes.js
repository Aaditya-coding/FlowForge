const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const {
  listWorkflows,
  getWorkflowById,
  createWorkflow,
  updateWorkflow,
  deleteWorkflow,
} = require('../controllers/workflowController');
const {
  executeWorkflow,
  listWorkflowExecutions,
} = require('../controllers/executionController');

router.use(authMiddleware);

router.get('/', listWorkflows);
router.post('/:id/execute', executeWorkflow);
router.get('/:id/executions', listWorkflowExecutions);
router.get('/:id', getWorkflowById);
router.post('/', createWorkflow);
router.put('/:id', updateWorkflow);
router.delete('/:id', deleteWorkflow);

module.exports = router;
