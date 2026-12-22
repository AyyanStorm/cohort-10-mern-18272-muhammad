import { Router } from 'express';

import sharingController from '../controllers/sharingController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import {
  acceptShareInviteSchema,
  createShareLinkSchema,
  inviteCollaboratorSchema,
  shareResourceQuerySchema,
} from '../validators/sharing.js';

const router = Router();
router.use(authMiddleware);

router.get('/shared', sharingController.listShared);
router.get('/export', validate(shareResourceQuerySchema, 'query'), sharingController.exportShared);
router.post('/links', writeLimiter, validate(createShareLinkSchema), sharingController.createLink);
router.get('/links', validate(shareResourceQuerySchema, 'query'), sharingController.listLinks);
router.delete('/links/:id', writeLimiter, sharingController.revokeLink);
router.post('/collaborators', writeLimiter, validate(inviteCollaboratorSchema), sharingController.inviteCollaborator);
router.get('/collaborators', validate(shareResourceQuerySchema, 'query'), sharingController.listCollaborators);
router.delete('/collaborators/:id', writeLimiter, sharingController.revokeCollaborator);
router.delete('/invites/:id', writeLimiter, sharingController.revokeInvite);
router.post('/invites/accept', writeLimiter, validate(acceptShareInviteSchema), sharingController.acceptInvite);
router.get('/activity', validate(shareResourceQuerySchema, 'query'), sharingController.listActivity);

export default router;
