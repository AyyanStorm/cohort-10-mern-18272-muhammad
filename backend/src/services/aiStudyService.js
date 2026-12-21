import aiPrompts from '../config/aiPrompts.js';
import { db } from '../config/db.js';
import projectRepository from '../repositories/projectRepository.js';
import { AppError } from '../utils/AppError.js';
import { resolveSourceText } from './aiExtractionService.js';
import aiPlatform from './aiPlatform.js';
import llmClient from './llmClient.js';
import localAi from './localAi.js';

const STUDY_KINDS = new Set(['flashcards', 'quiz', 'study_guide', 'mindmap']);
const MINDMAP_COLORS = new Set(['orange', 'blue', 'green', 'purple', 'amber', 'red', 'gray']);

function clean(value, max = 500) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function normalizeFlashcards(value) {
  if (!Array.isArray(value)) return [];
  const cards = [];
  for (const item of value.slice(0, 40)) {
    const front = clean(item?.front ?? item?.question, 300);
    const back = clean(item?.back ?? item?.answer, 800);
    if (front && back) cards.push({ front, back });
  }
  return cards;
}

function normalizeQuiz(value) {
  if (!Array.isArray(value)) return [];
  const questions = [];
  for (const item of value.slice(0, 30)) {
    const question = clean(item?.question, 400);
    const options = Array.isArray(item?.options)
      ? item.options.map((option) => clean(option, 160)).filter(Boolean)
      : [];
    if (!question || options.length < 2) continue;
    const answerIndex = Number(item?.answerIndex ?? item?.answer_index ?? 0);
    if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= options.length) continue;
    const quizItem = {
      question,
      options: options.slice(0, 5),
      answerIndex,
      explanation: clean(item?.explanation, 500),
    };
    if (answerIndex < quizItem.options.length) questions.push(quizItem);
  }
  return questions;
}

function normalizeStudyGuide(value, fallbackTitle) {
  const sections = Array.isArray(value?.sections)
    ? value.sections
        .map((section) => ({
          heading: clean(section?.heading, 120),
          content: String(section?.content ?? '').trim().slice(0, 3000),
        }))
        .filter((section) => section.heading && section.content)
        .slice(0, 12)
    : [];
  return {
    title: clean(value?.title, 160) || fallbackTitle,
    summary: String(value?.summary ?? '').trim().slice(0, 2000),
    keyTerms: Array.isArray(value?.keyTerms ?? value?.key_terms)
      ? [...new Set((value.keyTerms ?? value.key_terms).map((term) => clean(term, 60)).filter(Boolean))].slice(0, 20)
      : [],
    sections,
  };
}

function normalizeMindmap(value, fallbackTitle) {
  const nodes = Array.isArray(value?.nodes)
    ? value.nodes
        .map((node, index) => ({
          id: clean(node?.id, 40) || `n${index}`,
          label: clean(node?.label, 100),
          x: Number.isFinite(Number(node?.x)) ? Number(node.x) : 80 + index * 120,
          y: Number.isFinite(Number(node?.y)) ? Number(node.y) : 120,
          color: MINDMAP_COLORS.has(node?.color) ? node.color : 'orange',
        }))
        .filter((node) => node.label)
        .slice(0, 30)
    : [];
  const ids = new Set(nodes.map((node) => node.id));
  const edges = Array.isArray(value?.edges)
    ? value.edges
        .map((edge, index) => ({
          id: clean(edge?.id, 40) || `e${index}`,
          from: clean(edge?.from, 40),
          to: clean(edge?.to, 40),
          label: clean(edge?.label, 60),
        }))
        .filter((edge) => ids.has(edge.from) && ids.has(edge.to))
        .slice(0, 60)
    : [];
  return { title: clean(value?.title, 160) || fallbackTitle, nodes, edges };
}

function normalizeStudyPayload(value, fallbackTitle) {
  return {
    title: clean(value?.title, 160) || fallbackTitle,
    flashcards: normalizeFlashcards(value?.flashcards),
    quiz: normalizeQuiz(value?.quiz),
    studyGuide: normalizeStudyGuide(value?.studyGuide ?? value?.study_guide, fallbackTitle),
    mindmap: normalizeMindmap(value?.mindmap, fallbackTitle),
  };
}

async function loadActiveTasks(userId) {
  return db('tasks')
    .where({ user_id: userId })
    .whereNull('deleted_at')
    .whereNull('archived_at')
    .select('id', 'title', 'status', 'priority', 'due_date', 'project_id');
}

export const aiStudyService = {
  async generateStudy(userId, payload) {
    const source = await resolveSourceText(userId, payload);
    const title = clean(payload.title, 160) || source.title;
    const input = { text: source.text.slice(0, 30000), title };
    const local = (value) => normalizeStudyPayload(localAi.generateStudy(value), value.title);
    const remote = async (value, { model }) => {
      const raw = await llmClient.chat({
        messages: aiPrompts.studyMessages(value),
        model,
        jsonMode: true,
        temperature: 0.2,
      });
      const parsed = aiPlatform.parseJsonLoose(raw);
      if (!parsed || typeof parsed !== 'object') {
        throw new AppError('The AI provider returned an unreadable study set.', 502, 'AI_PROVIDER_ERROR');
      }
      return normalizeStudyPayload(parsed, value.title);
    };
    const { result, meta } = await aiPlatform.runAi({
      userId,
      feature: 'study_generate',
      input: { ...input, sourceType: source.type, sourceId: source.id },
      local,
      remote,
    });
    return {
      ...result,
      source: { type: source.type, id: source.id, title: source.title },
      meta,
      notice: 'Nothing is saved yet — save this study set to reopen it later.',
    };
  },

  async saveStudyItem(userId, payload) {
    const kind = payload.kind;
    if (!STUDY_KINDS.has(kind)) {
      throw new AppError('Choose flashcards, quiz, study_guide or mindmap.', 400, 'VALIDATION_ERROR');
    }
    let noteId = null;
    if (payload.noteId) {
      const note = await db('notes')
        .where({ id: payload.noteId, user_id: userId })
        .whereNull('deleted_at')
        .first();
      if (!note) throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
      if (note.lock_password_hash) {
        throw new AppError('Locked notes are excluded from AI features.', 403, 'NOTE_LOCKED');
      }
      noteId = note.id;
    }
    const title = clean(payload.title, 160) || 'Study item';
    const dataJson = JSON.stringify(payload.data ?? {});
    if (dataJson.length > 500000) {
      throw new AppError('This study set is too large to save.', 413, 'PAYLOAD_TOO_LARGE');
    }
    const [id] = await db('study_items').insert({
      user_id: userId,
      workspace_id: null,
      note_id: noteId,
      title,
      kind,
      data_json: dataJson,
    });
    const row = await db('study_items').where({ id, user_id: userId }).first();
    return this.toStudyItemDto(row);
  },

  toStudyItemDto(row) {
    if (!row) return null;
    let data = {};
    try {
      data = JSON.parse(row.data_json);
    } catch {
      data = {};
    }
    return {
      id: row.id,
      noteId: row.note_id,
      title: row.title,
      kind: row.kind,
      data,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  },

  async listStudyItems(userId, { noteId = null, kind = null, limit = 50 } = {}) {
    const query = db('study_items').where({ user_id: userId });
    if (noteId) query.where({ note_id: noteId });
    if (kind) query.where({ kind });
    const rows = await query.orderBy('id', 'desc').limit(Math.min(100, Math.max(1, Number(limit) || 50)));
    return { items: rows.map((row) => this.toStudyItemDto(row)) };
  },

  async deleteStudyItem(userId, itemId) {
    const deleted = await db('study_items').where({ id: itemId, user_id: userId }).del();
    if (!deleted) throw new AppError('Study item not found', 404, 'STUDY_ITEM_NOT_FOUND');
  },

  async dailyPlan(userId, { date } = {}) {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(date ?? ''))
      ? String(date)
      : new Date().toISOString().slice(0, 10);
    const [tasks, events, goals] = await Promise.all([
      loadActiveTasks(userId),
      db('events')
        .where({ user_id: userId })
        .whereRaw('DATE(start_at) = ?', [day])
        .select('id', 'title', 'start_at', 'end_at', 'all_day'),
      db('daily_goals')
        .where({ user_id: userId, goal_date: day })
        .select('id', 'title', 'completed'),
    ]);
    const input = {
      date: day,
      tasks: tasks.map((task) => ({
        id: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
        due_date: task.due_date,
        project_id: task.project_id,
      })),
      events: events.map((event) => ({
        id: event.id,
        title: event.title,
        start_at: event.start_at instanceof Date ? event.start_at.toISOString() : String(event.start_at).replace(' ', 'T'),
        end_at: event.end_at instanceof Date ? event.end_at.toISOString() : String(event.end_at).replace(' ', 'T'),
        all_day: Boolean(event.all_day),
      })),
      goals: goals.map((goal) => ({ id: goal.id, title: goal.title, completed: Boolean(goal.completed) })),
    };
    const local = (value) => localAi.dailyPlan(value);
    const remote = async (value, { model }) => {
      const raw = await llmClient.chat({
        messages: aiPrompts.dailyPlanMessages(value),
        model,
        jsonMode: true,
        temperature: 0.2,
      });
      const parsed = aiPlatform.parseJsonLoose(raw);
      if (!parsed || typeof parsed.summary !== 'string') {
        throw new AppError('The AI provider returned an unreadable day plan.', 502, 'AI_PROVIDER_ERROR');
      }
      const fallback = localAi.dailyPlan(value);
      const priorities = Array.isArray(parsed.priorities)
        ? parsed.priorities.map((item) => ({
            id: Number(item.id),
            title: clean(item.title, 255),
            score: Number(item.score) || 0,
            reason: clean(item.reason, 240),
          }))
        : fallback.priorities;
      const blocks = Array.isArray(parsed.blocks)
        ? parsed.blocks
            .map((block) => ({
              start: String(block.start ?? ''),
              end: String(block.end ?? ''),
              title: clean(block.title, 255),
              kind: block.kind === 'event' ? 'event' : 'task',
              taskId: block.taskId ? Number(block.taskId) : null,
              reason: clean(block.reason, 240),
            }))
            .filter((block) => block.title && block.start && block.end)
        : fallback.blocks;
      return {
        date: day,
        summary: clean(parsed.summary, 1200),
        priorities,
        blocks,
        goals: fallback.goals,
      };
    };
    const { result, meta } = await aiPlatform.runAi({
      userId,
      feature: 'daily_plan',
      input,
      local,
      remote,
    });
    return {
      ...result,
      date: day,
      meta,
      notice: 'This plan is a suggestion only — it does not move calendar events or change tasks.',
    };
  },

  async prioritizeTasks(userId) {
    const tasks = await loadActiveTasks(userId);
    const active = tasks.filter((task) => task.status !== 'completed');
    const input = {
      tasks: active.map((task) => ({
        id: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
        due_date: task.due_date,
        project_id: task.project_id,
      })),
    };
    const local = (value) => ({ items: localAi.prioritizeTasks(value.tasks) });
    const remote = async (value, { model }) => {
      const raw = await llmClient.chat({
        messages: aiPrompts.prioritizeMessages(value),
        model,
        jsonMode: true,
        temperature: 0.1,
      });
      const parsed = aiPlatform.parseJsonLoose(raw);
      if (!parsed || !Array.isArray(parsed.items)) {
        throw new AppError('The AI provider returned an unreadable prioritisation.', 502, 'AI_PROVIDER_ERROR');
      }
      const byId = new Map(value.tasks.map((task) => [Number(task.id), task]));
      const items = parsed.items
        .map((item) => {
          const task = byId.get(Number(item.id));
          if (!task) return null;
          return {
            id: task.id,
            title: task.title,
            status: task.status,
            priority: task.priority || 'none',
            dueDate: task.due_date ?? null,
            projectId: task.project_id ?? null,
            score: Number(item.score) || 0,
            reason: clean(item.reason, 240),
          };
        })
        .filter(Boolean);
      return { items: items.length ? items : localAi.prioritizeTasks(value.tasks) };
    };
    const { result, meta } = await aiPlatform.runAi({
      userId,
      feature: 'task_prioritize',
      input,
      local,
      remote,
    });
    return {
      items: result.items,
      meta,
      notice: 'Priorities are suggestions only — your task list is unchanged.',
    };
  },

  async projectSummary(userId, projectId) {
    const project = await projectRepository.findByIdForUser(projectId, userId);
    if (!project) throw new AppError('Project not found', 404, 'PROJECT_NOT_FOUND');
    const [tasks, activity] = await Promise.all([
      db('tasks')
        .where({ user_id: userId, project_id: projectId })
        .whereNull('deleted_at')
        .select('id', 'title', 'status', 'priority', 'due_date', 'updated_at'),
      projectRepository.listActivity(projectId, userId).catch(() => []),
    ]);
    const input = {
      project: {
        id: project.id,
        name: project.name,
        status: project.status,
        deadline: project.deadline ?? null,
        description: project.description ?? '',
      },
      tasks: tasks.map((task) => ({
        id: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
        due_date: task.due_date,
      })),
      activity: (activity ?? []).slice(0, 8),
    };
    const local = (value) => localAi.projectSummary(value.project, value.tasks, value.activity);
    const remote = async (value, { model }) => {
      const raw = await llmClient.chat({
        messages: aiPrompts.projectSummaryMessages(value),
        model,
        jsonMode: true,
        temperature: 0.2,
      });
      const parsed = aiPlatform.parseJsonLoose(raw);
      if (!parsed || typeof parsed.summary !== 'string') {
        throw new AppError('The AI provider returned an unreadable project summary.', 502, 'AI_PROVIDER_ERROR');
      }
      const fallback = localAi.projectSummary(value.project, value.tasks, value.activity);
      return {
        projectId: project.id,
        title: clean(parsed.title, 160) || project.name,
        summary: clean(parsed.summary, 1600),
        stats: fallback.stats,
        highlights: fallback.highlights,
      };
    };
    const { result, meta } = await aiPlatform.runAi({
      userId,
      feature: 'project_summary',
      input,
      local,
      remote,
      cache: false,
    });
    return {
      projectId: project.id,
      title: result.title,
      summary: result.summary,
      stats: result.stats,
      highlights: result.highlights,
      meta,
      notice: 'Generated from this project and its tasks; nothing is modified.',
    };
  },
};

export default aiStudyService;
