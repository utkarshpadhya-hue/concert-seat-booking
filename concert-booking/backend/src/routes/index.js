import { Router } from 'express';
import healthRoutes from './health.routes.js';
import concertRoutes from './concert.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/concerts', concertRoutes);
// Next steps: router.use('/bookings', bookingRoutes);

export default router;
