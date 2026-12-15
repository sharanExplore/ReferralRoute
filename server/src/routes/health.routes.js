import { Router } from 'express';
import { createHealthController } from '../controllers/health.controller.js';

/**
 * Creates the /api/health router.
 */
export function createHealthRouter(options) {
  const router = Router();
  router.get('/', createHealthController(options));
  return router;
}
