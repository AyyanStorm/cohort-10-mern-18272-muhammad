import axios from 'axios';
import toast from 'react-hot-toast';

import { API_URL } from '../config/env.js';

export const RATE_LIMIT_MESSAGE = 'Slow down a little, try again in a moment';

const REFRESH_EXEMPT_PATHS = new Set([
  '/auth/login',
  '/auth/signup',
  '/auth/login/2fa',
  '/auth/refresh',
  '/auth/supabase',
  '/auth/verify-email',
  '/auth/resend-verification',
  '/auth/forgot-password',
  '/auth/reset-password',
]);

// The access token lives in an httpOnly cookie, so the browser attaches it to
// every request and no JavaScript can read it. `withCredentials` is what makes
// axios send (and accept) that cookie.
export const apiClient = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
  withCredentials: true,
});

function isRefreshExempt(url = '') {
  const path = url.replace(/^https?:\/\/[^/]+/i, '').split('?')[0];
  return REFRESH_EXEMPT_PATHS.has(path);
}

let refreshPromise = null;

// Share one refresh across concurrent 401s: refresh tokens rotate, so two
// parallel refreshes with the same cookie would make the second one fail.
function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = apiClient
      .post('/auth/refresh', {}, { _skipAuthRefresh: true })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

// A 429 is the server asking the user to slow down, not a broken request. Tell
// them once (fixed id collapses a burst of rate-limit errors into one toast) and
// hand the rejection straight back to the caller: no automatic retry here, so a
// draft or form the user is typing into is never replaced or resubmitted.
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error?.response?.status;
    if (status === 429) {
      toast.error(RATE_LIMIT_MESSAGE, { id: 'rate-limited' });
    }

    const original = error?.config;
    if (
      status === 401 &&
      original &&
      !original._retry &&
      !original._skipAuthRefresh &&
      !isRefreshExempt(original.url)
    ) {
      original._retry = true;
      try {
        await refreshSession();
        return apiClient(original);
      } catch {
        return Promise.reject(error);
      }
    }

    return Promise.reject(error);
  },
);

export default apiClient;
