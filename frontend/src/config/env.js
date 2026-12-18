// Single place where Vite's compile-time env is read. Tests map this module to
// src/__mocks__/env.js because import.meta is not valid CommonJS.
export const API_URL = import.meta.env.VITE_API_URL || '/api';
export const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || window.location.origin;
// Supabase Auth social login. These are public client values (URL + anon /
// publishable key); never put a service-role key in Vite env.
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export default { API_URL, SOCKET_URL, SUPABASE_URL, SUPABASE_ANON_KEY };
