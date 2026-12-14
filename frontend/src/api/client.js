import axios from 'axios';
import toast from 'react-hot-toast';

import { API_URL } from '../config/env.js';

export const RATE_LIMIT_MESSAGE = 'Slow down a little, try again in a moment';

// The access token lives in an httpOnly cookie, so the browser attaches it to
// every request and no JavaScript can read it. `withCredentials` is what makes
// axios send (and accept) that cookie.
export const apiClient = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
  withCredentials: true,
});

// A 429 is the server asking the user to slow down, not a broken request. Tell
// them once (fixed id collapses a burst of rate-limit errors into one toast) and
// hand the rejection straight back to the caller: no automatic retry here, so a
// draft or form the user is typing into is never replaced or resubmitted.
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 429) {
      toast.error(RATE_LIMIT_MESSAGE, { id: 'rate-limited' });
    }
    return Promise.reject(error);
  },
);

export default apiClient;
