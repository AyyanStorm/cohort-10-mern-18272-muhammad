import goalService from '../services/goalService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const goalController = {
  list: asyncHandler(async (req, res) => {
    const data = await goalService.list(req.user.id, req.validatedQuery ?? req.query);
    res.json({ success: true, data });
  }),

  create: asyncHandler(async (req, res) => {
    const goal = await goalService.create(req.user.id, req.body);
    res.status(201).json({ success: true, data: { goal } });
  }),

  update: asyncHandler(async (req, res) => {
    const goal = await goalService.update(req.user.id, req.goalId, req.body);
    res.json({ success: true, data: { goal } });
  }),

  remove: asyncHandler(async (req, res) => {
    await goalService.remove(req.user.id, req.goalId);
    res.status(204).end();
  }),
};

export default goalController;
