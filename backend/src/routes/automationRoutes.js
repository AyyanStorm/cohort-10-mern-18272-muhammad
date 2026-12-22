import { Router } from 'express';

import * as automationController from '../controllers/automationController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate, { validateIdParam } from '../middlewares/validate.js';
import {
  createAutomationRuleSchema,
  createInboundTokenSchema,
  updateAutomationRuleSchema,
} from '../validators/automation.js';

const router = Router();
router.use(authMiddleware);

router.get('/rules', automationController.listRules);
router.post('/rules', writeLimiter, validate(createAutomationRuleSchema), automationController.createRule);
router.patch('/rules/:id', writeLimiter, validateIdParam, validate(updateAutomationRuleSchema), automationController.updateRule);
router.delete('/rules/:id', writeLimiter, validateIdParam, automationController.deleteRule);
router.post('/rules/:id/run', writeLimiter, validateIdParam, automationController.runRule);
router.get('/runs', automationController.listRuns);

router.get('/inbound-tokens', automationController.listInboundTokens);
router.post('/inbound-tokens', writeLimiter, validate(createInboundTokenSchema), automationController.createInboundToken);
router.delete('/inbound-tokens/:id', writeLimiter, validateIdParam, automationController.revokeInboundToken);

export default router;
