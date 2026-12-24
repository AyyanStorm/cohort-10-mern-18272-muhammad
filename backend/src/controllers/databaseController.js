import databaseService from '../services/databaseService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const databaseController = {
  templates: asyncHandler(async (req, res) => {
    res.json({ success: true, data: { templates: databaseService.DATABASE_TEMPLATES } });
  }),

  list: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await databaseService.list(req.user.id) });
  }),

  create: asyncHandler(async (req, res) => {
    const data = await databaseService.create(req.user.id, req.body);
    res.status(201).json({ success: true, data });
  }),

  get: asyncHandler(async (req, res) => {
    const data = await databaseService.detail(req.user.id, req.databaseId);
    res.json({ success: true, data });
  }),

  update: asyncHandler(async (req, res) => {
    const data = await databaseService.update(req.user.id, req.databaseId, req.body);
    res.json({ success: true, data });
  }),

  remove: asyncHandler(async (req, res) => {
    const data = await databaseService.remove(req.user.id, req.databaseId);
    res.json({ success: true, data });
  }),

  listProperties: asyncHandler(async (req, res) => {
    const properties = await databaseService.listProperties(req.user.id, req.databaseId);
    res.json({ success: true, data: { properties } });
  }),

  createProperty: asyncHandler(async (req, res) => {
    const data = await databaseService.createProperty(req.user.id, req.databaseId, req.body);
    res.status(201).json({ success: true, data });
  }),

  updateProperty: asyncHandler(async (req, res) => {
    const data = await databaseService.updateProperty(
      req.user.id,
      req.databaseId,
      req.propertyId,
      req.body,
    );
    res.json({ success: true, data });
  }),

  removeProperty: asyncHandler(async (req, res) => {
    const data = await databaseService.removeProperty(req.user.id, req.databaseId, req.propertyId);
    res.json({ success: true, data });
  }),

  rows: asyncHandler(async (req, res) => {
    const data = await databaseService.listRows(
      req.user.id,
      req.databaseId,
      req.validatedQuery ?? req.query,
    );
    res.json({ success: true, data });
  }),

  createRow: asyncHandler(async (req, res) => {
    const data = await databaseService.createRow(req.user.id, req.databaseId, req.body);
    res.status(201).json({ success: true, data });
  }),

  updateRow: asyncHandler(async (req, res) => {
    const data = await databaseService.updateRow(
      req.user.id,
      req.databaseId,
      req.rowId,
      req.body,
    );
    res.json({ success: true, data });
  }),

  removeRow: asyncHandler(async (req, res) => {
    const data = await databaseService.removeRow(req.user.id, req.databaseId, req.rowId);
    res.json({ success: true, data });
  }),

  exportDatabase: asyncHandler(async (req, res) => {
    const format = req.query.format === 'json' ? 'json' : 'csv';
    const { buffer, contentType, fileName } = await databaseService.exportDatabase(
      req.user.id,
      req.databaseId,
      format,
    );
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(buffer);
  }),

  importFile: asyncHandler(async (req, res) => {
    const data = await databaseService.importFile(req.user.id, req.databaseId, req.file);
    res.status(201).json({ success: true, data });
  }),

  listViews: asyncHandler(async (req, res) => {
    const views = await databaseService.listViews(req.user.id, req.databaseId);
    res.json({ success: true, data: { views } });
  }),

  createView: asyncHandler(async (req, res) => {
    const data = await databaseService.createView(req.user.id, req.databaseId, req.body);
    res.status(201).json({ success: true, data });
  }),

  updateView: asyncHandler(async (req, res) => {
    const data = await databaseService.updateView(
      req.user.id,
      req.databaseId,
      req.viewId,
      req.body,
    );
    res.json({ success: true, data });
  }),

  removeView: asyncHandler(async (req, res) => {
    const data = await databaseService.removeView(req.user.id, req.databaseId, req.viewId);
    res.json({ success: true, data });
  }),
};

export default databaseController;
