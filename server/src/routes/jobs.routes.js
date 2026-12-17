import { Router } from 'express';
import { createJobsController } from '../controllers/jobs.controller.js';
import { createContactsController } from '../controllers/contacts.controller.js';
import { createRequireAuth } from '../middleware/auth.middleware.js';
import {
  createRequireCsrf,
  requireJsonContentType,
} from '../middleware/csrf.middleware.js';

/**
 * Creates the /api/jobs router including nested /api/jobs/:jobId/contacts endpoints.
 */
export function createJobsRouter({
  config,
  authService,
  extensionPairingService,
  jobsService,
  contactsService,
}) {
  const router = Router();
  const jobsController = createJobsController({ jobsService });
  const contactsController = createContactsController({ contactsService });
  const requireAuth = createRequireAuth({
    authService,
    extensionPairingService,
  });
  const requireCsrf = createRequireCsrf({ config });

  router.use(requireAuth);

  router.get('/', jobsController.list);
  router.post('/', requireCsrf, requireJsonContentType, jobsController.create);
  router.get('/:id', jobsController.getById);
  router.patch(
    '/:id',
    requireCsrf,
    requireJsonContentType,
    jobsController.update
  );
  router.delete('/:id', requireCsrf, jobsController.remove);

  router.get('/:jobId/contacts', contactsController.listForJob);
  router.post(
    '/:jobId/contacts',
    requireCsrf,
    requireJsonContentType,
    contactsController.createForJob
  );

  return router;
}
