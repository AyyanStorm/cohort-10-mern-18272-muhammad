import knowledgeService from '../services/knowledgeService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const knowledgeController = {
  links: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await knowledgeService.links(req.user.id, req.noteId) });
  }),
  syncLinks: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await knowledgeService.syncLinks(req.user.id, req.noteId) });
  }),
  graph: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await knowledgeService.graph(req.user.id, req.query) });
  }),
  linkEntity: asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await knowledgeService.linkEntity(req.user.id, req.noteId, req.body) });
  }),
  unlinkEntity: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await knowledgeService.unlinkEntity(req.user.id, req.noteId, req.linkId) });
  }),
  periodic: asyncHandler(async (req, res) => {
    const data = await knowledgeService.periodic(req.user.id, req.body);
    res.status(data.created ? 201 : 200).json({ success: true, data });
  }),
  listWiki: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await knowledgeService.listWiki(req.user.id) });
  }),
  createWiki: asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await knowledgeService.createWiki(req.user.id, req.body) });
  }),
  properties: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await knowledgeService.properties(req.user.id, req.noteId) });
  }),
  setProperties: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await knowledgeService.setProperties(req.user.id, req.noteId, req.body) });
  }),
  listCollections: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await knowledgeService.listCollections(req.user.id) });
  }),
  createCollection: asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await knowledgeService.createCollection(req.user.id, req.body) });
  }),
  updateCollection: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await knowledgeService.updateCollection(req.user.id, req.collectionId, req.body) });
  }),
  removeCollection: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await knowledgeService.removeCollection(req.user.id, req.collectionId) });
  }),
  collectionNotes: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await knowledgeService.collectionNotes(req.user.id, req.collectionId) });
  }),
};
export default knowledgeController;
