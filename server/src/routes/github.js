const express = require('express');
const protect = require('../middleware/auth');
const { getRepository } = require('../controllers/githubController');
const { getIntegration, createIntegration, revokeIntegration, reviewPullFile } = require('../controllers/prIntegrationController');
const { repositoryLimiter } = require('../middleware/rateLimiters');
const router = express.Router();
// Machine credentials are separate from account JWTs.
router.post('/pull-review', reviewPullFile);
router.use(protect);
router.get('/repository', repositoryLimiter, getRepository);
router.get('/automation', getIntegration);
router.post('/automation', createIntegration);
router.delete('/automation', revokeIntegration);
module.exports = router;
