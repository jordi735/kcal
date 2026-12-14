import { useEffect, useState } from 'preact/hooks';
import {
  captureSession, observeSessionToken, SESSION_CHANGED_EVENT, SESSION_TOKEN_KEY, USER_KEY, type SessionScope,
} from '../api';
import { isStorageDenied, readStoredUser } from '../session';
import type { User } from '../types';

export type AuthenticatedSession = { scope: SessionScope; user: User };
type SessionState = AuthenticatedSession | { scope: SessionScope; user: null };

function readSession(): SessionState {
  try {
    const scope = captureSession();
    return { scope, user: scope.token === null ? null : readStoredUser() };
  } catch (error) {
    // Some in-app browsers deny site storage. Public pages and the demo
    // can still run without an account. Leave API session checks intact.
    if (isStorageDenied(error)) return { scope: observeSessionToken(null), user: null };
    throw error;
  }
}

// Tracker's generation key ensures every login/logout (including another tab)
// discards account-owned data, queued work, selections, and open forms together.
export function useSessionState(): SessionState {
  const [session, setSession] = useState(readSession);
  useEffect(() => {
    const refresh = () => setSession(readSession());
    const storage = (event: StorageEvent) => {
      // A suspended tab can receive both sign-in and logout after the
      // bearer has already returned to null. Retire its old drafts and
      // requests, but always read the current value for the next screen.
      if (event.key === SESSION_TOKEN_KEY && event.oldValue !== event.newValue) {
        observeSessionToken(event.newValue);
      }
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
