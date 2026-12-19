import reminderService from '../services/reminderService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const reminderController = {
  list: asyncHandler(async (req, res) => {
    const data = await reminderService.list(req.user.id, req.validatedQuery);
    res.json({ success: true, data });
  }),

  get: asyncHandler(async (req, res) => {
    const reminder = await reminderService.get(req.user.id, Number(req.params.id));
    res.json({ success: true, data: { reminder } });
  }),

  create: asyncHandler(async (req, res) => {
    const reminder = await reminderService.create(req.user.id, req.body);
    res.status(201).json({ success: true, data: { reminder } });
  }),

  update: asyncHandler(async (req, res) => {
    const reminder = await reminderService.update(req.user.id, Number(req.params.id), req.body);
    res.json({ success: true, data: { reminder } });
  }),

  remove: asyncHandler(async (req, res) => {
    await reminderService.remove(req.user.id, Number(req.params.id));
    res.status(204).send();
  }),
};

export default reminderController;
