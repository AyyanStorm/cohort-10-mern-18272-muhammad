import { logger } from '../config/logger.js';
import canvasRepository from '../repositories/canvasRepository.js';
import noteRepository from '../repositories/noteRepository.js';
import projectRepository from '../repositories/projectRepository.js';
import { AppError } from '../utils/AppError.js';

const MAX_CANVASES = 100;

function templateData(template, title) {
  if (template !== 'mindmap') return { nodes: [], edges: [] };
  const center = 'node-1';
  return {
    nodes: [
      { id: center, text: title || 'Central idea', x: 360, y: 220, color: 'orange', note_id: null },
      { id: 'node-2', text: 'Branch one', x: 90, y: 90, color: null, note_id: null },
      { id: 'node-3', text: 'Branch two', x: 650, y: 90, color: null, note_id: null },
      { id: 'node-4', text: 'Branch three', x: 360, y: 440, color: null, note_id: null },
    ],
    edges: [
      { id: 'edge-1', from: center, to: 'node-2', label: '' },
      { id: 'edge-2', from: center, to: 'node-3', label: '' },
      { id: 'edge-3', from: center, to: 'node-4', label: '' },
    ],
  };
}

function cleanName(value) {
  const name = String(value ?? '').trim().slice(0, 120);
  if (!name) throw new AppError('Canvas name is required', 400, 'VALIDATION_ERROR');
  return name;
}

async function ensureRefs(userId, payload) {
  if (payload.project_id != null) {
    const project = await projectRepository.findByIdForUser(payload.project_id, userId);
    if (!project) throw new AppError('Project not found', 404, 'PROJECT_NOT_FOUND');
  }
  if (payload.note_id != null) {
    const note = await noteRepository.findByIdForUser(payload.note_id, userId);
    if (!note) throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  }
}

export const canvasService = {
  async list(userId) {
    return { canvases: await canvasRepository.listForUser(userId) };
  },

  async get(userId, canvasId) {
    const canvas = await canvasRepository.findByIdForUser(canvasId, userId);
    if (!canvas) throw new AppError('Canvas not found', 404, 'CANVAS_NOT_FOUND');
    return { canvas };
  },

  async create(userId, payload) {
    const existing = await canvasRepository.listForUser(userId);
    if (existing.length >= MAX_CANVASES) throw new AppError(`You can keep up to ${MAX_CANVASES} canvases`, 400, 'CANVAS_LIMIT');
    await ensureRefs(userId, payload);
    const name = cleanName(payload.name);
    const hasData = payload.data && (payload.data.nodes?.length || payload.data.edges?.length);
    const data = hasData ? payload.data : templateData(payload.template, name);
    const canvas = await canvasRepository.create({
      userId,
      name,
      description: String(payload.description ?? '').trim().slice(0, 255),
      data,
      projectId: payload.project_id ?? null,
      noteId: payload.note_id ?? null,
    });
    logger.info({ event: 'canvas.created', userId, canvasId: canvas.id }, 'canvas created');
    return { canvas };
  },

  async update(userId, canvasId, payload) {
    const existing = await canvasRepository.findByIdForUser(canvasId, userId);
    if (!existing) throw new AppError('Canvas not found', 404, 'CANVAS_NOT_FOUND');
    await ensureRefs(userId, payload);
    const patch = {};
    if (payload.name !== undefined) patch.name = cleanName(payload.name);
    if (payload.description !== undefined) patch.description = String(payload.description ?? '').trim().slice(0, 255);
    if (payload.data !== undefined) patch.data = payload.data;
    if (payload.project_id !== undefined) patch.projectId = payload.project_id;
    if (payload.note_id !== undefined) patch.noteId = payload.note_id;
    const canvas = await canvasRepository.updateForUser(canvasId, userId, patch);
    return { canvas };
  },

  async remove(userId, canvasId) {
    const existing = await canvasRepository.findByIdForUser(canvasId, userId);
    if (!existing) throw new AppError('Canvas not found', 404, 'CANVAS_NOT_FOUND');
    await canvasRepository.removeForUser(canvasId, userId);
    return { id: canvasId };
  },
};

export default canvasService;
