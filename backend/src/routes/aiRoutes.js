import { Router } from 'express';

import aiController from '../controllers/aiController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import { requireAuth, requirePermission } from '../middlewares/rbac.js';
import validate, { validateIdParam } from '../middlewares/validate.js';
import {
  aiApplyTasksSchema,
  aiAskSchema,
  aiAudioSummarySchema,
  aiChatMessageSchema,
  aiConversationCreateSchema,
  aiDuplicatesQuerySchema,
  aiNoteGenerateSchema,
  aiPlanDaySchema,
  aiSearchQuerySchema,
  aiSourceSchema,
  aiStudyGenerateSchema,
  aiStudyItemCreateSchema,
  aiStudyItemsQuerySchema,
  aiUsageQuerySchema,
  aiWritingSchema,
} from '../validators/ai.js';

const router = Router();
router.use(authMiddleware, requireAuth, requirePermission('ai:use'));

router.get('/status', aiController.status);
router.get('/usage', validate(aiUsageQuerySchema, 'query'), aiController.usage);
router.post('/index/rebuild', writeLimiter, aiController.rebuildIndex);
router.post('/writing', writeLimiter, validate(aiWritingSchema), aiController.writing);
router.post('/notes/generate', writeLimiter, validate(aiNoteGenerateSchema), aiController.generateNoteDraft);
router.get('/search', validate(aiSearchQuerySchema, 'query'), aiController.semanticSearch);
router.post('/ask', writeLimiter, validate(aiAskSchema), aiController.askNotes);
router.get('/notes/:id/related', validateIdParam, aiController.relatedNotes);
router.get('/notes/:id/organize-suggestions', validateIdParam, aiController.organizeSuggestions);
router.get('/duplicates', validate(aiDuplicatesQuerySchema, 'query'), aiController.duplicates);
router.post('/extract/tasks', writeLimiter, validate(aiSourceSchema), aiController.extractTasks);
router.post('/extract/tasks/apply', writeLimiter, validate(aiApplyTasksSchema), aiController.applyExtractedTasks);
router.post('/meetings/summary', writeLimiter, validate(aiSourceSchema), aiController.meetingSummary);
router.post('/organize', writeLimiter, validate(aiSourceSchema), aiController.organize);
router.post('/audio/summary', writeLimiter, validate(aiAudioSummarySchema), aiController.audioSummary);
router.post('/study/generate', writeLimiter, validate(aiStudyGenerateSchema), aiController.generateStudy);
router.get('/study/items', validate(aiStudyItemsQuerySchema, 'query'), aiController.listStudyItems);
router.post('/study/items', writeLimiter, validate(aiStudyItemCreateSchema), aiController.saveStudyItem);
router.delete('/study/items/:id', writeLimiter, validateIdParam, aiController.deleteStudyItem);
router.post('/plan/day', writeLimiter, validate(aiPlanDaySchema), aiController.dailyPlan);
router.post('/plan/tasks', writeLimiter, aiController.prioritizeTasks);
router.post('/projects/:id/summary', writeLimiter, validateIdParam, aiController.projectSummary);
router.get('/conversations', aiController.listConversations);
router.post('/conversations', writeLimiter, validate(aiConversationCreateSchema), aiController.createConversation);
router.get('/conversations/:id', validateIdParam, aiController.getConversation);
router.delete('/conversations/:id', writeLimiter, validateIdParam, aiController.deleteConversation);
router.post('/conversations/:id/messages', writeLimiter, validateIdParam, validate(aiChatMessageSchema), aiController.postChatMessage);
router.get('/audit', validate(aiUsageQuerySchema, 'query'), aiController.audit);
router.get('/privacy', aiController.privacy);
router.delete('/history', writeLimiter, aiController.clearHistory);

export default router;
