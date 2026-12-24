import { Router } from 'express';

import databaseController from '../controllers/databaseController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import { jsonUpload } from '../middlewares/upload.js';
import validate from '../middlewares/validate.js';
import {
  createDatabaseSchema,
  createPropertySchema,
  createViewSchema,
  queryRowsSchema,
  rowsSchema,
  updateDatabaseSchema,
  updatePropertySchema,
  updateViewSchema,
  validateDatabaseIdParam,
  validatePropertyIdParam,
  validateRowIdParam,
  validateViewIdParam,
} from '../validators/database.js';

const router = Router();
router.use(authMiddleware);

router.get('/templates', databaseController.templates);
router.get('/', databaseController.list);
router.post('/', writeLimiter, validate(createDatabaseSchema), databaseController.create);
router.get('/:id', validateDatabaseIdParam, databaseController.get);
router.patch(
  '/:id',
  writeLimiter,
  validateDatabaseIdParam,
  validate(updateDatabaseSchema),
  databaseController.update,
);
router.delete('/:id', writeLimiter, validateDatabaseIdParam, databaseController.remove);
router.get('/:id/export', validateDatabaseIdParam, databaseController.exportDatabase);
router.post(
  '/:id/import',
  writeLimiter,
  validateDatabaseIdParam,
  jsonUpload.single('file'),
  databaseController.importFile,
);

router.get('/:id/properties', validateDatabaseIdParam, databaseController.listProperties);
router.post(
  '/:id/properties',
  writeLimiter,
  validateDatabaseIdParam,
  validate(createPropertySchema),
  databaseController.createProperty,
);
router.patch(
  '/:id/properties/:propertyId',
  writeLimiter,
  validateDatabaseIdParam,
  validatePropertyIdParam,
  validate(updatePropertySchema),
  databaseController.updateProperty,
);
router.delete(
  '/:id/properties/:propertyId',
  writeLimiter,
  validateDatabaseIdParam,
  validatePropertyIdParam,
  databaseController.removeProperty,
);

router.get(
  '/:id/rows',
  validateDatabaseIdParam,
  validate(queryRowsSchema, 'query'),
  databaseController.rows,
);
router.post(
  '/:id/rows',
  writeLimiter,
  validateDatabaseIdParam,
  validate(rowsSchema),
  databaseController.createRow,
);
router.patch(
  '/:id/rows/:rowId',
  writeLimiter,
  validateDatabaseIdParam,
  validateRowIdParam,
  validate(rowsSchema),
  databaseController.updateRow,
);
router.delete(
  '/:id/rows/:rowId',
  writeLimiter,
  validateDatabaseIdParam,
  validateRowIdParam,
  databaseController.removeRow,
);

router.get('/:id/views', validateDatabaseIdParam, databaseController.listViews);
router.post(
  '/:id/views',
  writeLimiter,
  validateDatabaseIdParam,
  validate(createViewSchema),
  databaseController.createView,
);
router.patch(
  '/:id/views/:viewId',
  writeLimiter,
  validateDatabaseIdParam,
  validateViewIdParam,
  validate(updateViewSchema),
  databaseController.updateView,
);
router.delete(
  '/:id/views/:viewId',
  writeLimiter,
  validateDatabaseIdParam,
  validateViewIdParam,
  databaseController.removeView,
);

export default router;
