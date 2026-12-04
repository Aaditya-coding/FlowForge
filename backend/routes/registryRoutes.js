const express = require('express');
const router = express.Router();
const { getRegistry, listActions, listTriggers } = require('../controllers/registryController');

router.get('/triggers', listTriggers);
router.get('/actions', listActions);
router.get('/registry', getRegistry);

module.exports = router;
