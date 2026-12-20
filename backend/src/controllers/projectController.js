import projectService from '../services/projectService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const projectController = {
  list: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await projectService.list(req.user.id, req.query) });
  }),
  get: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await projectService.get(req.user.id, req.projectId) });
  }),
  tasks: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await projectService.tasks(req.user.id, req.projectId, req.query) });
  }),
  create: asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await projectService.create(req.user.id, req.body) });
  }),
  update: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await projectService.update(req.user.id, req.projectId, req.body) });
  }),
  remove: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await projectService.remove(req.user.id, req.projectId) });
  }),
  archive: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await projectService.archive(req.user.id, req.projectId) });
  }),
  unarchive: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await projectService.unarchive(req.user.id, req.projectId) });
  }),
  duplicate: asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await projectService.duplicate(req.user.id, req.projectId) });
  }),
  createColumn: asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await projectService.createColumn(req.user.id, req.projectId, req.body) });
  }),
  updateColumn: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await projectService.updateColumn(req.user.id, req.projectId, req.columnId, req.body) });
  }),
  removeColumn: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await projectService.removeColumn(req.user.id, req.projectId, req.columnId) });
  }),
  moveTask: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await projectService.moveTask(req.user.id, req.projectId, req.taskId, req.body) });
  }),
  listViews: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await projectService.listViews(req.user.id, req.projectId) });
  }),
  createView: asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await projectService.createView(req.user.id, req.projectId, req.body) });
  }),
  updateView: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await projectService.updateView(req.user.id, req.projectId, req.viewId, req.body) });
  }),
  removeView: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await projectService.removeView(req.user.id, req.projectId, req.viewId) });
  }),
};

export default projectController;
