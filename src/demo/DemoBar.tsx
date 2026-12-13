import { useId, useLayoutEffect, useRef } from 'preact/hooks';
import { ArrowRightIcon } from '../components/Icon';
import styles from './DemoBar.module.css';

export type DemoActions = { onExit: () => void; onStart: () => void };

export function DemoBar({ onExit, onStart }: DemoActions) {
  const title = useRef<HTMLHeadingElement>(null);
  const resetNotice = useId();
  useLayoutEffect(() => { title.current?.focus({ preventScroll: true }); }, []);

  return (
    <header className={styles.bar}>
      <div>
        <h1 ref={title} tabIndex={-1} aria-describedby={resetNotice} className="mono tiny caps">KCAL demo</h1>
        <p id={resetNotice}>Changes reset on exit.</p>
      </div>
      <button className={styles.exit} onClick={onExit} aria-label="Exit demo">Exit</button>
      <button className={styles.start} onClick={onStart}>Create account <ArrowRightIcon /></button>
    </header>
  );
}
