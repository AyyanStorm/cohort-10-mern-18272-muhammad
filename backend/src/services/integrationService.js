import crypto from 'node:crypto';

import { db } from '../config/db.js';
import env from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import auditService from './auditService.js';

export const INTEGRATION_PROVIDERS = [
  { id: 'google_drive', label: 'Google Drive', category: 'Storage', authType: 'oauth2', scopes: ['https://www.googleapis.com/auth/drive.file'], envPrefix: 'GOOGLE_DRIVE', authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth', tokenUrl: 'https://oauth2.googleapis.com/token' },
  { id: 'google_calendar', label: 'Google Calendar', category: 'Calendar', authType: 'oauth2', scopes: ['https://www.googleapis.com/auth/calendar.events'], envPrefix: 'GOOGLE_CALENDAR', authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth', tokenUrl: 'https://oauth2.googleapis.com/token' },
  { id: 'gmail', label: 'Gmail', category: 'Email', authType: 'oauth2', scopes: ['https://www.googleapis.com/auth/gmail.readonly'], envPrefix: 'GMAIL', authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth', tokenUrl: 'https://oauth2.googleapis.com/token' },
  { id: 'outlook', label: 'Outlook', category: 'Email & Calendar', authType: 'oauth2', scopes: ['offline_access', 'Mail.Read', 'Calendars.ReadWrite'], envPrefix: 'OUTLOOK', authorizeUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token' },
  { id: 'onedrive', label: 'OneDrive', category: 'Storage', authType: 'oauth2', scopes: ['offline_access', 'Files.ReadWrite'], envPrefix: 'ONEDRIVE', authorizeUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token' },
  { id: 'dropbox', label: 'Dropbox', category: 'Storage', authType: 'oauth2', scopes: ['files.content.write', 'files.content.read'], envPrefix: 'DROPBOX', authorizeUrl: 'https://www.dropbox.com/oauth2/authorize', tokenUrl: 'https://api.dropboxapi.com/oauth2/token' },
  { id: 'slack', label: 'Slack', category: 'Messaging', authType: 'oauth2', scopes: ['chat:write', 'channels:read'], envPrefix: 'SLACK', authorizeUrl: 'https://slack.com/oauth/v2/authorize', tokenUrl: 'https://slack.com/api/oauth.v2.access' },
  { id: 'discord', label: 'Discord', category: 'Messaging', authType: 'oauth2', scopes: ['identify', 'webhook.incoming'], envPrefix: 'DISCORD', authorizeUrl: 'https://discord.com/oauth2/authorize', tokenUrl: 'https://discord.com/api/oauth2/token' },
  { id: 'teams', label: 'Microsoft Teams', category: 'Messaging', authType: 'oauth2', scopes: ['offline_access', 'Team.ReadBasic.All'], envPrefix: 'TEAMS', authorizeUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token' },
  { id: 'zoom', label: 'Zoom', category: 'Meetings', authType: 'oauth2', scopes: ['meeting:write'], envPrefix: 'ZOOM', authorizeUrl: 'https://zoom.us/oauth/authorize', tokenUrl: 'https://zoom.us/oauth/token' },
  { id: 'github', label: 'GitHub', category: 'Developer', authType: 'oauth2', scopes: ['repo', 'read:user'], envPrefix: 'GITHUB', authorizeUrl: 'https://github.com/login/oauth/authorize', tokenUrl: 'https://github.com/login/oauth/access_token' },
  { id: 'zapier', label: 'Zapier', category: 'Automation', authType: 'apiKey', scopes: [], envPrefix: 'ZAPIER' },
  { id: 'make', label: 'Make', category: 'Automation', authType: 'apiKey', scopes: [], envPrefix: 'MAKE' },
  { id: 'n8n', label: 'n8n', category: 'Automation', authType: 'apiKey', scopes: [], envPrefix: 'N8N' },
];

function providerDef(providerId) {
  const provider = INTEGRATION_PROVIDERS.find((item) => item.id === providerId);
  if (!provider) throw new AppError('Unsupported integration provider', 400, 'INTEGRATION_PROVIDER_INVALID');
  return provider;
}

function requiredEnv(provider) {
  if (provider.authType === 'oauth2') return [`${provider.envPrefix}_CLIENT_ID`, `${provider.envPrefix}_CLIENT_SECRET`];
  return [`${provider.envPrefix}_API_KEY`];
}

export function isProviderConfigured(provider) {
  return requiredEnv(provider).every((name) => Boolean(String(process.env[name] || '').trim()));
}

function vaultKey() {
  const material = process.env.INTEGRATION_TOKEN_KEY || env.jwt.secret;
  return crypto.scryptSync(material, 'memospace-integration-vault', 32);
}

export function encryptToken(plainText) {
  if (!plainText) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', vaultKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64')}.${tag.toString('base64')}.${ciphertext.toString('base64')}`;
}

export function decryptToken(payload) {
  if (!payload) return null;
  const parts = String(payload).split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') throw new AppError('Stored integration token is invalid', 500, 'INTEGRATION_TOKEN_CORRUPT');
  const decipher = crypto.createDecipheriv('aes-256-gcm', vaultKey(), Buffer.from(parts[1], 'base64'));
  decipher.setAuthTag(Buffer.from(parts[2], 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64')), decipher.final()]).toString('utf8');
}

function parseScopes(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  try {
    return JSON.parse(value);
  } catch {
    return [];
  }
}

function connectionDto(row) {
  return {
    id: row.id,
    provider: row.provider,
    accountLabel: row.account_label || '',
    scopes: parseScopes(row.scopes),
    tokenExpiresAt: row.token_expires_at,
    connectedAt: row.connected_at,
    revokedAt: row.revoked_at,
  };
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export const integrationService = {
  INTEGRATION_PROVIDERS,

  async listCatalog(userId) {
    const connections = await db('integration_connections').where({ user_id: userId }).whereNull('revoked_at');
    const byProvider = new Map(connections.map((row) => [row.provider, connectionDto(row)]));
    return {
      providers: INTEGRATION_PROVIDERS.map((provider) => ({
        id: provider.id,
        label: provider.label,
        category: provider.category,
        authType: provider.authType,
        scopes: provider.scopes,
        requiredEnv: requiredEnv(provider),
        configured: isProviderConfigured(provider),
        connection: byProvider.get(provider.id) || null,
      })),
    };
  },

  async listConnections(userId) {
    const rows = await db('integration_connections').where({ user_id: userId }).whereNull('revoked_at').orderBy('connected_at', 'desc');
    return { connections: rows.map(connectionDto) };
  },

  async saveConnection(userId, providerId, { accessToken, refreshToken = null, scopes = null, expiresAt = null, accountLabel = '' }) {
    const provider = providerDef(providerId);
    if (!accessToken) throw new AppError('An access token is required', 400, 'INTEGRATION_TOKEN_REQUIRED');
    const data = {
      user_id: userId,
      provider: provider.id,
      account_label: String(accountLabel || '').slice(0, 200) || null,
      scopes: JSON.stringify(Array.isArray(scopes) ? scopes : provider.scopes),
      encrypted_access_token: encryptToken(accessToken),
      encrypted_refresh_token: encryptToken(refreshToken),
      token_expires_at: expiresAt ? new Date(expiresAt) : null,
      connected_at: new Date(),
      revoked_at: null,
      updated_at: new Date(),
    };
    const existing = await db('integration_connections').where({ user_id: userId, provider: provider.id }).first();
    if (existing) {
      await db('integration_connections').where({ id: existing.id }).update(data);
    } else {
      await db('integration_connections').insert(data);
    }
    await auditService.log({ actorId: userId, action: 'integration.connected', targetType: 'integration', targetId: provider.id, metadata: { provider: provider.id } }).catch(() => null);
    const row = await db('integration_connections').where({ user_id: userId, provider: provider.id }).first();
    return { connection: connectionDto(row) };
  },

  async getConnectionToken(userId, providerId) {
    const provider = providerDef(providerId);
    const row = await db('integration_connections').where({ user_id: userId, provider: provider.id }).whereNull('revoked_at').first();
    if (!row) throw new AppError('Integration is not connected', 404, 'INTEGRATION_NOT_CONNECTED');
    return {
      accessToken: decryptToken(row.encrypted_access_token),
      refreshToken: decryptToken(row.encrypted_refresh_token),
      expiresAt: row.token_expires_at,
      scopes: parseScopes(row.scopes),
    };
  },

  async revokeConnection(userId, providerId) {
    const provider = providerDef(providerId);
    const row = await db('integration_connections').where({ user_id: userId, provider: provider.id }).first();
    if (!row) throw new AppError('Integration connection not found', 404, 'INTEGRATION_NOT_CONNECTED');
    await db('integration_connections').where({ id: row.id }).update({
      encrypted_access_token: null,
      encrypted_refresh_token: null,
      revoked_at: new Date(),
      updated_at: new Date(),
    });
    await auditService.log({ actorId: userId, action: 'integration.revoked', targetType: 'integration', targetId: provider.id, metadata: { provider: provider.id } }).catch(() => null);
    return { provider: provider.id, revoked: true };
  },

  async startOAuth(userId, providerId, redirectUri) {
    const provider = providerDef(providerId);
    if (provider.authType !== 'oauth2') throw new AppError('This provider does not use OAuth', 400, 'INTEGRATION_NOT_OAUTH');
    if (!isProviderConfigured(provider)) {
      throw new AppError(`Connect ${provider.label} by adding ${requiredEnv(provider).join(' and ')} to the server environment`, 503, 'PROVIDER_NOT_CONFIGURED');
    }
    const state = crypto.randomBytes(32).toString('hex');
    const targetRedirect = redirectUri || `${env.clientUrl.replace(/\/$/, '')}/api/integrations/${provider.id}/callback`;
    await db('integration_oauth_states').insert({
      user_id: userId,
      provider: provider.id,
      state_hash: sha256(state),
      redirect_uri: targetRedirect,
      expires_at: new Date(Date.now() + 10 * 60_000),
    });
    const url = new URL(provider.authorizeUrl);
    url.searchParams.set('client_id', process.env[`${provider.envPrefix}_CLIENT_ID`]);
    url.searchParams.set('redirect_uri', targetRedirect);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', provider.scopes.join(' '));
    url.searchParams.set('state', state);
    if (provider.id.startsWith('google_') || provider.id === 'gmail') url.searchParams.set('access_type', 'offline');
    if (provider.id === 'dropbox') url.searchParams.set('token_access_type', 'offline');
    return { authUrl: url.toString(), provider: provider.id };
  },

  async completeOAuth(providerId, { code, state, error }) {
    const provider = providerDef(providerId);
    if (error) throw new AppError(`Provider denied authorization: ${String(error).slice(0, 100)}`, 400, 'INTEGRATION_OAUTH_DENIED');
    if (!code || !state) throw new AppError('OAuth callback is missing code or state', 400, 'INTEGRATION_OAUTH_INVALID');
    const stateRow = await db('integration_oauth_states').where({ state_hash: sha256(state), provider: provider.id }).first();
    if (!stateRow || new Date(stateRow.expires_at).getTime() <= Date.now()) {
      throw new AppError('OAuth state is invalid or expired', 400, 'INTEGRATION_OAUTH_STATE_INVALID');
    }
    await db('integration_oauth_states').where({ id: stateRow.id }).del();
    if (!isProviderConfigured(provider)) throw new AppError('Provider credentials are not configured', 503, 'PROVIDER_NOT_CONFIGURED');
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: stateRow.redirect_uri,
      client_id: process.env[`${provider.envPrefix}_CLIENT_ID`],
      client_secret: process.env[`${provider.envPrefix}_CLIENT_SECRET`],
    });
    const response = await fetch(provider.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: body.toString(),
    });
    const tokenData = await response.json().catch(() => ({}));
    if (!response.ok || !tokenData.access_token) {
      throw new AppError('Could not exchange the authorization code with the provider', 502, 'INTEGRATION_OAUTH_EXCHANGE_FAILED');
    }
    const scopes = tokenData.scope ? String(tokenData.scope).split(/[ ,]+/).filter(Boolean) : provider.scopes;
    const expiresAt = tokenData.expires_in ? new Date(Date.now() + Number(tokenData.expires_in) * 1000) : null;
    const { connection } = await this.saveConnection(stateRow.user_id, provider.id, {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token || null,
      scopes,
      expiresAt,
      accountLabel: tokenData.account?.email || tokenData.authed_user?.id || '',
    });
    return { connection, userId: stateRow.user_id };
  },
};

export default integrationService;
