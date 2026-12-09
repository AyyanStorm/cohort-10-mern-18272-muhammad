import { Router } from 'express';

import noteController from '../controllers/noteController.js';
import authMiddleware from '../middlewares/auth.js';
import validate, { validateIdParam } from '../middlewares/validate.js';
import { createNoteSchema, listNotesQuerySchema, updateNoteSchema } from '../validators/note.js';

const router = Router();

router.use(authMiddleware);

router.get('/', validate(listNotesQuerySchema, 'query'), noteController.list);
router.post('/', validate(createNoteSchema), noteController.create);
router.get('/:id', validateIdParam, noteController.get);
router.put('/:id', validateIdParam, validate(updateNoteSchema), noteController.update);
router.delete('/:id', validateIdParam, noteController.remove);

export default router;
