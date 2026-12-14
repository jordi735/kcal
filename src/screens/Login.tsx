import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { BrandMark } from '../components/BrandMark';
import { ClearableField } from '../components/ClearableField';
import { ArrowRightIcon } from '../components/Icon';
import { ApiError } from '../api';
import { isStorageDenied, isStorageFull } from '../session';
import { isEmail } from '../../shared/email';
import { MAX_EMAIL_BYTES } from '../../shared/constraints';
import styles from './Login.module.css';

type LoginProps = {
  onRequestCode: (email: string) => Promise<void>;
  onVerifyCode: (email: string, code: string) => Promise<void>;
};

type Step = 'email' | 'code';

const RESEND_COOLDOWN_S = 30;

// Mobile browsers suspend background timers. A tick updates the display, but
// the deadline determines how long the user still needs to wait.
function useCountdown() {
  const deadline = useRef(0);
  const [seconds, setSeconds] = useState(0);
  const running = seconds > 0;
  useEffect(() => {
    if (!running) return;
    const update = () => setSeconds(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  function start(duration: number) {
    deadline.current = Date.now() + duration * 1000;
    setSeconds(duration);
  }

  return [seconds, start] as const;
}

function loginError(error: unknown, fallback: string): string {
  if (isStorageFull(error)) return 'Free up site storage, then request a new code.';
  if (isStorageDenied(error)) return 'Allow site storage to sign in.';
  if (error instanceof ApiError) {
    if (error.message === 'invalid_or_expired_code') return 'Invalid or expired code.';
    if (error.message === 'invalid_email') return 'Enter a valid email address.';
  }
  return fallback;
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
  const [pending, setPending] = useState<'sending' | 'verifying' | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const [info, setInfo] = useState<string | undefined>(undefined);
  const [resendCooldown, startResendCooldown] = useCountdown();
  const [retryCooldown, startRetryCooldown] = useCountdown();
  const codeInputRef = useRef<HTMLInputElement | null>(null);
  const emailValid = isEmail(email);

  const locked = pending !== null || retryCooldown > 0;
  const resendWait = Math.max(resendCooldown, retryCooldown);

  useLayoutEffect(() => {
    // Focus only after the input is enabled. A delayed response must not
    // pull focus back from a visitor exploring another section.
    if (step === 'code' && !locked && document.activeElement === document.body) {
      codeInputRef.current?.focus();
    }
  }, [step, locked]);

  const throttle = (err: unknown): boolean => {
    if (!(err instanceof ApiError) || err.status !== 429) return false;
    startRetryCooldown(Math.max(1, err.retryAfterSeconds ?? 30));
    setError('too_many_requests');
    return true;
  };
  const displayError = error === 'too_many_requests'
    ? retryCooldown > 0 ? `Too many attempts. Try again in ${retryCooldown}s.` : 'You can try again now.'
    : error;

  const sendCode = async () => {
    const resend = step === 'code';
    if (!emailValid || locked || (resend && resendCooldown > 0)) return;
    setPending('sending');
    setError(undefined);
    setInfo(undefined);
    try {
      await onRequestCode(email);
      setCode('');
      setStep('code');
      if (resend) setInfo('A new code was sent.');
      startResendCooldown(RESEND_COOLDOWN_S);
    } catch (err) {
      if (!throttle(err)) setError(loginError(err, resend ? 'Could not resend code' : 'Could not send code'));
    } finally {
      setPending(null);
    }
  };

  const submitCode = async (digits: string) => {
    if (digits.length !== 6 || locked) return;
    setPending('verifying');
    setError(undefined);
    setInfo(undefined);
    try {
      await onVerifyCode(email, digits);
    } catch (err) {
      setCode('');
      if (throttle(err)) return;
      if (err instanceof ApiError && err.message === 'too_many_attempts') {
        setStep('email');
        setError('Too many attempts — request a new code.');
      } else {
        setError(loginError(err, 'Verification failed'));
      }
    } finally {
      setPending(null);
    }
  };

  const useDifferentEmail = () => {
    if (locked) return;
    setStep('email');
    setCode('');
    setError(undefined);
    setInfo(undefined);
    startResendCooldown(0);
  };

  const onCodeInput = (input: HTMLInputElement) => {
    const digits = input.value.replace(/\D/g, '').slice(0, 6);
    // Stripping a letter may leave state unchanged, so update the DOM too.
    if (input.value !== digits) input.value = digits;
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
              disabled={pending !== null}
              value={email}
              onChange={setEmail}
              placeholder="you@example.com"
              className="mono-input"
              onKeyDown={(e) => {
                if (e.key === 'Enter') void sendCode();
              }}
            />
          </div>
          <button
            className={`btn-primary ${styles.submitBtn}`}
            disabled={!emailValid || locked}
            onClick={sendCode}
          >
            {pending === 'sending' ? (
              'Sending...'
            ) : (
              <>
                Send sign-in code
                <ArrowRightIcon size={16} />
              </>
            )}
          </button>
          {displayError ? (
            <p role={retryCooldown > 0 ? undefined : 'alert'} className={`mono tiny ${styles.errorMsg}`}>{displayError}</p>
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
              onInput={(e) => onCodeInput(e.currentTarget)}
              className={`field-input mono-input ${styles.codeInput}`}
              placeholder="••••••"
              aria-label="6-digit sign-in code"
              disabled={locked}
            />
          </div>
          {pending === 'verifying' ? (
            <p className={`mono tiny ${styles.helpMsg}`}>Verifying...</p>
          ) : null}
          {displayError ? (
            <p role={retryCooldown > 0 ? undefined : 'alert'} className={`mono tiny ${styles.errorMsg}`}>{displayError}</p>
          ) : null}
          {info ? (
            <p role="status" className={`mono tiny ${styles.helpMsg}`}>{info}</p>
          ) : null}
          <div className={styles.codeActions}>
            <button
              type="button"
              onClick={sendCode}
              disabled={locked || resendCooldown > 0}
              className={styles.differentEmail}
            >
              {resendWait > 0 ? `Resend in ${resendWait}s` : 'Resend code'}
            </button>
            <button
              type="button"
              onClick={useDifferentEmail}
              className={styles.differentEmail}
              disabled={locked}
            >
              Use a different email
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
