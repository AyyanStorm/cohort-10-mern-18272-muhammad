import Joi from 'joi';

const tagPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Shape we demand back from the model. Anything else is treated as invalid
// output and triggers exactly one retry before the note is marked failed.
export const aiSuggestionSchema = Joi.object({
  title: Joi.string().trim().max(50).required(),
  tags: Joi.array()
    .items(Joi.string().trim().lowercase().max(30).pattern(tagPattern).messages({
      'string.pattern.base': 'tags must be lowercase single words or hyphenated',
    }))
    .max(5)
    .required(),
  folder: Joi.string().trim().max(50).allow('').required(),
});

export const aiAcceptSchema = Joi.object({
  tags: Joi.array().items(Joi.string().trim().min(1).max(50)).max(5),
  folder: Joi.string().trim().max(100).allow(''),
}).min(0);

export const aiUsageQuerySchema = Joi.object({
  limit: Joi.number().integer().min(1).max(100).default(20),
});

export const aiSearchQuerySchema = Joi.object({
  q: Joi.string().trim().min(2).max(400).required(),
  limit: Joi.number().integer().min(1).max(20).default(8),
}).options({ noDefaults: true });

export const aiWritingSchema = Joi.object({
  action: Joi.string()
    .valid('summarize', 'rewrite', 'grammar', 'tone', 'translate', 'expand', 'shorten', 'outline', 'custom')
    .required(),
  text: Joi.string().min(1).max(20000).required(),
  tone: Joi.string().valid('professional', 'friendly', 'concise', 'formal', 'direct').default('professional'),
  language: Joi.string().trim().min(2).max(40).default('english'),
  instruction: Joi.string().trim().max(500).allow('').default(''),
});

export const aiNoteGenerateSchema = Joi.object({
  prompt: Joi.string().trim().min(3).max(4000).required(),
  title: Joi.string().trim().max(160).allow('').default(''),
});

export const aiAskSchema = Joi.object({
  question: Joi.string().trim().min(2).max(500).required(),
});

export const aiDuplicatesQuerySchema = Joi.object({
  threshold: Joi.number().min(0.4).max(0.99).default(0.62),
});

export const aiSourceSchema = Joi.object({
  noteId: Joi.number().integer().positive(),
  transcriptId: Joi.number().integer().positive(),
  attachmentId: Joi.number().integer().positive(),
  text: Joi.string().trim().min(3).max(50000),
})
  .or('noteId', 'transcriptId', 'attachmentId', 'text')
  .required();

export const aiApplyTasksSchema = Joi.object({
  destination: Joi.string().valid('tasks', 'inbox').required(),
  noteId: Joi.number().integer().positive(),
  projectId: Joi.number().integer().positive(),
  items: Joi.array()
    .items(
      Joi.object({
        title: Joi.string().trim().min(1).max(200).required(),
        description: Joi.string().allow('').max(1000).default(''),
        priority: Joi.string().valid('none', 'low', 'medium', 'high', 'urgent').default('medium'),
        dueDate: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).allow(null, '').default(null),
        sourceQuote: Joi.string().allow('').max(300).default(''),
      }),
    )
    .min(1)
    .max(20)
    .required(),
});

export const aiAudioSummarySchema = Joi.object({
  transcriptId: Joi.number().integer().positive().required(),
});

export const aiStudyGenerateSchema = aiSourceSchema.keys({
  title: Joi.string().trim().max(160).allow('').default(''),
});

export const aiStudyItemCreateSchema = Joi.object({
  noteId: Joi.number().integer().positive(),
  title: Joi.string().trim().min(1).max(160).required(),
  kind: Joi.string().valid('flashcards', 'quiz', 'study_guide', 'mindmap').required(),
  data: Joi.object().unknown(true).required(),
});

export const aiStudyItemsQuerySchema = Joi.object({
  noteId: Joi.number().integer().positive(),
  kind: Joi.string().valid('flashcards', 'quiz', 'study_guide', 'mindmap'),
  limit: Joi.number().integer().min(1).max(100).default(50),
});

export const aiPlanDaySchema = Joi.object({
  date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).allow(''),
});

export const aiConversationCreateSchema = Joi.object({
  title: Joi.string().trim().max(160).allow(''),
  noteId: Joi.number().integer().positive(),
  attachmentId: Joi.number().integer().positive(),
});

export const aiChatMessageSchema = Joi.object({
  content: Joi.string().trim().min(1).max(2000).required(),
});

