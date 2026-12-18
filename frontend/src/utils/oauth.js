export const PROVIDER_LABELS = {
  google: 'Google',
  facebook: 'Facebook',
  apple: 'Apple',
};

export const OAUTH_REDIRECT_STORAGE_KEY = 'memospace.oauth.redirect';

export const SOCIAL_AUTH_NOT_CONFIGURED_MESSAGE =
  'Social sign-in is not configured yet. Add the Supabase project URL and anon key to enable Google, Facebook and Apple.';

export function describeOAuthError(params) {
  const code = params.get('error_code') || params.get('error') || '';
  const description = params.get('error_description') || '';
  const combined = `${code} ${description}`.toLowerCase();

  if (/access_denied|cancel|denied|popup_closed/.test(combined)) {
    return 'Sign in was cancelled. You can try again whenever you are ready.';
  }
  if (/not configured|provider is not enabled|unsupported provider/.test(combined)) {
    return 'That sign-in provider is not configured yet. Please use email and password or try another provider.';
  }
  if (/redirect|site url/.test(combined)) {
    return 'The sign-in redirect URL is not allowed. Check the Supabase redirect URL configuration.';
  }
  if (description) {
    return `Sign in could not be completed: ${description.slice(0, 180)}`;
  }
  return 'Sign in could not be completed. Please try again.';
}

export function describeOAuthException(error, fallback = 'Sign in could not be completed. Please try again.') {
  const apiCode = error?.response?.data?.error?.code;
  const apiMessage = error?.response?.data?.error?.message;
  const message = error?.error_description || apiMessage || error?.message || '';
  if (error?.userMessage) return error.userMessage;
  if (apiCode === 'SOCIAL_AUTH_NOT_CONFIGURED') return SOCIAL_AUTH_NOT_CONFIGURED_MESSAGE;
  if (apiMessage && apiMessage.length < 180) return apiMessage;
  const combined = `${error?.error_code || ''} ${apiCode || ''} ${message}`.toLowerCase();
  if (/access_denied|cancel|denied/.test(combined)) {
    return 'Sign in was cancelled. You can try again whenever you are ready.';
  }
  if (/not configured|not enabled|missing supabase/i.test(message)) {
    return SOCIAL_AUTH_NOT_CONFIGURED_MESSAGE;
  }
  if (/redirect.*(not allowed|invalid)|site url/.test(combined)) {
    return 'The sign-in redirect URL is not allowed. Check the Supabase redirect URL configuration.';
  }
  if (message && message.length < 180) return message;
  return fallback;
}
