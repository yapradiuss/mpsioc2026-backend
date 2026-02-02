import { Router } from 'express';
import {
  getVehicleCountingLast7Days,
  getVehicleCountingSummary,
  getVehicleCountingStructure,
} from './vehicle-counting.controller';

const router = Router();

// Get vehicle counting data for last 7 days (for chart)
router.get('/last-7-days', getVehicleCountingLast7Days);

// Get vehicle counting summary
router.get('/summary', getVehicleCountingSummary);

// Get database structure info
router.get('/structure', getVehicleCountingStructure);

export default router;
