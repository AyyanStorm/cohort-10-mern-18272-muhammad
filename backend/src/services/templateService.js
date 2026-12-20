import { logger } from '../config/logger.js';
import projectService from './projectService.js';
import templateRepository from '../repositories/templateRepository.js';
import { AppError } from '../utils/AppError.js';
import { sanitizeNoteContent, sanitizeTitle } from '../utils/sanitize.js';

const MAX_TEMPLATES_PER_USER = 50;

export const templateService = {
  async list(userId, kind = null) {
    const templates = await templateRepository.listForUser(userId, kind || null);
    return { templates };
  },

  async apply(userId, templateId) {
    const template = await templateRepository.findByIdForUser(templateId, userId);
    if (!template) throw new AppError('Template not found', 404, 'TEMPLATE_NOT_FOUND');
    if (template.kind === 'note') {
      throw new AppError('Note templates are applied from the note editor', 400, 'TEMPLATE_NOT_APPLICABLE');
    }
    const project = await projectService.createFromTemplate(userId, template);
    logger.info({ event: 'template.applied', userId, templateId, projectId: project.project.id }, 'template applied');
    return { project };
  },

  async create(userId, payload) {
    const count = await templateRepository.countForUser(userId);
    if (count >= MAX_TEMPLATES_PER_USER) {
      throw new AppError(
        `You can keep up to ${MAX_TEMPLATES_PER_USER} templates`,
        400,
        'TEMPLATE_LIMIT',
      );
    }
    const name = String(payload.name ?? '').trim();
    if (!name) throw new AppError('Template name is required', 400, 'VALIDATION_ERROR');
    const template = await templateRepository.create({
      userId,
      name: name.slice(0, 100),
      kind: payload.kind ?? 'note',
      description: String(payload.description ?? '').trim().slice(0, 255),
      data: payload.data && typeof payload.data === 'object' ? payload.data : {},
      title: sanitizeTitle(payload.title ?? ''),
      content: sanitizeNoteContent(payload.content ?? ''),
    });
    logger.info({ event: 'template.created', userId, templateId: template.id }, 'template created');
    return template;
  },

  async update(userId, templateId, payload) {
    const existing = await templateRepository.findByIdForUser(templateId, userId);
    if (!existing) throw new AppError('Template not found', 404, 'TEMPLATE_NOT_FOUND');
    const patch = {};
    if (payload.name !== undefined) {
      const name = String(payload.name).trim();
      if (!name) throw new AppError('Template name is required', 400, 'VALIDATION_ERROR');
      patch.name = name.slice(0, 100);
    }
    if (payload.kind !== undefined) patch.kind = payload.kind;
    if (payload.description !== undefined) patch.description = String(payload.description ?? '').trim().slice(0, 255);
    if (payload.data !== undefined) patch.data = payload.data && typeof payload.data === 'object' ? JSON.stringify(payload.data) : '{}';
    if (payload.title !== undefined) patch.title = sanitizeTitle(payload.title);
    if (payload.content !== undefined) patch.content = sanitizeNoteContent(payload.content);
    if (Object.keys(patch).length === 0) {
      throw new AppError('No fields to update', 400, 'NO_FIELDS');
    }
    const template = await templateRepository.updateForUser(templateId, userId, patch);
    logger.info({ event: 'template.updated', userId, templateId }, 'template updated');
    return template;
  },

  async remove(userId, templateId) {
    const existing = await templateRepository.findByIdForUser(templateId, userId);
    if (!existing) throw new AppError('Template not found', 404, 'TEMPLATE_NOT_FOUND');
    await templateRepository.deleteForUser(templateId, userId);
    logger.info({ event: 'template.deleted', userId, templateId }, 'template deleted');
  },
};

export default templateService;
