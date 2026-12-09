import { Router } from 'express';
import { login, logout, me, register } from '../controllers/auth.controller.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router();

// Register and login are the endpoints worth guessing against, so they are rate limited.
const authLimiter = createRateLimiter({
  max: env.authRateLimitMax,
  windowMs: env.authRateLimitWindowMs,
  message: 'Too many attempts. Please wait a few minutes and try again.',
});

router.post('/register', authLimiter, register);
router.post('/login', authLimiter, login);
router.get('/me', requireAuth, me);
router.post('/logout', requireAuth, logout);

export default router;
