const express = require('express');
const router = express.Router();
const internalAuthMiddleware = require('../middleware/internalAuthMiddleware');
const { executeInternalHttpConnector } = require('../controllers/apiConnectorController');

router.use(internalAuthMiddleware);

router.post('/execute', executeInternalHttpConnector);

module.exports = router;
