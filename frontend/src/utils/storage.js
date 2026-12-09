const TOKEN_KEY = 'notes.token';

export function getToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage can be unavailable (private mode); auth still works for the session.
  }
}

export function clearToken() {
  setToken(null);
}

export default { getToken, setToken, clearToken };
