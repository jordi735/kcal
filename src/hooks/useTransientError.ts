import { useCallback, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { FADE_EXIT_MS } from './useFadeClose';

const DISPLAY_MS = 3750;

export function useTransientError() {
  const [transientError, setTransientError] = useState<string | null>(null);
  const [errorExiting, setErrorExiting] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  // Only one phase is active at a time. Replacing the message cancels either
  // its display timer or its fade so the new message gets the full duration.
  const reportError = useCallback((message: string) => {
    window.clearTimeout(timer.current);
    setTransientError(message);
    setErrorExiting(false);
    timer.current = window.setTimeout(() => {
      setErrorExiting(true);
      timer.current = window.setTimeout(() => {
        setTransientError(null);
        setErrorExiting(false);
      }, FADE_EXIT_MS);
    }, DISPLAY_MS);
  }, []);

  useLayoutEffect(() => () => window.clearTimeout(timer.current), []);
  return { transientError, errorExiting, reportError };
}
