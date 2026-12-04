const express = require('express');
const router = express.Router();
const { handleInboundWebhook } = require('../controllers/executionController');

router.post('/:workflowId', handleInboundWebhook);
router.get('/:workflowId', handleInboundWebhook);

module.exports = router;
