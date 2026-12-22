import env from '../config/env.js';
import integrationService from '../services/integrationService.js';

export async function listCatalog(req, res) {
  return res.json({ success: true, data: await integrationService.listCatalog(req.user.id) });
}

export async function listConnections(req, res) {
  return res.json({ success: true, data: await integrationService.listConnections(req.user.id) });
}

export async function connect(req, res) {
  const redirectUri = `${env.clientUrl.replace(/\/$/, '')}/api/integrations/${req.params.provider}/callback`;
  return res.json({ success: true, data: await integrationService.startOAuth(req.user.id, req.params.provider, redirectUri) });
}

export async function callback(req, res) {
  try {
    const result = await integrationService.completeOAuth(req.params.provider, req.query);
    return res.redirect(`${env.clientUrl}/integrations?connected=${encodeURIComponent(result.connection.provider)}`);
  } catch (error) {
    const code = error.code || 'INTEGRATION_OAUTH_FAILED';
    return res.redirect(`${env.clientUrl}/integrations?error=${encodeURIComponent(code)}`);
  }
}

export async function disconnect(req, res) {
  return res.json({ success: true, data: await integrationService.revokeConnection(req.user.id, req.params.provider) });
}
