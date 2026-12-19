import eventService from '../services/eventService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const eventController = {
  list: asyncHandler(async (req, res) => {
    const data = await eventService.list(req.user.id, req.validatedQuery);
    res.json({ success: true, data });
  }),

  upcoming: asyncHandler(async (req, res) => {
    const data = await eventService.upcoming(req.user.id, req.validatedQuery);
    res.json({ success: true, data });
  }),

  get: asyncHandler(async (req, res) => {
    const event = await eventService.get(req.user.id, Number(req.params.id));
    res.json({ success: true, data: { event } });
  }),

  create: asyncHandler(async (req, res) => {
    const event = await eventService.create(req.user.id, req.body);
    res.status(201).json({ success: true, data: { event } });
  }),

  update: asyncHandler(async (req, res) => {
    const event = await eventService.update(req.user.id, Number(req.params.id), req.body);
    res.json({ success: true, data: { event } });
  }),

  remove: asyncHandler(async (req, res) => {
    await eventService.remove(req.user.id, Number(req.params.id));
    res.status(204).send();
  }),
};

export default eventController;
