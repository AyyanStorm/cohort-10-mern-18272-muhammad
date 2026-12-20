import taskService from '../services/taskService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const taskController = {
  list: asyncHandler(async (req, res) => {
    const data = await taskService.list(req.user.id, req.validatedQuery ?? req.query);
    res.json({ success: true, data });
  }),

  summary: asyncHandler(async (req, res) => {
    const data = await taskService.summary(req.user.id);
    res.json({ success: true, data });
  }),

  meta: asyncHandler(async (req, res) => {
    const data = await taskService.meta(req.user.id);
    res.json({ success: true, data });
  }),

  get: asyncHandler(async (req, res) => {
    const task = await taskService.get(req.user.id, req.taskId);
    res.json({ success: true, data: { task } });
  }),

  create: asyncHandler(async (req, res) => {
    const task = await taskService.create(req.user.id, req.body);
    res.status(201).json({ success: true, data: { task } });
  }),

  update: asyncHandler(async (req, res) => {
    const task = await taskService.update(req.user.id, req.taskId, req.body);
    res.json({ success: true, data: { task } });
  }),

  archive: asyncHandler(async (req, res) => {
    const task = await taskService.archive(req.user.id, req.taskId);
    res.json({ success: true, data: { task } });
  }),

  unarchive: asyncHandler(async (req, res) => {
    const task = await taskService.unarchive(req.user.id, req.taskId);
    res.json({ success: true, data: { task } });
  }),

  remove: asyncHandler(async (req, res) => {
    await taskService.remove(req.user.id, req.taskId);
    res.status(204).end();
  }),

  restore: asyncHandler(async (req, res) => {
    const task = await taskService.restore(req.user.id, req.taskId);
    res.json({ success: true, data: { task } });
  }),

  permanentRemove: asyncHandler(async (req, res) => {
    await taskService.permanentRemove(req.user.id, req.taskId);
    res.status(204).end();
  }),

  duplicate: asyncHandler(async (req, res) => {
    const task = await taskService.duplicate(req.user.id, req.taskId);
    res.status(201).json({ success: true, data: { task } });
  }),

  convertToNote: asyncHandler(async (req, res) => {
    const data = await taskService.convertToNote(req.user.id, req.taskId);
    res.status(201).json({ success: true, data });
  }),

  listComments: asyncHandler(async (req, res) => {
    const data = await taskService.listComments(req.user.id, req.taskId);
    res.json({ success: true, data });
  }),

  addComment: asyncHandler(async (req, res) => {
    const data = await taskService.addComment(req.user.id, req.taskId, req.body);
    res.status(201).json({ success: true, data });
  }),

  removeComment: asyncHandler(async (req, res) => {
    const data = await taskService.removeComment(req.user.id, req.taskId, req.commentId);
    res.json({ success: true, data });
  }),

  activity: asyncHandler(async (req, res) => {
    const data = await taskService.activity(req.user.id, req.taskId);
    res.json({ success: true, data });
  }),

  bulk: asyncHandler(async (req, res) => {
    const data = await taskService.bulk(req.user.id, req.body);
    res.json({ success: true, data });
  }),
};

export default taskController;
