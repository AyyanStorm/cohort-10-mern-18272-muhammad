import automationService from '../services/automationService.js';

export async function listRules(req, res) {
  return res.json({ success: true, data: await automationService.listRules(req.user.id) });
}

export async function createRule(req, res) {
  return res.status(201).json({ success: true, data: await automationService.createRule(req.user.id, req.body) });
}

export async function updateRule(req, res) {
  return res.json({ success: true, data: await automationService.updateRule(req.user.id, req.params.id, req.body) });
}

export async function deleteRule(req, res) {
  return res.json({ success: true, data: await automationService.deleteRule(req.user.id, req.params.id) });
}

export async function listRuns(req, res) {
  return res.json({ success: true, data: await automationService.listRuns(req.user.id, req.query.ruleId || null, req.query.limit) });
}

export async function runRule(req, res) {
  return res.json({ success: true, data: await automationService.runRuleNow(req.user.id, req.params.id) });
}

export async function listInboundTokens(req, res) {
  return res.json({ success: true, data: await automationService.listInboundTokens(req.user.id) });
}

export async function createInboundToken(req, res) {
  return res.status(201).json({ success: true, data: await automationService.createInboundToken(req.user.id, req.body) });
}

export async function revokeInboundToken(req, res) {
  return res.json({ success: true, data: await automationService.revokeInboundToken(req.user.id, req.params.id) });
}

export async function inboundEmail(req, res) {
  return res.status(201).json({ success: true, data: await automationService.ingestEmail(req.params.token, req.body) });
}

export async function inboundShare(req, res) {
  return res.status(201).json({ success: true, data: await automationService.ingestShare(req.params.token, req.body) });
}
