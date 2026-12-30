const express = require('express');
const validateCredentials = require('../middleware/validateCredentials');
const { limitOperation } = require('../middleware/rateLimiters');
const protect = require('../middleware/auth');
const { register, login, getMe } = require('../controllers/authController');

const router = express.Router();

router.post('/register', validateCredentials(true), limitOperation('register'), register);
router.post('/login', validateCredentials(false), limitOperation('login'), login);
router.get('/me', protect, getMe);

module.exports = router;
