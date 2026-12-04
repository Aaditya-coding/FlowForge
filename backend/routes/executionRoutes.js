const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const {
  getExecutionById,
  listExecutionSteps,
  listExecutions,
} = require('../controllers/executionController');

router.use(authMiddleware);

router.get('/', listExecutions);
router.get('/:id/steps', listExecutionSteps);
router.get('/:id', getExecutionById);

module.exports = router;
