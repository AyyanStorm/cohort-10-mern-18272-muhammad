import apiKeyService from '../services/apiKeyService.js';
import webhookService from '../services/webhookService.js';

export async function listApiKeys(req, res) {
  return res.json({ success: true, data: await apiKeyService.list(req.user.id) });
}

export async function createApiKey(req, res) {
  return res.status(201).json({ success: true, data: await apiKeyService.create(req.user.id, req.body) });
}

export async function revokeApiKey(req, res) {
  return res.json({ success: true, data: await apiKeyService.revoke(req.user.id, req.params.id) });
}

export async function rotateApiKey(req, res) {
  return res.json({ success: true, data: await apiKeyService.rotate(req.user.id, req.params.id) });
}

export async function listWebhooks(req, res) {
  return res.json({ success: true, data: await webhookService.list(req.user.id) });
}

export async function createWebhook(req, res) {
  return res.status(201).json({ success: true, data: await webhookService.create(req.user.id, req.body) });
}

export async function removeWebhook(req, res) {
  return res.json({ success: true, data: await webhookService.remove(req.user.id, req.params.id) });
}

export async function rotateWebhookSecret(req, res) {
  return res.json({ success: true, data: await webhookService.rotateSecret(req.user.id, req.params.id) });
}

export async function listWebhookDeliveries(req, res) {
  return res.json({ success: true, data: await webhookService.listDeliveries(req.user.id, req.params.id, req.query.limit) });
}
