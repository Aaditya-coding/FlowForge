const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const {
  getExecutionById,
  listExecutionSteps,
  listExecutions,
  streamExecutionEvents,
  streamUserExecutions,
} = require('../controllers/executionController');

router.get('/stream', authMiddleware.streamAuthMiddleware, streamUserExecutions);
router.get('/:id/stream', authMiddleware.streamAuthMiddleware, streamExecutionEvents);

router.use(authMiddleware);

router.get('/', listExecutions);
router.get('/:id/steps', listExecutionSteps);
router.get('/:id', getExecutionById);

module.exports = router;
