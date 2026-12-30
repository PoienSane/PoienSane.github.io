const TOKEN_KEY = "ws-player-token-v2";
let volatileToken: string | null = null;
let storageAvailable = true;

export function getToken(): string | null {
  try {
    const value = localStorage.getItem(TOKEN_KEY);
    if (value) { volatileToken = value; storageAvailable = true; return value; }
    return storageAvailable ? null : volatileToken;
  } catch {
    storageAvailable = false;
    return volatileToken;
  }
}
export function setToken(token: string | null) {
  volatileToken = token;
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token); else localStorage.removeItem(TOKEN_KEY);
    storageAvailable = true;
  } catch { storageAvailable = false; }
}
