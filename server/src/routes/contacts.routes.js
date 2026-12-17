import { Router } from 'express';
import { createContactsController } from '../controllers/contacts.controller.js';
import { createRequireAuth } from '../middleware/auth.middleware.js';
import {
  createRequireCsrf,
  requireJsonContentType,
} from '../middleware/csrf.middleware.js';

/**
 * Creates the /api/contacts router for updating and deleting contacts by ID.
 */
export function createContactsRouter({
  config,
  authService,
  extensionPairingService,
  contactsService,
}) {
  const router = Router();
  const contactsController = createContactsController({ contactsService });
  const requireAuth = createRequireAuth({
    authService,
    extensionPairingService,
  });
  const requireCsrf = createRequireCsrf({ config });

  router.use(requireAuth);

  router.patch(
    '/:id',
    requireCsrf,
    requireJsonContentType,
    contactsController.update
  );
  router.delete('/:id', requireCsrf, contactsController.remove);

  return router;
}
