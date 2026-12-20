import documentService from '../services/documentService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const documentController = {
  list: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await documentService.listFiles(req.user.id, req.validatedQuery ?? req.query) });
  }),
  bulkDownload: asyncHandler(async (req, res) => {
    const { buffer, filename } = await documentService.bulkDownload(req.user.id, req.body);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', buffer.length);
    res.end(buffer);
  }),
  extractText: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await documentService.extractText(req.user.id, req.fileId, req.body ?? {}) });
  }),
  toInbox: asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await documentService.toInbox(req.user.id, req.fileId) });
  }),
  getText: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await documentService.getText(req.user.id, req.fileId) });
  }),
  listAnnotations: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await documentService.listAnnotations(req.user.id, req.fileId) });
  }),
  createAnnotation: asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await documentService.createAnnotation(req.user.id, req.fileId, req.body) });
  }),
  updateAnnotation: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await documentService.updateAnnotation(req.user.id, req.fileId, req.annotationId, req.body) });
  }),
  removeAnnotation: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await documentService.removeAnnotation(req.user.id, req.fileId, req.annotationId) });
  }),
  listVersions: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await documentService.listVersions(req.user.id, req.fileId) });
  }),
  addVersion: asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await documentService.addVersion(req.user.id, req.fileId, req.file) });
  }),
  restoreVersion: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await documentService.restoreVersion(req.user.id, req.fileId, req.versionId) });
  }),
  mergePdfs: asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await documentService.mergePdfs(req.user.id, req.body) });
  }),
  splitPdf: asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await documentService.splitPdf(req.user.id, req.fileId, req.body) });
  }),
  rotatePdf: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await documentService.rotatePdf(req.user.id, req.fileId, req.body) });
  }),
};
export default documentController;
