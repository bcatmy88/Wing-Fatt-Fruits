export const OWNER_SESSION_KEY = 'fruitledger_ads_session_v1';

export interface StoredAuthSession {
  token: string;
  expiresAt: number;
}

export function loadStoredAuthSession(): StoredAuthSession | null {
  try {
    const rawLocal = localStorage.getItem(OWNER_SESSION_KEY);
    const rawSession = sessionStorage.getItem(OWNER_SESSION_KEY);
    const raw = rawLocal || rawSession;
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuthSession>;
    if (
      typeof parsed.token !== 'string' ||
      !parsed.token ||
      typeof parsed.expiresAt !== 'number' ||
      parsed.expiresAt <= Date.now()
    ) {
      localStorage.removeItem(OWNER_SESSION_KEY);
      sessionStorage.removeItem(OWNER_SESSION_KEY);
      return null;
    }
    return { token: parsed.token, expiresAt: parsed.expiresAt };
  } catch {
    return null;
  }
}

export function saveStoredAuthSession(token: string, expiresAt: number): void {
  try {
    const payload = JSON.stringify({ token, expiresAt });
    localStorage.setItem(OWNER_SESSION_KEY, payload);
    sessionStorage.removeItem(OWNER_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

export function clearStoredAuthSession(): void {
  try {
    localStorage.removeItem(OWNER_SESSION_KEY);
    sessionStorage.removeItem(OWNER_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}
