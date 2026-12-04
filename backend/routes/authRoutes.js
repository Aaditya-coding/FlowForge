const express = require('express');
const router = express.Router();
const { register, login, logout, getMe, forgotPassword } = require('../controllers/authController');
const { getProviders, startOAuth, handleOAuthCallback } = require('../controllers/oauthController');
const authMiddleware = require('../middleware/authMiddleware');

router.post('/register', register);
router.post('/login', login);
router.post('/logout', logout);
router.get('/me', authMiddleware, getMe);
router.post('/forgot-password', forgotPassword);

router.get('/providers', getProviders);
router.get('/oauth/:provider', startOAuth);
router.get('/oauth/:provider/callback', handleOAuthCallback);

module.exports = router;