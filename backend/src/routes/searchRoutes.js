import { Router } from 'express';

import searchController from '../controllers/searchController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate, { validateIdParam } from '../middlewares/validate.js';
import {
  savedSearchCreateSchema,
  savedSearchUpdateSchema,
  searchHistoryCreateSchema,
  searchSuggestionsQuerySchema,
} from '../validators/search.js';

const router = Router();

router.use(authMiddleware);

router.get('/', searchController.listSaved);
router.post('/', writeLimiter, validate(savedSearchCreateSchema), searchController.createSaved);
router.get('/universal', searchController.universal);
router.get('/documents', searchController.documents);
router.get('/history', searchController.listHistory);
router.post('/history', writeLimiter, validate(searchHistoryCreateSchema), searchController.recordHistory);
router.delete('/history', writeLimiter, searchController.clearHistory);
router.get(
  '/suggestions',
  validate(searchSuggestionsQuerySchema, 'query'),
  searchController.suggestions,
);
router.patch(
  '/:id',
  writeLimiter,
  validateIdParam,
  validate(savedSearchUpdateSchema),
  searchController.updateSaved,
);
router.delete('/:id', writeLimiter, validateIdParam, searchController.deleteSaved);

export default router;
