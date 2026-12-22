import { Router } from 'express';

import * as v1Controller from '../controllers/v1Controller.js';
import { requireApiKey } from '../middlewares/apiKey.js';
import validate, { validateIdParam } from '../middlewares/validate.js';
import { createNoteSchema, listNotesQuerySchema, updateNoteSchema } from '../validators/note.js';
import { createTaskSchema, listTasksQuerySchema, updateTaskSchema } from '../validators/task.js';

const router = Router();
router.get('/', v1Controller.info);
router.get('/me', requireApiKey('profile:read'), v1Controller.me);

router.get('/notes', requireApiKey('notes:read'), validate(listNotesQuerySchema, 'query'), v1Controller.listNotes);
router.post('/notes', requireApiKey('notes:write'), validate(createNoteSchema), v1Controller.createNote);
router.get('/notes/:id', requireApiKey('notes:read'), validateIdParam, v1Controller.getNote);
router.put('/notes/:id', requireApiKey('notes:write'), validateIdParam, validate(updateNoteSchema), v1Controller.updateNote);
router.delete('/notes/:id', requireApiKey('notes:write'), validateIdParam, v1Controller.deleteNote);

router.get('/tasks', requireApiKey('tasks:read'), validate(listTasksQuerySchema, 'query'), v1Controller.listTasks);
router.post('/tasks', requireApiKey('tasks:write'), validate(createTaskSchema), v1Controller.createTask);
router.get('/tasks/:id', requireApiKey('tasks:read'), validateIdParam, v1Controller.getTask);
router.put('/tasks/:id', requireApiKey('tasks:write'), validateIdParam, validate(updateTaskSchema), v1Controller.updateTask);
router.delete('/tasks/:id', requireApiKey('tasks:write'), validateIdParam, v1Controller.deleteTask);

export default router;
