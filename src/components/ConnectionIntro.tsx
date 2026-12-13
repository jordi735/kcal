import type { ComponentChildren } from 'preact';
import { SparklesIcon } from './Icon';
import styles from './ConnectionIntro.module.css';

export function ConnectionIntro({ children }: { children: ComponentChildren }) {
  return (
    <header className={styles.intro}>
      <div className={styles.icon}><SparklesIcon size={26} /></div>
      {children}
    </header>
  );
}
