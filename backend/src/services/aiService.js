import aiPlatform from './aiPlatform.js';
import aiIndexService from './aiIndexService.js';

export const aiService = {
  async status(userId) {
    const [status, index] = await Promise.all([
      aiPlatform.getAiStatus(userId),
      aiIndexService.getIndexSummary(userId),
    ]);
    return {
      ...status,
      index,
      capabilities: {
        writing: true,
        askNotes: true,
        extractTasks: true,
        meetingSummary: true,
        study: true,
        planning: true,
        documentChat: true,
        localProvider: true,
      },
    };
  },

  async usage(userId, query = {}) {
    return aiPlatform.listAiUsage(userId, query);
  },

  async rebuildIndex(userId) {
    const availability = await aiPlatform.checkAvailability(userId);
    const counts = await aiIndexService.rebuildIndex(userId);
    const index = await aiIndexService.getIndexSummary(userId);
    return {
      counts,
      index,
      provider: availability.providerInfo,
    };
  },
};

export default aiService;
