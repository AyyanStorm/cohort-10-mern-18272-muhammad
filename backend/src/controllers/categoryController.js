import categoryService from '../services/categoryService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';

function parseId(raw) {
  const id = Number.parseInt(raw, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('Invalid category id', 400, 'INVALID_ID');
  }
  return id;
}

export const categoryController = {
  list: asyncHandler(async (req, res) => {
    const data = await categoryService.list(req.user.id);
    res.json({ success: true, data });
  }),

  create: asyncHandler(async (req, res) => {
    const data = await categoryService.create(req.user.id, req.body);
    res.status(201).json({ success: true, data });
  }),

  rename: asyncHandler(async (req, res) => {
    const data = await categoryService.rename(req.user.id, parseId(req.params.id), req.body);
    res.json({ success: true, data });
  }),

  remove: asyncHandler(async (req, res) => {
    const data = await categoryService.remove(req.user.id, parseId(req.params.id));
    res.json({ success: true, data });
  }),
};

export default categoryController;
