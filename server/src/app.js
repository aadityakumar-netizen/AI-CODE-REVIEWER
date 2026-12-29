const connectDB = require('./config/db');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const env = require('./config/env');
const isAllowedOrigin = require('./config/cors');

const errorHandler = require('./middleware/errorHandler');
const notFound = require('./middleware/notFound');
const { generalLimiter } = require('./middleware/rateLimiters');

const app = express();

app.use(helmet());

app.use(
  cors({
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin, env)) return callback(null, true);
      const error = new Error('CORS origin not allowed.');
      error.statusCode = 403;
      return callback(error);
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
      console.error('MongoDB connection failed:', error.message);
      next(error);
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

