import axios from 'axios';

import { API_URL } from '../config/env.js';

// The access token lives in an httpOnly cookie, so the browser attaches it to
// every request and no JavaScript can read it. `withCredentials` is what makes
// axios send (and accept) that cookie.
export const apiClient = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
  withCredentials: true,
});

export default apiClient;
