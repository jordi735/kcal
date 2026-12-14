// Thin labelled macro bar — used in the bottom summary.

import { MACRO_META, type MacroKey } from '../macros';
import { cssVars } from '../styles';
import styles from './MacroBar.module.css';

type MacroBarProps = {
  macroKey: MacroKey;
  consumed: number;
  goal: number | null | undefined;
  label?: string;
};

export function MacroBar({ macroKey, consumed, goal, label }: MacroBarProps) {
  const { short, color } = MACRO_META[macroKey];
  const ratio = goal != null && goal > 0 ? consumed / goal : 0;
  const pct = Math.min(100, ratio * 100);
  const over = goal != null && consumed > goal;
  const barColor = over ? 'var(--danger)' : color;

  return (
    <span className={styles.bar}>
      <span className={styles.header}>
        <span className={`mono tiny caps ${styles.label}`}>{label ?? short}</span>
        <span className={styles.valueBox}>
          <span className={`mono ${styles.current}${over ? ` ${styles.currentOver}` : ''}`}>
            {Math.round(consumed)}
          </span>
          {goal != null && (
            <span className={`mono ${styles.goal}`}>
              <span>/</span>
              <span>{Math.round(goal)}</span>
            </span>
          )}
        </span>
      </span>
      {goal != null && <span className={styles.track}>
        <span
          className={styles.fill}
          style={cssVars({ '--fill-pct': `${pct}%`, '--bar-color': barColor })}
        />
      </span>}
    </span>
  );
}
