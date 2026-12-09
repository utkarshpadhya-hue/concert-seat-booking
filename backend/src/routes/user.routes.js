import { Router } from 'express';
import { changePassword, updateProfile } from '../controllers/user.controller.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router();

// Both endpoints check the current password, so they get the same guessing protection as login.
const passwordLimiter = createRateLimiter({
  max: env.authRateLimitMax,
  windowMs: env.authRateLimitWindowMs,
  message: 'Too many attempts. Please wait a few minutes and try again.',
});

router.use(requireAuth);
router.patch('/me', passwordLimiter, updateProfile);
router.put('/me/password', passwordLimiter, changePassword);

export default router;
