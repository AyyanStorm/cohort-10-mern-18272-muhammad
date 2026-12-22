import express from 'express';

import * as collabController from '../controllers/collabController.js';
import authenticate from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate, { validateIdParam } from '../middlewares/validate.js';
import { createCommentSchema, createSnapshotSchema } from '../validators/collab.js';

const router = express.Router();
router.use(authenticate);

router.get('/notes/:id/comments', validateIdParam, collabController.listComments);
router.post('/notes/:id/comments', writeLimiter, validateIdParam, validate(createCommentSchema), collabController.createComment);
router.delete('/notes/:id/comments/:commentId', writeLimiter, validateIdParam, collabController.deleteComment);
router.get('/notes/:id/snapshots', validateIdParam, collabController.listSnapshots);
router.post('/notes/:id/snapshots', writeLimiter, validateIdParam, validate(createSnapshotSchema), collabController.createSnapshot);
router.post('/notes/:id/snapshots/:snapshotId/restore', writeLimiter, validateIdParam, collabController.restoreSnapshot);

export default router;
