import { Router } from 'express';

import noteController from '../controllers/noteController.js';
import authMiddleware from '../middlewares/auth.js';
import jsonUpload from '../middlewares/upload.js';
import validate, { validateIdParam } from '../middlewares/validate.js';
import { aiAcceptSchema } from '../validators/ai.js';
import { createNoteSchema, listNotesQuerySchema, updateNoteSchema } from '../validators/note.js';

const router = Router();

router.use(authMiddleware);

router.get('/', validate(listNotesQuerySchema, 'query'), noteController.list);
router.post('/', validate(createNoteSchema), noteController.create);
router.get('/export', noteController.exportNotes);
router.post('/import', jsonUpload.single('file'), noteController.importNotes);
router.get('/:id', validateIdParam, noteController.get);
router.put('/:id', validateIdParam, validate(updateNoteSchema), noteController.update);
router.delete('/:id', validateIdParam, noteController.remove);
router.post('/:id/ai/accept', validateIdParam, validate(aiAcceptSchema), noteController.acceptAi);
router.post('/:id/ai/dismiss', validateIdParam, noteController.dismissAi);
router.post('/:id/ai/refresh', validateIdParam, noteController.refreshAi);

export default router;
