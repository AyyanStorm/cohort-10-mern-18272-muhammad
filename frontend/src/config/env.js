// Single place where Vite's compile-time env is read. Tests map this module to
// src/__mocks__/env.js because import.meta is not valid CommonJS.
export const API_URL = import.meta.env.VITE_API_URL || '/api';
export const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || window.location.origin;

export default { API_URL, SOCKET_URL };
