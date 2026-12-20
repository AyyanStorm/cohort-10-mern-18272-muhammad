import attachmentService from '../services/attachmentService.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function parseId(raw, label = 'attachment') {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(`Invalid ${label} id`, 400, 'INVALID_ID');
  }
  return id;
}

function dispositionFor(file, attachmentId, { download = false, inlinePreview = false } = {}) {
  const previewable = ['image', 'pdf', 'audio', 'video', 'text'].includes(file.category) || String(file.mimeType).startsWith('text/');
  const inline = !download && (file.category === 'image' || (inlinePreview && previewable));
  if (inline) {
    return `inline; filename="attachment-${attachmentId}"`;
  }
  const name = file.originalName || `attachment-${attachmentId}`;
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(name).replace(/['()]/g, escape);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export const attachmentController = {
  upload: asyncHandler(async (req, res) => {
    const noteId = parseId(req.params.id, 'note');
    const attachment = await attachmentService.add(req.user.id, noteId, req.file);
    res.status(201).json({ success: true, data: { attachment } });
  }),

  uploadFile: asyncHandler(async (req, res) => {
    const noteId = parseId(req.params.id, 'note');
    const attachment = await attachmentService.addFile(req.user.id, noteId, req.file);
    res.status(201).json({ success: true, data: { attachment } });
  }),

  list: asyncHandler(async (req, res) => {
    const noteId = parseId(req.params.id, 'note');
    const attachments = await attachmentService.listForNote(req.user.id, noteId);
    res.json({ success: true, data: { attachments } });
  }),

  remove: asyncHandler(async (req, res) => {
    const attachmentId = parseId(req.params.attachmentId);
    await attachmentService.removeForUser(req.user.id, attachmentId);
    res.status(204).end();
  }),

  get: asyncHandler(async (req, res, next) => {
    const attachmentId = parseId(req.params.id);
    const file = await attachmentService.getForUser(req.user.id, attachmentId);

    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Content-Disposition', dispositionFor(file, attachmentId, { download: req.query.download === '1', inlinePreview: req.query.inline === '1' || req.query.inline === 'true' }));

    // Serve relative to the storage root; the stored name is basename-only and
    // the root option also rejects any path traversal.
    res.sendFile(file.filename, { root: file.rootDir }, (error) => {
      if (!error) return;
      if (!res.headersSent) {
        next(new AppError('Attachment file not found', 404, 'ATTACHMENT_NOT_FOUND'));
      } else {
        res.destroy(error);
      }
    });
  }),
};

export default attachmentController;
