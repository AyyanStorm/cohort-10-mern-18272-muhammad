import { createClient } from '@supabase/supabase-js';

import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config/env.js';

let supabaseClient = null;

export function isSupabaseConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

/**
 * Browser client for Supabase Auth (PKCE). It uses only the public anon key;
 * the resulting Supabase access token is exchanged server-side for MemoSpace's
 * own httpOnly session cookie and is not kept in localStorage afterwards.
 */
export function getSupabaseClient() {
  if (!isSupabaseConfigured()) return null;
  if (!supabaseClient) {
    supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return supabaseClient;
}

export function resetSupabaseClientForTests() {
  supabaseClient = null;
}

export function redirectBrowser(url, { native = false } = {}) {
  if (native) {
    import('@capacitor/browser')
      .then(({ Browser }) => Browser.open({ url }))
      .catch(() => window.location.assign(url));
    return;
  }
  window.location.assign(url);
}

export default { isSupabaseConfigured, getSupabaseClient, redirectBrowser };
