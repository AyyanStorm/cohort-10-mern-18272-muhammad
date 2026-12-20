import { Router } from 'express';

import documentController from '../controllers/documentController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import { fileUpload } from '../middlewares/upload.js';
import validate from '../middlewares/validate.js';
import {
  annotationCreateSchema,
  bulkDownloadSchema,
  annotationUpdateSchema,
  extractTextSchema,
  mergePdfsSchema,
  rotatePdfSchema,
  splitPdfSchema,
  validateAnnotationParam,
  validateFileIdParam,
  validateVersionParam,
} from '../validators/document.js';

const router = Router();
router.use(authMiddleware);
router.get('/', documentController.list);
router.post('/merge', writeLimiter, validate(mergePdfsSchema), documentController.mergePdfs);
router.post('/bulk-download', writeLimiter, validate(bulkDownloadSchema), documentController.bulkDownload);
router.post('/:id/extract', writeLimiter, validateFileIdParam, validate(extractTextSchema), documentController.extractText);
router.post('/:id/to-inbox', writeLimiter, validateFileIdParam, documentController.toInbox);
router.get('/:id/text', validateFileIdParam, documentController.getText);
router.get('/:id/annotations', validateFileIdParam, documentController.listAnnotations);
router.post('/:id/annotations', writeLimiter, validateFileIdParam, validate(annotationCreateSchema), documentController.createAnnotation);
router.patch('/:id/annotations/:annotationId', writeLimiter, validateFileIdParam, validateAnnotationParam, validate(annotationUpdateSchema), documentController.updateAnnotation);
router.delete('/:id/annotations/:annotationId', writeLimiter, validateFileIdParam, validateAnnotationParam, documentController.removeAnnotation);
router.get('/:id/versions', validateFileIdParam, documentController.listVersions);
router.post('/:id/versions', writeLimiter, validateFileIdParam, fileUpload.single('file'), documentController.addVersion);
router.post('/:id/versions/:versionId/restore', writeLimiter, validateFileIdParam, validateVersionParam, documentController.restoreVersion);
router.post('/:id/split', writeLimiter, validateFileIdParam, validate(splitPdfSchema), documentController.splitPdf);
router.post('/:id/rotate', writeLimiter, validateFileIdParam, validate(rotatePdfSchema), documentController.rotatePdf);
export default router;
