import { useEffect, useRef, useState } from 'preact/hooks';
import { api, type SessionScope } from '../api';
import type { OAuthConsent, OAuthDecision } from '../types';
import { AccountCard } from '../components/AccountCard';
import { ConnectionIntro } from '../components/ConnectionIntro';
import { ArrowLeftIcon, ArrowRightIcon } from '../components/Icon';
import styles from './OAuthConnect.module.css';

export function OAuthConnect({ request, session }: { request: string; session: SessionScope }) {
  const scope = useRef(session).current;
  const [consent, setConsent] = useState<OAuthConsent | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<'allow' | 'deny' | null>(null);
  const canWrite = consent?.scopes.includes('kcal:write') === true;

  useEffect(() => {
    let cancelled = false;
    void api<OAuthConsent>(`/oauth/consent?request=${request}`, { session: scope }).then((data) => {
      if (!cancelled) setConsent(data);
    }).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load this connection.');
    });
    return () => { cancelled = true; };
  }, [request, scope]);

  const decide = async (decision: 'allow' | 'deny') => {
    if (pending) return;
    setPending(decision);
    setError('');
    try {
      const result = await api<OAuthDecision>('/oauth/consent', {
        method: 'POST', body: { request, allow: decision === 'allow' }, session: scope,
      });
      window.location.assign(result.redirect_url);
    } catch (err) {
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
              <strong><bdi>{consent.client_name}</bdi></strong> wants <strong>{canWrite ? 'read and write' : 'read'} access</strong> to your KCAL account.
            </p>
          ) : !error && <p role="status">Loading connection…</p>}
        </ConnectionIntro>

        {consent && <>
          <AccountCard email={consent.email} />
          <section>
            <h2 className={`mono tiny caps ${styles.label}`}>Requested permissions</h2>
            <dl className={styles.permissions}>
              <dt className="mono tiny caps">Read</dt>
              <dd>View your food logs, saved foods, calorie and macro totals, goals, and weigh-ins.</dd>
              {canWrite && <>
                <dt className="mono tiny caps">Write</dt>
                <dd>Add, edit, and delete food logs and saved foods.</dd>
              </>}
            </dl>
            <p className={styles.detail}>
              {canWrite
                ? 'Editing saved food nutrition updates past totals. Deleting a saved food also deletes its food logs.'
                : 'Your data cannot be changed through this connection.'}
            </p>
          </section>
          <p className={styles.destination}>Return to <bdi className="mono">{consent.redirect_host}</bdi></p>
        </>}

        {error && <p role="alert" className={styles.error}>{error}</p>}
        {consent ? (
          <div className={styles.actions}>
            <button className="btn-primary" disabled={pending !== null} onClick={() => void decide('allow')}>
              {pending === 'allow' ? 'Connecting…' : <>Allow access <ArrowRightIcon /></>}
            </button>
            <button className="btn-secondary" disabled={pending !== null} onClick={() => void decide('deny')}>
              {pending === 'deny' ? 'Denying…' : 'Deny'}
            </button>
          </div>
        ) : error && (
          <a className={styles.back} href="/"><ArrowLeftIcon /> Back to KCAL</a>
        )}
      </div>
    </main>
  );
}
