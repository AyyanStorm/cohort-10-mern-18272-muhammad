import { Router } from 'express';

import transcriptController from '../controllers/transcriptController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import {
  createTranscriptSchema,
  transcribeSchema,
  updateTranscriptSchema,
  validateAttachmentIdParam,
  validateTranscriptIdParam,
} from '../validators/transcript.js';

const router = Router();
router.use(authMiddleware);
router.get('/providers', transcriptController.providers);
router.get('/', transcriptController.list);
router.get('/attachment/:id', validateAttachmentIdParam, transcriptController.forAttachment);
router.post('/', writeLimiter, validate(createTranscriptSchema), transcriptController.create);
router.patch('/:id', writeLimiter, validateTranscriptIdParam, validate(updateTranscriptSchema), transcriptController.update);
router.delete('/:id', writeLimiter, validateTranscriptIdParam, transcriptController.remove);
router.post('/:id/transcribe', writeLimiter, validateTranscriptIdParam, validate(transcribeSchema), transcriptController.transcribe);
export default router;
