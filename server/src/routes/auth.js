const express = require('express');
const protect = require('../middleware/auth');
const { register, login, getMe } = require('../controllers/authController');

const { loginLimiter, registerLimiter } = require('../middleware/rateLimiters');
const router = express.Router();

router.post('/register', registerLimiter, register);
router.post('/login', loginLimiter, login);
router.get('/me', protect, getMe);

module.exports = router;
