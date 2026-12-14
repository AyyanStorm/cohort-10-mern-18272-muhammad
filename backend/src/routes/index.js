import { Router } from 'express';

import attachmentRoutes from './attachmentRoutes.js';
import authRoutes from './authRoutes.js';
import noteRoutes from './noteRoutes.js';
import tagRoutes from './tagRoutes.js';
import userRoutes from './userRoutes.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/notes', noteRoutes);
router.use('/attachments', attachmentRoutes);
router.use('/tags', tagRoutes);

export default router;
