import attachmentService from '../services/attachmentService.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function parseId(raw) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('Invalid attachment id', 400, 'INVALID_ID');
  }
  return id;
}

export const attachmentController = {
  upload: asyncHandler(async (req, res) => {
    const noteId = Number(req.params.id);
    const attachment = await attachmentService.add(req.user.id, noteId, req.file);
    res.status(201).json({ success: true, data: { attachment } });
  }),

  get: asyncHandler(async (req, res, next) => {
    const attachmentId = parseId(req.params.id);
    const file = await attachmentService.getForUser(req.user.id, attachmentId);

    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Content-Disposition', `inline; filename="attachment-${attachmentId}"`);

    // Serve relative to UPLOAD_DIR; the stored name is basename-only and the
    // root option also rejects any path traversal.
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
