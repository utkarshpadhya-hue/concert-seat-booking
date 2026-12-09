import { Router } from 'express';
import healthRoutes from './health.routes.js';
import concertRoutes from './concert.routes.js';
import authRoutes from './auth.routes.js';
import userRoutes from './user.routes.js';
import bookingRoutes from './booking.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/concerts', concertRoutes);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/bookings', bookingRoutes);

export default router;
