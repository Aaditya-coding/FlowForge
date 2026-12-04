const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const { testApiConnection } = require('../controllers/apiConnectorController');

router.use(authMiddleware);

router.post('/test', testApiConnection);

module.exports = router;
