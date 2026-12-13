import { useEffect, useRef, useState } from 'preact/hooks';
import { BrandMark } from '../components/BrandMark';
import { ClearableField } from '../components/ClearableField';
import { ArrowRightIcon } from '../components/Icon';
import { ApiError } from '../api';
import { isStorageDenied } from '../session';
import { isEmail } from '../../shared/email';
import { MAX_EMAIL_BYTES } from '../../shared/constraints';
import styles from './Login.module.css';

type LoginProps = {
  onRequestCode: (email: string) => Promise<void>;
  onVerifyCode: (email: string, code: string) => Promise<void>;
};

type Step = 'email' | 'code';

const RESEND_COOLDOWN_S = 30;

function loginError(error: unknown, fallback: string): string {
  if (isStorageDenied(error)) return 'Allow site storage to sign in.';
  return error instanceof ApiError ? error.message : fallback;
}

export function Login(props: LoginProps) {
  return (
    <main className={styles.shell}>
      <h1 className="visually-hidden">Sign in to KCAL</h1>
      <div className={styles.main}>
        <div className={styles.brandWrap}><BrandMark /></div>
        <div className={styles.hints}>
          <p className={styles.tagline}>A quiet little macro tracker.</p>
          <p className={styles.subtagline}>Four numbers. No noise.</p>
        </div>
      </div>
      <LoginForm {...props} />
    </main>
  );
}

export function LoginForm({ onRequestCode, onVerifyCode }: LoginProps) {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [info, setInfo] = useState<string | undefined>(undefined);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [retryCooldown, setRetryCooldown] = useState(0);
  const codeInputRef = useRef<HTMLInputElement | null>(null);
  const emailValid = isEmail(email);

  useEffect(() => {
    if (step !== 'code') return;
    const t = window.setTimeout(() => codeInputRef.current?.focus(), 50);
    return () => window.clearTimeout(t);
  }, [step]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  useEffect(() => {
    if (retryCooldown <= 0) return;
    const t = window.setTimeout(() => setRetryCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [retryCooldown]);

  const throttle = (err: unknown): boolean => {
    if (!(err instanceof ApiError) || err.status !== 429) return false;
    setRetryCooldown(Math.max(1, err.retryAfterSeconds ?? 30));
    setError('too_many_requests');
    return true;
  };
  const displayError = error === 'too_many_requests'
    ? retryCooldown > 0 ? `Too many attempts. Try again in ${retryCooldown}s.` : 'You can try again now.'
    : error;

  const submitEmail = async () => {
    if (!emailValid || submitting || retryCooldown > 0) return;
    setSubmitting(true);
    setError(undefined);
    setInfo(undefined);
    try {
      await onRequestCode(email);
      setStep('code');
      setCode('');
      setResendCooldown(RESEND_COOLDOWN_S);
    } catch (err) {
      if (!throttle(err)) setError(loginError(err, 'Could not send code'));
    } finally {
      setSubmitting(false);
    }
  };

  const resend = async () => {
    if (resendCooldown > 0 || submitting || retryCooldown > 0) return;
    setSubmitting(true);
    setError(undefined);
    setInfo(undefined);
    try {
      await onRequestCode(email);
      setCode('');
      setInfo('A new code was sent.');
      setResendCooldown(RESEND_COOLDOWN_S);
      codeInputRef.current?.focus();
    } catch (err) {
      if (!throttle(err)) setError(loginError(err, 'Could not resend code'));
    } finally {
      setSubmitting(false);
    }
  };

  const submitCode = async (digits: string) => {
    if (digits.length !== 6 || verifying || retryCooldown > 0) return;
    setVerifying(true);
    setError(undefined);
    setInfo(undefined);
    try {
      await onVerifyCode(email, digits);
    } catch (err) {
      if (throttle(err)) {
        setCode('');
      } else if (err instanceof ApiError && err.message === 'too_many_attempts') {
        setStep('email');
        setCode('');
        setError('Too many attempts — request a new code.');
      } else {
        const message = loginError(err, 'Verification failed');
        setError(
          message === 'invalid_or_expired_code' ? 'Invalid or expired code.' : message,
        );
        setCode('');
        codeInputRef.current?.focus();
      }
    } finally {
      setVerifying(false);
    }
  };

  const useDifferentEmail = () => {
    setStep('email');
    setCode('');
    setError(undefined);
    setInfo(undefined);
    setResendCooldown(0);
  };

  const onCodeInput = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
    if (digits.length === 6) void submitCode(digits);
  };

  return (
    <div className={styles.login}>
      {step === 'email' ? (
        <div className={styles.form}>
          <div className="field">
            <label for="login-email" className="field-label">Email</label>
            <ClearableField
              id="login-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              maxLength={MAX_EMAIL_BYTES}
              value={email}
              onChange={setEmail}
              placeholder="you@example.com"
              className="mono-input"
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitEmail();
              }}
            />
          </div>
          <button
            className={`btn-primary ${styles.submitBtn}`}
            disabled={!emailValid || submitting || retryCooldown > 0}
            onClick={submitEmail}
          >
            {submitting ? (
              'Sending...'
            ) : (
              <>
                Send sign-in code
                <ArrowRightIcon size={16} />
              </>
            )}
          </button>
          {error !== undefined && error !== '' ? (
            <p className={`mono tiny ${styles.errorMsg}`}>{displayError}</p>
          ) : null}
          <p className={`mono tiny ${styles.helpMsg}`}>
            NO PASSWORDS. JUST A 6-DIGIT CODE.
          </p>
        </div>
      ) : (
        <div className={styles.form}>
          <div className={styles.sentCard}>
            <div className={`mono tiny caps ${styles.sentLabel}`}>✓ CODE SENT</div>
            <div className={styles.sentText}>
              Check <span className={`mono ${styles.sentEmail}`}>{email}</span> and enter
              the 6-digit code below.
            </div>
          </div>
          <div className="field">
            <label for="login-code" className="field-label">Code</label>
            <input
              id="login-code"
              ref={codeInputRef}
              type="tel"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              value={code}
              onInput={(e) => onCodeInput(e.currentTarget.value)}
              className={`field-input mono-input ${styles.codeInput}`}
              placeholder="••••••"
              aria-label="6-digit sign-in code"
              disabled={verifying || retryCooldown > 0}
            />
          </div>
          {verifying ? (
            <p className={`mono tiny ${styles.helpMsg}`}>Verifying...</p>
          ) : null}
          {error !== undefined && error !== '' ? (
            <p className={`mono tiny ${styles.errorMsg}`}>{displayError}</p>
          ) : null}
          {info !== undefined && info !== '' && error === undefined && !verifying ? (
            <p className={`mono tiny ${styles.helpMsg}`}>{info}</p>
          ) : null}
          <div className={styles.codeActions}>
            <button
              type="button"
              onClick={resend}
              disabled={resendCooldown > 0 || retryCooldown > 0 || submitting || verifying}
              className={styles.differentEmail}
            >
              {Math.max(resendCooldown, retryCooldown) > 0 ? `Resend in ${Math.max(resendCooldown, retryCooldown)}s` : 'Resend code'}
            </button>
            <button
              type="button"
              onClick={useDifferentEmail}
              className={styles.differentEmail}
              disabled={verifying || retryCooldown > 0}
            >
              Use a different email
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
