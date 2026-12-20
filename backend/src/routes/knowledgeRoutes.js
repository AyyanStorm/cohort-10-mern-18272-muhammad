import { Router } from 'express';

import knowledgeController from '../controllers/knowledgeController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import {
  collectionSchema,
  entityLinkSchema,
  periodicNoteSchema,
  propertiesSchema,
  updateCollectionSchema,
  validateCollectionIdParam,
  validateLinkIdParam,
  validateNoteIdParam,
  wikiNoteSchema,
} from '../validators/knowledge.js';

const router = Router();
router.use(authMiddleware);

router.post('/periodic', writeLimiter, validate(periodicNoteSchema), knowledgeController.periodic);
router.get('/graph', knowledgeController.graph);
router.get('/wiki', knowledgeController.listWiki);
router.post('/wiki', writeLimiter, validate(wikiNoteSchema), knowledgeController.createWiki);

router.get('/notes/:noteId/links', validateNoteIdParam, knowledgeController.links);
router.post('/notes/:noteId/sync-links', writeLimiter, validateNoteIdParam, knowledgeController.syncLinks);
router.get('/notes/:noteId/properties', validateNoteIdParam, knowledgeController.properties);
router.put('/notes/:noteId/properties', writeLimiter, validateNoteIdParam, validate(propertiesSchema), knowledgeController.setProperties);
router.post('/notes/:noteId/links/entity', writeLimiter, validateNoteIdParam, validate(entityLinkSchema), knowledgeController.linkEntity);
router.delete('/notes/:noteId/links/entity/:linkId', writeLimiter, validateNoteIdParam, validateLinkIdParam, knowledgeController.unlinkEntity);

router.get('/collections', knowledgeController.listCollections);
router.post('/collections', writeLimiter, validate(collectionSchema), knowledgeController.createCollection);
router.get('/collections/:collectionId/notes', validateCollectionIdParam, knowledgeController.collectionNotes);
router.patch('/collections/:collectionId', writeLimiter, validateCollectionIdParam, validate(updateCollectionSchema), knowledgeController.updateCollection);
router.delete('/collections/:collectionId', writeLimiter, validateCollectionIdParam, knowledgeController.removeCollection);

export default router;
