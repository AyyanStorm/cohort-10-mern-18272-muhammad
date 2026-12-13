import aiSuggestions from '../services/aiSuggestions.js';
import noteService from '../services/noteService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { importPayloadSchema } from '../validators/note.js';

function parseId(raw) {
  return Number.parseInt(raw, 10);
}

export const noteController = {
  list: asyncHandler(async (req, res) => {
    const data = await noteService.list(req.user.id, req.validatedQuery ?? req.query);
    res.json({ success: true, data });
  }),

  get: asyncHandler(async (req, res) => {
    const note = await noteService.get(req.user.id, parseId(req.params.id));
    res.json({ success: true, data: { note } });
  }),

  create: asyncHandler(async (req, res) => {
    const note = await noteService.create(req.user.id, req.body);
    res.status(201).json({ success: true, data: { note } });
  }),

  update: asyncHandler(async (req, res) => {
    const note = await noteService.update(req.user.id, parseId(req.params.id), req.body);
    res.json({ success: true, data: { note } });
  }),

  remove: asyncHandler(async (req, res) => {
    await noteService.remove(req.user.id, parseId(req.params.id));
    res.status(204).end();
  }),

  acceptAi: asyncHandler(async (req, res) => {
    const note = await aiSuggestions.acceptSuggestions(req.user.id, parseId(req.params.id), req.body);
    res.json({ success: true, data: { note } });
  }),

  dismissAi: asyncHandler(async (req, res) => {
    const note = await aiSuggestions.dismissSuggestions(req.user.id, parseId(req.params.id));
    res.json({ success: true, data: { note } });
  }),

  refreshAi: asyncHandler(async (req, res) => {
    const { queued, note } = await aiSuggestions.refreshSuggestions(
      req.user.id,
      parseId(req.params.id),
    );
    res.json({ success: true, data: { note, queued } });
  }),

  exportNotes: asyncHandler(async (req, res) => {
    const data = await noteService.exportNotes(req.user.id);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="notes-export-${stamp}.json"`);
    res.json({ success: true, data });
  }),

  importNotes: asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError('A JSON file is required in the "file" field', 400, 'FILE_REQUIRED');
    }

    const isJson =
      req.file.mimetype === 'application/json' ||
      req.file.originalname.toLowerCase().endsWith('.json');
    if (!isJson) {
      throw new AppError('Only .json files can be imported', 400, 'UNSUPPORTED_FILE');
    }

    let parsed;
    try {
      parsed = JSON.parse(req.file.buffer.toString('utf8'));
    } catch {
      throw new AppError('The uploaded file is not valid JSON', 400, 'INVALID_JSON');
    }

    const notes = Array.isArray(parsed) ? parsed : (parsed?.data?.notes ?? parsed?.notes);
    if (!Array.isArray(notes)) {
      throw new AppError(
        'JSON must be an array of notes or an object with a notes array',
        400,
        'INVALID_FORMAT',
      );
    }

    const { error, value } = importPayloadSchema.validate(notes, { abortEarly: false });
    if (error) {
      throw new AppError(
        error.details.map((detail) => detail.message).join('; '),
        400,
        'VALIDATION_ERROR',
      );
    }

    const result = await noteService.importNotes(req.user.id, value);
    res.status(201).json({ success: true, data: result });
  }),
};

export default noteController;
