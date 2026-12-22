import { Router } from 'express';

import workspaceController from '../controllers/workspaceController.js';
import * as workspaceTeamController from '../controllers/workspaceTeamController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import { addWorkspaceMemberSchema, createWorkspaceSchema, updateWorkspaceMemberSchema, updateWorkspaceSchema } from '../validators/workspace.js';

const router = Router();

router.use(authMiddleware);

router.get('/', workspaceController.list);
router.post('/', writeLimiter, validate(createWorkspaceSchema), workspaceController.create);
router.patch('/:id', writeLimiter, validate(updateWorkspaceSchema), workspaceController.update);
router.delete('/:id', writeLimiter, workspaceController.remove);

router.get('/:id/overview', workspaceTeamController.overview);
router.get('/:id/members', workspaceTeamController.listMembers);
router.post('/:id/members', writeLimiter, validate(addWorkspaceMemberSchema), workspaceTeamController.addMember);
router.patch('/:id/members/:memberId', writeLimiter, validate(updateWorkspaceMemberSchema), workspaceTeamController.updateMemberRole);
router.delete('/:id/members/:memberId', writeLimiter, workspaceTeamController.removeMember);
router.delete('/:id/invites/:inviteId', writeLimiter, workspaceTeamController.revokeInvite);
router.get('/:id/activity', workspaceTeamController.listActivity);

export default router;
