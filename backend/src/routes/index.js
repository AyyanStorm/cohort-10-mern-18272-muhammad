import { Router } from 'express';

import attachmentRoutes from './attachmentRoutes.js';
import authRoutes from './authRoutes.js';
import categoryRoutes from './categoryRoutes.js';
import canvasRoutes from './canvasRoutes.js';
import eventRoutes from './eventRoutes.js';
import goalRoutes from './goalRoutes.js';
import inboxRoutes from './inboxRoutes.js';
import knowledgeRoutes from './knowledgeRoutes.js';
import noteRoutes from './noteRoutes.js';
import searchRoutes from './searchRoutes.js';
import databaseViewRoutes from './databaseViewRoutes.js';
import notificationRoutes from './notificationRoutes.js';
import projectRoutes from './projectRoutes.js';
import productivityRoutes from './productivityRoutes.js';
import quickLinkRoutes from './quickLinkRoutes.js';
import reminderRoutes from './reminderRoutes.js';
import tagRoutes from './tagRoutes.js';
import taskRoutes from './taskRoutes.js';
import templateRoutes from './templateRoutes.js';
import userRoutes from './userRoutes.js';
import workspaceRoutes from './workspaceRoutes.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/notes', noteRoutes);
router.use('/searches', searchRoutes);
router.use('/database-views', databaseViewRoutes);
router.use('/attachments', attachmentRoutes);
router.use('/tags', tagRoutes);
router.use('/categories', categoryRoutes);
router.use('/tasks', taskRoutes);
router.use('/notifications', notificationRoutes);
router.use('/reminders', reminderRoutes);
router.use('/events', eventRoutes);
router.use('/inbox', inboxRoutes);
router.use('/goals', goalRoutes);
router.use('/templates', templateRoutes);
router.use('/workspaces', workspaceRoutes);
router.use('/quick-links', quickLinkRoutes);
router.use('/projects', projectRoutes);
router.use('/productivity', productivityRoutes);
router.use('/knowledge', knowledgeRoutes);
router.use('/canvases', canvasRoutes);

export default router;
