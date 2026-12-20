import templateService from '../services/templateService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';

function parseId(raw) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('Invalid template id', 400, 'INVALID_ID');
  return id;
}

export const templateController = {
  list: asyncHandler(async (req, res) => {
    const data = await templateService.list(req.user.id, req.query.kind);
    res.json({ success: true, data });
  }),

  apply: asyncHandler(async (req, res) => {
    const data = await templateService.apply(req.user.id, parseId(req.params.id));
    res.status(201).json({ success: true, data });
  }),

  create: asyncHandler(async (req, res) => {
    const template = await templateService.create(req.user.id, req.body);
    res.status(201).json({ success: true, data: { template } });
  }),

  update: asyncHandler(async (req, res) => {
    const template = await templateService.update(req.user.id, parseId(req.params.id), req.body);
    res.json({ success: true, data: { template } });
  }),

  remove: asyncHandler(async (req, res) => {
    await templateService.remove(req.user.id, parseId(req.params.id));
    res.status(204).end();
  }),
};

export default templateController;
