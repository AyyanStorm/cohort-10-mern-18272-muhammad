import inboxService from '../services/inboxService.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function dispositionFor(file, itemId) {
  if (file.category === 'image') {
    return `inline; filename="inbox-${itemId}"`;
  }
  const name = file.originalName || `inbox-${itemId}`;
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(name).replace(/['()]/g, escape);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export const inboxController = {
  list: asyncHandler(async (req, res) => {
    const data = await inboxService.list(req.user.id, req.validatedQuery ?? req.query);
    res.json({ success: true, data });
  }),

  counts: asyncHandler(async (req, res) => {
    const data = await inboxService.counts(req.user.id);
    res.json({ success: true, data });
  }),

  create: asyncHandler(async (req, res) => {
    const item = await inboxService.create(req.user.id, req.body);
    res.status(201).json({ success: true, data: { item } });
  }),

  uploadFile: asyncHandler(async (req, res) => {
    const item = await inboxService.uploadFile(req.user.id, req.file, req.body?.title ?? '');
    res.status(201).json({ success: true, data: { item } });
  }),

  get: asyncHandler(async (req, res) => {
    const item = await inboxService.get(req.user.id, req.inboxId);
    res.json({ success: true, data: { item } });
  }),

  update: asyncHandler(async (req, res) => {
    const item = await inboxService.update(req.user.id, req.inboxId, req.body);
    res.json({ success: true, data: { item } });
  }),

  organize: asyncHandler(async (req, res) => {
    const data = await inboxService.organize(req.user.id, req.inboxId, req.body);
    res.json({ success: true, data });
  }),

  remove: asyncHandler(async (req, res) => {
    await inboxService.remove(req.user.id, req.inboxId);
    res.status(204).end();
  }),

  getFile: asyncHandler(async (req, res, next) => {
    const file = await inboxService.getFileForUser(req.user.id, req.inboxId);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Content-Disposition', dispositionFor(file, req.inboxId));
    res.sendFile(file.filename, { root: file.rootDir }, (error) => {
      if (!error) return;
      if (!res.headersSent) {
        next(new AppError('Inbox file not found', 404, 'INBOX_FILE_NOT_FOUND'));
      } else {
        res.destroy(error);
      }
    });
  }),
};

export default inboxController;
