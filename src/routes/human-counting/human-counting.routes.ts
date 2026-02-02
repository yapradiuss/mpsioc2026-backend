import { Router } from 'express';
import {
  getHumanCountingLast7Days,
  getHumanCountingSummary,
  getHumanCountingStructure,
  getHumanCountingLocations,
} from './human-counting.controller';

const router = Router();

// Get all locations from human table
router.get('/locations', getHumanCountingLocations);

// Get human counting data for last 7 days (for chart)
router.get('/last-7-days', getHumanCountingLast7Days);

// Get human counting summary
router.get('/summary', getHumanCountingSummary);

// Get database structure info
router.get('/structure', getHumanCountingStructure);

export default router;
