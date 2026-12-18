import env from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const ALLOWED_PROVIDERS = new Set(['google', 'facebook', 'apple']);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN_MIN_LENGTH = 20;
const TOKEN_MAX_LENGTH = 8192;
const REQUEST_TIMEOUT_MS = 8000;

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function cleanAvatarUrl(value) {
  if (typeof value !== 'string' || !value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.href.slice(0, 500);
  } catch {
    return null;
  }
}

function displayName(metadata, email) {
  const full = cleanText(metadata.full_name, 100);
  if (full) return full;
  const combined = [metadata.given_name, metadata.family_name]
    .map((part) => cleanText(part, 60))
    .filter(Boolean)
    .join(' ');
  if (combined) return combined.slice(0, 100);
  const name = cleanText(metadata.name, 100);
  if (name) return name;
  const localPart = email.split('@')[0] || 'MemoSpace user';
  return localPart.slice(0, 100);
}

export function isSupabaseConfigured() {
  return Boolean(env.supabase.url && env.supabase.anonKey);
}

/**
 * Validates a Supabase access token with the project's Auth API. This is the
 * server-side "get user" check documented by Supabase; it uses only the public
 * anon key (never a service-role key) and confirms the token was issued by the
 * configured project.
 */
export const supabaseAuthService = {
  isConfigured: isSupabaseConfigured,

  async verifyAccessToken(accessToken) {
    if (!isSupabaseConfigured()) {
      const error = new AppError(
        'Social sign-in is not configured yet. Add SUPABASE_URL and SUPABASE_ANON_KEY on the server.',
        503,
        'SOCIAL_AUTH_NOT_CONFIGURED',
      );
      error.expose = true;
      throw error;
    }

    if (
      typeof accessToken !== 'string' ||
      accessToken.length < TOKEN_MIN_LENGTH ||
      accessToken.length > TOKEN_MAX_LENGTH ||
      /\s/.test(accessToken)
    ) {
      throw new AppError('Invalid social sign-in token', 401, 'INVALID_SOCIAL_TOKEN');
    }

    let response;
    try {
      response = await fetch(`${env.supabase.url}/auth/v1/user`, {
        method: 'GET',
        headers: {
          apikey: env.supabase.anonKey,
          Authorization: `Bearer ${accessToken}`,
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      const error = new AppError(
        'Could not reach the authentication provider. Please try again.',
        503,
        'SOCIAL_AUTH_UNAVAILABLE',
      );
      error.expose = true;
      throw error;
    }

    if (!response.ok) {
      throw new AppError(
        'Social sign-in could not be verified. Please try again.',
        401,
        'INVALID_SOCIAL_TOKEN',
      );
    }

    const profile = await response.json().catch(() => null);
    if (!profile || typeof profile.id !== 'string' || !profile.email) {
      throw new AppError(
        'Social sign-in did not return a valid account.',
        401,
        'INVALID_SOCIAL_TOKEN',
      );
    }

    if (!UUID_PATTERN.test(profile.id)) {
      throw new AppError(
        'Social sign-in did not return a valid account id.',
        401,
        'INVALID_SOCIAL_TOKEN',
      );
    }

    const email = String(profile.email).trim().toLowerCase();
    if (email.length > 255 || !email.includes('@')) {
      throw new AppError(
        'Social sign-in did not return a valid email address.',
        400,
        'SOCIAL_EMAIL_INVALID',
      );
    }

    const provider =
      profile.app_metadata?.provider || profile.identities?.[0]?.provider || '';
    if (!ALLOWED_PROVIDERS.has(provider)) {
      throw new AppError('This sign-in provider is not supported', 400, 'UNSUPPORTED_PROVIDER');
    }

    const metadata = profile.user_metadata || {};
    const emailVerified = Boolean(
      profile.email_confirmed_at ||
        profile.confirmed_at ||
        metadata.email_verified === true,
    );

    return {
      id: profile.id,
      email,
      provider,
      name: displayName(metadata, email),
      avatarUrl: cleanAvatarUrl(metadata.avatar_url || metadata.picture),
      emailVerified,
      emailConfirmedAt: profile.email_confirmed_at || profile.confirmed_at || null,
      isPrivateRelay: /@privaterelay\.appleid\.com$/i.test(email),
    };
  },
};

export default supabaseAuthService;
