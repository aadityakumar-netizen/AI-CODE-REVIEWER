const connectDB = require('./config/db');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const env = require('./config/env');
const isAllowedOrigin = require('./config/cors');

const errorHandler = require('./middleware/errorHandler');
const notFound = require('./middleware/notFound');
const PublicError = require('./middleware/publicError');
const { generalLimiter } = require('./middleware/rateLimiters');

const app = express();

app.use(helmet());
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

app.use(
  cors({
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin, env)) return callback(null, true);
      return callback(new PublicError('CORS origin not allowed.', 403));
    },
  })
);

app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Server is running.',
  });
});


// Health polling is cheap and should not consume review/API rate limits.
app.use(generalLimiter);
app.use(express.json({ limit: '1mb' }));

// Ensure MongoDB is connected before database-dependent API routes.
if (process.env.NODE_ENV !== 'test') {
  app.use('/api', async (req, res, next) => {
    try {
      await connectDB();
      next();
    } catch (error) {
      next(new PublicError('The database is temporarily unavailable. Please try again later.', 503));
    }
  });
}
app.use('/api/guest-reviews', require('./routes/guestReviews'));
app.use('/api/reviews', require('./routes/reviews'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/github', require('./routes/github'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;

