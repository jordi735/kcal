import { useEffect, useState } from 'preact/hooks';
import { captureSession, SESSION_CHANGED_EVENT, SESSION_TOKEN_KEY, USER_KEY, type SessionScope } from '../api';
import { isStorageDenied, readStoredUser } from '../session';
import type { User } from '../types';

export type AuthenticatedSession = { scope: SessionScope; user: User };

function readSession(): AuthenticatedSession | null {
  try {
    const scope = captureSession();
    const user = readStoredUser();
    return scope.token !== null && user !== null ? { scope, user } : null;
  } catch (error) {
    // Some in-app browsers deny site storage. Public pages and the demo
    // can still run without an account. Leave API session checks intact.
    if (isStorageDenied(error)) return null;
    throw error;
  }
}

// Tracker's generation key ensures every login/logout (including another tab)
// discards account-owned data, queued work, selections, and open forms together.
export function useSessionState(): AuthenticatedSession | null {
  const [session, setSession] = useState(readSession);
  useEffect(() => {
    const refresh = () => setSession(readSession());
    const storage = (event: StorageEvent) => {
      if (event.key === null || event.key === SESSION_TOKEN_KEY || event.key === USER_KEY) refresh();
    };
    window.addEventListener(SESSION_CHANGED_EVENT, refresh);
    window.addEventListener('storage', storage);
    refresh();
    return () => {
      window.removeEventListener(SESSION_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', storage);
    };
  }, []);
  return session;
}
