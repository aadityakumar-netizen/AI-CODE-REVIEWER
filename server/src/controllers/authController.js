const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { generateToken } = require('../utils/token');
const PublicError = require('../middleware/publicError');

// Valid bcrypt hash for a fixed dummy password. Always compare for missing users
// so a missing account does not bypass the expensive password verification step.
const DUMMY_HASH = '$2b$10$acKTSrswdfAbWw8YAKKSbuyv6gDVVBlccWfwO71VZLxoQvtRIFka6';

function credentials(body, registering = false) {
  const { email, password } = body || {};
  if (typeof email !== 'string' || typeof password !== 'string') return null;
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || Buffer.byteLength(normalizedEmail, 'utf8') > 254 ||
      /[\u0000-\u001f\u007f\s]/u.test(normalizedEmail) ||
      (registering && !/^[^@]+@[^@]+\.[^@]+$/u.test(normalizedEmail)) ||
      !password.length || Buffer.byteLength(password, 'utf8') > (registering ? 72 : 1024)) return null;
  if (registering && [...password].length < 15) return null;
  return { email: normalizedEmail, password };
}

async function register(req, res, next) {
  const input = credentials(req.body, true);
  if (!input) return next(new PublicError('Enter a valid email and a password of at least 15 characters (up to 72 UTF-8 bytes).', 400));
  try {
    const existing = await User.findOne({ email: input.email });
    if (existing) return next(new PublicError('An account with that email already exists.', 409));
    const user = await User.create(input);
    res.status(201).json({ success: true, data: { email: user.email, token: generateToken(user._id) } });
  } catch (error) {
    if (error.code === 11000) return next(new PublicError('An account with that email already exists.', 409));
    next(error);
  }
}

async function login(req, res, next) {
  const input = credentials(req.body);
  if (!input) return next(new PublicError('Enter a valid email and password.', 400));
  try {
    const user = await User.findOne({ email: input.email }).select('+password');
    const isMatch = user ? await user.comparePassword(input.password) : await bcrypt.compare(input.password, DUMMY_HASH);
    if (!user || !isMatch) return next(new PublicError('Invalid email or password.', 401));
    res.status(200).json({ success: true, data: { email: user.email, token: generateToken(user._id) } });
  } catch (error) {
    next(error);
  }
}

async function getMe(req, res, next) {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return next(new PublicError('User not found.', 404));
    res.status(200).json({ success: true, data: { email: user.email, id: user._id } });
  } catch (error) {
    next(error);
  }
}

module.exports = { register, login, getMe, credentials };
