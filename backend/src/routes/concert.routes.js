import { Router } from 'express';
import { releaseHolds } from '../middleware/releaseHolds.js';
import { getConcert, listConcerts, listConcertSeats } from '../controllers/concert.controller.js';

const router = Router();

router.use(releaseHolds);

router.get('/', listConcerts);
router.get('/:id', getConcert);
router.get('/:id/seats', listConcertSeats);

export default router;
