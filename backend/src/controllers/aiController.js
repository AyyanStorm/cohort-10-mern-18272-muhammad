import aiChatService from '../services/aiChatService.js';
import aiExtractionService from '../services/aiExtractionService.js';
import aiPrivacyService from '../services/aiPrivacyService.js';
import { aiService } from '../services/aiService.js';
import aiRetrievalService from '../services/aiRetrievalService.js';
import aiStudyService from '../services/aiStudyService.js';
import writingAssistantService from '../services/writingAssistantService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const aiController = {
  status: asyncHandler(async (req, res) => {
    const data = await aiService.status(req.user.id);
    res.json({ success: true, data });
  }),

  usage: asyncHandler(async (req, res) => {
    const data = await aiService.usage(req.user.id, req.validatedQuery ?? req.query);
    res.json({ success: true, data });
  }),

  rebuildIndex: asyncHandler(async (req, res) => {
    const data = await aiService.rebuildIndex(req.user.id);
    res.json({ success: true, data });
  }),

  writing: asyncHandler(async (req, res) => {
    const data = await writingAssistantService.writing(req.user.id, req.body);
    res.json({ success: true, data });
  }),

  generateNoteDraft: asyncHandler(async (req, res) => {
    const data = await writingAssistantService.generateNoteDraft(req.user.id, req.body);
    res.json({ success: true, data });
  }),

  semanticSearch: asyncHandler(async (req, res) => {
    const data = await aiRetrievalService.semanticSearch(req.user.id, req.validatedQuery ?? req.query);
    res.json({ success: true, data });
  }),

  askNotes: asyncHandler(async (req, res) => {
    const data = await aiRetrievalService.askNotes(req.user.id, req.body.question);
    res.json({ success: true, data });
  }),

  relatedNotes: asyncHandler(async (req, res) => {
    const data = await aiRetrievalService.relatedNotes(req.user.id, Number(req.params.id));
    res.json({ success: true, data });
  }),

  duplicates: asyncHandler(async (req, res) => {
    const data = await aiRetrievalService.duplicates(req.user.id, Number((req.validatedQuery ?? req.query).threshold ?? 0.62));
    res.json({ success: true, data });
  }),

  organizeSuggestions: asyncHandler(async (req, res) => {
    const data = await aiRetrievalService.organizeSuggestions(req.user.id, Number(req.params.id));
    res.json({ success: true, data });
  }),

  extractTasks: asyncHandler(async (req, res) => {
    const data = await aiExtractionService.extractTasks(req.user.id, req.body);
    res.json({ success: true, data });
  }),

  applyExtractedTasks: asyncHandler(async (req, res) => {
    const data = await aiExtractionService.applyExtractedTasks(req.user.id, req.body);
    res.status(201).json({ success: true, data });
  }),

  meetingSummary: asyncHandler(async (req, res) => {
    const data = await aiExtractionService.meetingSummary(req.user.id, req.body);
    res.json({ success: true, data });
  }),

  organize: asyncHandler(async (req, res) => {
    const data = await aiExtractionService.organize(req.user.id, req.body);
    res.json({ success: true, data });
  }),

  audioSummary: asyncHandler(async (req, res) => {
    const data = await aiExtractionService.audioSummary(req.user.id, req.body);
    res.json({ success: true, data });
  }),

  generateStudy: asyncHandler(async (req, res) => {
    const data = await aiStudyService.generateStudy(req.user.id, req.body);
    res.json({ success: true, data });
  }),

  saveStudyItem: asyncHandler(async (req, res) => {
    const data = await aiStudyService.saveStudyItem(req.user.id, req.body);
    res.status(201).json({ success: true, data });
  }),

  listStudyItems: asyncHandler(async (req, res) => {
    const data = await aiStudyService.listStudyItems(req.user.id, req.validatedQuery ?? req.query);
    res.json({ success: true, data });
  }),

  deleteStudyItem: asyncHandler(async (req, res) => {
    await aiStudyService.deleteStudyItem(req.user.id, Number(req.params.id));
    res.status(204).end();
  }),

  dailyPlan: asyncHandler(async (req, res) => {
    const data = await aiStudyService.dailyPlan(req.user.id, req.body);
    res.json({ success: true, data });
  }),

  prioritizeTasks: asyncHandler(async (req, res) => {
    const data = await aiStudyService.prioritizeTasks(req.user.id);
    res.json({ success: true, data });
  }),

  projectSummary: asyncHandler(async (req, res) => {
    const data = await aiStudyService.projectSummary(req.user.id, Number(req.params.id));
    res.json({ success: true, data });
  }),

  createConversation: asyncHandler(async (req, res) => {
    const data = await aiChatService.createConversation(req.user.id, req.body);
    res.status(201).json({ success: true, data });
  }),

  listConversations: asyncHandler(async (req, res) => {
    const data = await aiChatService.listConversations(req.user.id);
    res.json({ success: true, data });
  }),

  getConversation: asyncHandler(async (req, res) => {
    const data = await aiChatService.getConversation(req.user.id, Number(req.params.id));
    res.json({ success: true, data });
  }),

  deleteConversation: asyncHandler(async (req, res) => {
    await aiChatService.deleteConversation(req.user.id, Number(req.params.id));
    res.status(204).end();
  }),

  postChatMessage: asyncHandler(async (req, res) => {
    const data = await aiChatService.postMessage(req.user.id, Number(req.params.id), req.body);
    res.json({ success: true, data });
  }),

  audit: asyncHandler(async (req, res) => {
    const data = await aiPrivacyService.usageReport(req.user.id, req.validatedQuery ?? req.query);
    res.json({ success: true, data });
  }),

  privacy: asyncHandler(async (req, res) => {
    const data = await aiPrivacyService.privacyReport(req.user.id);
    res.json({ success: true, data });
  }),

  clearHistory: asyncHandler(async (req, res) => {
    const data = await aiPrivacyService.clearHistory(req.user.id);
    res.json({ success: true, data });
  }),
};

export default aiController;
