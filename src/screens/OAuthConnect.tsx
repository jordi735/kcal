import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError, type SessionScope } from '../api';
import type { OAuthConsent, OAuthDecision } from '../types';
import { AccountCard } from '../components/AccountCard';
import { ConnectionIntro } from '../components/ConnectionIntro';
import { ArrowLeftIcon, ArrowRightIcon } from '../components/Icon';
import styles from './OAuthConnect.module.css';

export function OAuthConnect({ request, session }: { request: string; session: SessionScope }) {
  const scope = useRef(session).current;
  const [consent, setConsent] = useState<OAuthConsent | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api<OAuthConsent>(`/oauth/consent?request=${request}`, { session: scope }).then((data) => {
      if (cancelled) return;
      // An older server may still return a read-only request during deployment.
      if (!Array.isArray(data.scopes) || data.scopes.length !== 2
        || !data.scopes.includes('kcal:read') || !data.scopes.includes('kcal:write')) {
        setError('This connection requires read and write access. Start again from your chat app.');
        return;
      }
      setConsent(data);
    }).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load this connection.');
    });
    return () => { cancelled = true; };
  }, [request, scope]);

  const decide = async (allow: boolean) => {
    if (pending !== null) return;
    setPending(allow);
    setError('');
    try {
      const result = await api<OAuthDecision>('/oauth/consent', {
        method: 'POST', body: { request, allow }, session: scope,
      });
      window.location.assign(result.redirect_url);
    } catch (err) {
      // The request may have expired or been decided in another tab.
      if (err instanceof ApiError && err.status === 400) setConsent(null);
      setError(err instanceof Error ? err.message : 'Could not finish connecting.');
      setPending(null);
    }
  };

  return (
    <main className={styles.shell}>
      <div className={styles.content}>
        <ConnectionIntro>
          <h1>Connect to KCAL</h1>
          {consent ? (
            <p>
              Connecting <strong><bdi>{consent.client_name}</bdi></strong> to KCAL requires <strong>read and write access</strong>.
            </p>
          ) : !error && <p role="status">Loading connection…</p>}
        </ConnectionIntro>

        {consent && <>
          <AccountCard email={consent.email} />
          <section>
            <h2 className={`mono tiny caps ${styles.label}`}>Requested permissions</h2>
            <dl className={styles.permissions}>
              <dt className="mono tiny caps">Read</dt>
              <dd>View your food log, saved foods, calorie and macro totals, goals, and weigh-ins, including notes and bathroom details.</dd>
              <dt className="mono tiny caps">Write</dt>
              <dd>Add, edit, and delete food entries, groups, and saved or temporary foods.</dd>
            </dl>
            <p className={styles.detail}>
              Changing a food’s nutrition updates past totals. Deleting a food or group also deletes its linked entries.
            </p>
          </section>
          <p className={styles.destination}>Return to <bdi className="mono">{consent.redirect_host}</bdi></p>
        </>}

        {error && <p role="alert" className={styles.error}>{error}</p>}
        {consent ? (
          <div className={styles.actions}>
            <button className="btn-primary" disabled={pending !== null} onClick={() => void decide(true)}>
              {pending === true ? 'Connecting…' : <>Allow read and write <ArrowRightIcon /></>}
            </button>
            <button className="btn-secondary" disabled={pending !== null} onClick={() => void decide(false)}>
              {pending === false ? 'Denying…' : 'Deny'}
            </button>
          </div>
        ) : error && (
          <a className={styles.back} href="/"><ArrowLeftIcon /> Back to KCAL</a>
        )}
      </div>
    </main>
  );
}
