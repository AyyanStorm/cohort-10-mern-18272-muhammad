import { Router } from 'express';

import transferController from '../controllers/transferController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import { transferUpload } from '../middlewares/upload.js';

const router = Router();
router.use(authMiddleware);
router.get('/export', transferController.exportWorkspace);
router.post('/import/preview', writeLimiter, transferUpload.single('file'), transferController.previewImport);
router.post('/import/apply', writeLimiter, transferUpload.single('file'), transferController.applyImport);
router.get('/import/jobs', transferController.listJobs);
export default router;
