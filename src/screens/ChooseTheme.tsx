import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ArrowRightIcon } from '../components/Icon';
import { ThemeOptions } from '../components/ThemeOptions';
import { selectTheme } from '../theme';
import type { ThemeId } from '../themes';
import styles from './ChooseTheme.module.css';

export function ChooseTheme({ onExitDemo }: { onExitDemo?: () => void }) {
  const [preview, setPreview] = useState<ThemeId | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const hint = useId();
  useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);

  return (
    <main className={styles.screen} data-theme={preview ?? undefined}>
      <div className={styles.content}>
        <div className={styles.scroll}>
          <header className={styles.header}>
            <h1 ref={heading} tabIndex={-1} aria-describedby={hint}>Choose your theme</h1>
            <p id={hint}>You can change this anytime in <strong>Settings → Themes</strong>.</p>
          </header>
          <ThemeOptions theme={preview} onSelect={setPreview} grid />
        </div>
        <div className={styles.actions}>
          <button type="button" className="btn-primary" disabled={preview === null}
            onClick={() => { if (preview !== null) selectTheme(preview); }}>
            Continue <ArrowRightIcon />
          </button>
          {onExitDemo && (
            <button type="button" className={styles.exit} onClick={onExitDemo}>Exit demo</button>
          )}
        </div>
      </div>
    </main>
  );
}
