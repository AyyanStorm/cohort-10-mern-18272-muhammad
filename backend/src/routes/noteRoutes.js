import { Router } from 'express';

import attachmentController from '../controllers/attachmentController.js';
import noteController from '../controllers/noteController.js';
import moderationController from '../controllers/moderationController.js';
import tagController from '../controllers/tagController.js';
import authMiddleware from '../middlewares/auth.js';
import { requirePermission } from '../middlewares/rbac.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import jsonUpload, { imageUpload, fileUpload } from '../middlewares/upload.js';
import validate, { validateIdParam } from '../middlewares/validate.js';
import { aiAcceptSchema } from '../validators/ai.js';
import {
  bulkNoteSchema,
  createNoteSchema,
  listNotesQuerySchema,
  reorderNotesSchema,
  updateNoteSchema,
} from '../validators/note.js';
import { noteLockSchema } from '../validators/template.js';
import { noteTagSchema } from '../validators/tag.js';

const router = Router();

router.use(authMiddleware);

// Reads are unlimited; every endpoint that changes something goes through the
// per-user write limiter.
router.get('/', validate(listNotesQuerySchema, 'query'), noteController.list);
router.post('/', writeLimiter, validate(createNoteSchema), noteController.create);
router.get('/export', noteController.exportNotes);
router.post('/import', writeLimiter, jsonUpload.single('file'), noteController.importNotes);
router.post('/bulk', writeLimiter, validate(bulkNoteSchema), noteController.bulk);
router.post(
  '/reorder',
  writeLimiter,
  validate(reorderNotesSchema),
  noteController.reorder,
);
router.get('/counts', noteController.counts);
router.post('/:id/share', writeLimiter, validateIdParam, requirePermission('share:own:*'), moderationController.createShare);
router.get('/:id/shares', validateIdParam, requirePermission('share:own:*'), moderationController.listOwnShares);
router.delete('/:id/shares/:shareId', writeLimiter, validateIdParam, requirePermission('share:own:*'), moderationController.revokeOwnShare);
router.get('/:id', validateIdParam, noteController.get);
router.put('/:id', writeLimiter, validateIdParam, validate(updateNoteSchema), noteController.update);
router.delete('/:id', writeLimiter, validateIdParam, noteController.remove);
router.post('/:id/restore', writeLimiter, validateIdParam, noteController.restore);
router.post('/:id/duplicate', writeLimiter, validateIdParam, noteController.duplicate);
router.post('/:id/lock', writeLimiter, validateIdParam, validate(noteLockSchema), noteController.lock);
router.post('/:id/unlock', writeLimiter, validateIdParam, validate(noteLockSchema), noteController.unlock);
router.get('/:id/export/docx', validateIdParam, noteController.exportDocx);
router.get('/:id/versions', validateIdParam, noteController.listVersions);
router.post(
  '/:id/versions/:versionId/restore',
  writeLimiter,
  validateIdParam,
  noteController.restoreVersion,
);
router.delete('/:id/permanent', writeLimiter, validateIdParam, noteController.permanentRemove);
router.post('/:id/attachments', writeLimiter, validateIdParam, imageUpload.single('image'), attachmentController.upload);
router.get('/:id/attachments', validateIdParam, attachmentController.list);
router.post('/:id/files', writeLimiter, validateIdParam, fileUpload.single('file'), attachmentController.uploadFile);
router.delete('/:id/files/:attachmentId', writeLimiter, validateIdParam, attachmentController.remove);
router.post('/:id/tags', writeLimiter, validateIdParam, validate(noteTagSchema), tagController.attachToNote);
router.delete('/:id/tags/:tagId', writeLimiter, validateIdParam, tagController.detachFromNote);
router.post('/:id/ai/accept', writeLimiter, validateIdParam, validate(aiAcceptSchema), noteController.acceptAi);
router.post('/:id/ai/dismiss', writeLimiter, validateIdParam, noteController.dismissAi);
router.post('/:id/ai/refresh', writeLimiter, validateIdParam, noteController.refreshAi);

export default router;
