import { Router } from 'express';
import { cancelMyBooking, createBooking, getMyBooking, listMyBookings, payForBooking } from '../controllers/booking.controller.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// Every booking route needs a logged-in user.
router.use(requireAuth);

router.post('/', createBooking); // hold seats (booking starts PENDING)
router.get('/', listMyBookings);
router.get('/:reference', getMyBooking);
router.post('/:reference/pay', payForBooking); // simulated payment; confirms the booking when approved
router.post('/:reference/cancel', cancelMyBooking); // release an unpaid hold

export default router;
