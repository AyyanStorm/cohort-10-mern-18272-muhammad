import { once } from 'node:events';

import { logger } from '../config/logger.js';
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

  restore: asyncHandler(async (req, res) => {
    const note = await noteService.restore(req.user.id, parseId(req.params.id));
    res.json({ success: true, data: { note } });
  }),

  bulk: asyncHandler(async (req, res) => {
    const data = await noteService.bulk(req.user.id, req.body);
    res.json({ success: true, data });
  }),

  reorder: asyncHandler(async (req, res) => {
    const data = await noteService.reorder(req.user.id, req.body.ids);
    res.json({ success: true, data });
  }),

  permanentRemove: asyncHandler(async (req, res) => {
    await noteService.permanentRemove(req.user.id, parseId(req.params.id));
    res.status(204).end();
  }),

  duplicate: asyncHandler(async (req, res) => {
    const note = await noteService.duplicate(req.user.id, parseId(req.params.id));
    res.status(201).json({ success: true, data: { note } });
  }),

  lock: asyncHandler(async (req, res) => {
    const note = await noteService.lock(req.user.id, parseId(req.params.id), req.body.password);
    res.json({ success: true, data: { note } });
  }),

  unlock: asyncHandler(async (req, res) => {
    const note = await noteService.unlock(req.user.id, parseId(req.params.id), req.body.password);
    res.json({ success: true, data: { note } });
  }),

  exportDocx: asyncHandler(async (req, res) => {
    const { buffer, title } = await noteService.exportDocx(req.user.id, parseId(req.params.id));
    const safe = String(title)
      .replace(/[\\/:*?"<>|]+/g, '-')
      .trim()
      .slice(0, 80) || 'note';
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${safe}.docx"`);
    res.setHeader('Content-Length', buffer.length);
    res.end(buffer);
  }),

  listVersions: asyncHandler(async (req, res) => {
    const data = await noteService.listVersions(req.user.id, parseId(req.params.id));
    res.json({ success: true, data });
  }),

  restoreVersion: asyncHandler(async (req, res) => {
    const versionId = parseId(req.params.versionId);
    if (!Number.isInteger(versionId) || versionId <= 0) {
      throw new AppError('Invalid version id', 400, 'INVALID_VERSION_ID');
    }
    const note = await noteService.restoreVersion(
      req.user.id,
      parseId(req.params.id),
      versionId,
    );
    res.json({ success: true, data: { note } });
  }),

  counts: asyncHandler(async (req, res) => {
    const data = await noteService.counts(req.user.id);
    res.json({ success: true, data });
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
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="notes-export-${stamp}.json"`);

    // Streamed: one batch at a time straight to the socket, so memory stays flat
    // no matter how many notes the user has.
    res.write(`{"exportedAt":${JSON.stringify(new Date().toISOString())},"version":1,"notes":[`);

    let first = true;
    try {
      for await (const batch of noteService.iterateExport(req.user.id)) {
        let payload = '';
        for (const note of batch) {
          payload += `${first ? '' : ','}${JSON.stringify(note)}`;
          first = false;
        }
        // Respect backpressure instead of buffering the whole file in the socket.
        if (!res.write(payload)) await once(res, 'drain');
        if (res.writableEnded) return;
      }
    } catch (error) {
      logger.error({ event: 'note.export_failed', userId: req.user.id, err: error }, 'export failed');
      // Headers are already sent, so the only honest signal is to cut the stream.
      res.destroy(error);
      return;
    }

    res.end(']}');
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
