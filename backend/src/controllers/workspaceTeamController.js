import workspaceTeamService from '../services/workspaceTeamService.js';

function respond(res, data, status = 200) {
  return res.status(status).json({ success: true, data });
}

export async function listMembers(req, res) {
  return respond(res, await workspaceTeamService.listMembers(req.user.id, req.params.id));
}

export async function addMember(req, res) {
  return respond(res, await workspaceTeamService.addMember(req.user.id, req.params.id, req.body), 201);
}

export async function updateMemberRole(req, res) {
  return respond(res, await workspaceTeamService.updateMemberRole(req.user.id, req.params.id, req.params.memberId, req.body));
}

export async function removeMember(req, res) {
  return respond(res, await workspaceTeamService.removeMember(req.user.id, req.params.id, req.params.memberId));
}

export async function revokeInvite(req, res) {
  return respond(res, await workspaceTeamService.revokeInvite(req.user.id, req.params.id, req.params.inviteId));
}

export async function listActivity(req, res) {
  return respond(res, await workspaceTeamService.listActivity(req.user.id, req.params.id, req.query.limit));
}

export async function overview(req, res) {
  return respond(res, await workspaceTeamService.overview(req.user.id, req.params.id));
}
