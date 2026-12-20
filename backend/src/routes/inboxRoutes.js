import { Router } from 'express';

import inboxController from '../controllers/inboxController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import { fileUpload } from '../middlewares/upload.js';
import validate from '../middlewares/validate.js';
import {
  createInboxSchema,
  listInboxQuerySchema,
  organizeInboxSchema,
  updateInboxSchema,
  validateInboxIdParam,
} from '../validators/inbox.js';

const router = Router();

router.use(authMiddleware);

router.get('/', validate(listInboxQuerySchema, 'query'), inboxController.list);
router.get('/counts', inboxController.counts);
router.post('/', writeLimiter, validate(createInboxSchema), inboxController.create);
router.post('/files', writeLimiter, fileUpload.single('file'), inboxController.uploadFile);
router.get('/:id/file', validateInboxIdParam, inboxController.getFile);
router.get('/:id', validateInboxIdParam, inboxController.get);
router.patch(
  '/:id',
  writeLimiter,
  validateInboxIdParam,
  validate(updateInboxSchema),
  inboxController.update,
);
router.post(
  '/:id/organize',
  writeLimiter,
  validateInboxIdParam,
  validate(organizeInboxSchema),
  inboxController.organize,
);
router.delete('/:id', writeLimiter, validateInboxIdParam, inboxController.remove);

export default router;
