import { Router } from 'express';
import { getConcert, listConcerts, listConcertSeats } from '../controllers/concert.controller.js';

const router = Router();

router.get('/', listConcerts);
router.get('/:id', getConcert);
router.get('/:id/seats', listConcertSeats);

export default router;
