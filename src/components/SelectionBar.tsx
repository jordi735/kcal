import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { EntryWithMacros } from '../types';
import { sumEntryMacros } from '../macros';
import { FADE_EXIT_MS } from '../hooks/useFadeClose';
import { MacroBreakdown } from './MacroBreakdown';
import { CheckCircleIcon, GroupIcon, TrashIcon, XMarkIcon } from './Icon';
import styles from './SelectionBar.module.css';

type SelectionBarProps = {
  visible: boolean;
  selected: EntryWithMacros[];
  onClear: () => void;
  onDelete: () => void;
  onToggleTagged: (tagged: boolean) => void;
  canGroup: boolean;
  onGroup: () => void;
};

export function SelectionBar({
  visible,
  selected,
  onClear,
  onDelete,
  onToggleTagged,
  canGroup,
  onGroup,
}: SelectionBarProps) {
  // Keep the last selection visible during the exit transition, but make
  // its buttons inert as soon as the real selection goes away.
  const [mounted, setMounted] = useState(visible);
  const last = useRef({ selected, canGroup });
  if (visible) last.current = { selected, canGroup };
  useEffect(() => {
    if (visible) {
      setMounted(true);
      return;
    }
    if (!mounted) return;
    const t = window.setTimeout(() => setMounted(false), FADE_EXIT_MS);
    return () => window.clearTimeout(t);
  }, [visible, mounted]);

  const { selected: shown, canGroup: shownCanGroup } = last.current;
  const totals = useMemo(() => sumEntryMacros(shown), [shown]);

  if (!visible && !mounted) return null;

  const n = shown.length;
  const allTagged = n > 0 && shown.every((e) => e.tagged);

  return (
    <div
      role="group"
      aria-label="Selected entries"
      inert={!visible}
      className={`${styles.bar}${visible ? '' : ` ${styles.exiting}`}`}
    >
      <div className={styles.count}>
        <span className={`mono tiny caps ${styles.countLabel}`}>{n} selected</span>
        <div className={styles.totals}>
          <span className={`mono ${styles.kcal}`}>{Math.round(totals.kcal)}</span>
          <span className={`mono ${styles.kcalUnit}`}>kcal</span>
          <MacroBreakdown macros={totals} className={styles.macros} />
        </div>
      </div>
      <div className={styles.actions}>
        {shownCanGroup && (
          <button
            onClick={onGroup}
            className={styles.groupBtn}
            aria-label={`Group ${n} selected`}
          >
            <GroupIcon size={14} />
          </button>
        )}
        <button
          onClick={onDelete}
          className={styles.deleteBtn}
          aria-label={`Delete ${n} selected`}
        >
          <TrashIcon size={14} />
        </button>
        <button
          onClick={() => onToggleTagged(!allTagged)}
          className={styles.tagBtn}
          aria-label={allTagged ? `Untag ${n} selected` : `Tag ${n} selected`}
        >
          <CheckCircleIcon size={14} />
        </button>
        <button
          onClick={onClear}
          className={styles.clearBtn}
          aria-label="Clear selection"
        >
          <XMarkIcon size={14} />
        </button>
      </div>
    </div>
  );
}
