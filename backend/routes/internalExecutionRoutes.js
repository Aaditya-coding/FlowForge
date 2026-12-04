const express = require('express');
const router = express.Router();
const internalAuthMiddleware = require('../middleware/internalAuthMiddleware');
const {
  completeExecution,
  reportExecutionStep,
} = require('../controllers/executionController');

router.use(internalAuthMiddleware);

router.post('/:id/steps', reportExecutionStep);
router.patch('/:id/complete', completeExecution);

module.exports = router;
