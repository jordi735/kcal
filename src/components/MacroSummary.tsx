// Bottom macros summary — kcal headline, big kcal bar, 3 macro bars, action row

import { useEffect, useId, useMemo, useState } from 'preact/hooks';
import type { EntryWithMacros } from '../types';
import type { DayGoals } from '../goals';
import { highQualityProtein, MACRO_KEYS, MACRO_META, sumEntryMacros } from '../macros';
import { useTrackerServices } from '../trackerServices';
import { cssVars } from '../styles';
import { MacroBar } from './MacroBar';
import { CogIcon, PlusIcon, WeightIcon } from './Icon';
import styles from './MacroSummary.module.css';

const PROTEIN_DISPLAY_STORAGE_KEY = 'kcal_protein_display';
type ProteinDisplay = 'total' | 'high_quality';

function readProteinDisplay(): ProteinDisplay {
  return localStorage.getItem(PROTEIN_DISPLAY_STORAGE_KEY) === 'high_quality' ? 'high_quality' : 'total';
}

type MacroSummaryProps = {
  entries: EntryWithMacros[] | null;
  dayGoals: DayGoals;
  onSettings: () => void;
  onWeights: () => void;
  onAdd: () => void;
};

export function MacroSummary({ entries, dayGoals, onSettings, onWeights, onAdd }: MacroSummaryProps) {
  return (
    <div className={styles.dock}>
      <DailyTotals entries={entries} dayGoals={dayGoals} />
      <div className={styles.actions}>
        <button
          onClick={onSettings}
          className={styles.settingsBtn}
          aria-label="Settings"
        >
          <CogIcon size={18} />
        </button>
        <button
          onClick={onWeights}
          className={styles.settingsBtn}
          aria-label="Weights"
        >
          <WeightIcon size={19} />
        </button>
        <button onClick={onAdd} className={`btn-primary ${styles.addBtn}`}>
          <PlusIcon size={16} />
          ADD FOOD
        </button>
      </div>
    </div>
  );
}

function DailyTotals({ entries, dayGoals }: Pick<MacroSummaryProps, 'entries' | 'dayGoals'>) {
  const { values: goals, notice } = dayGoals;
  const demo = useTrackerServices().account === null;
  const totals = useMemo(() => entries && sumEntryMacros(entries), [entries]);
  const [proteinDisplay, setProteinDisplay] = useState<ProteinDisplay>(() => {
    if (demo) return 'total';
    try { return readProteinDisplay(); }
    catch { return 'total'; }
  });
  const proteinDescriptionId = useId();
  const showHighQuality = proteinDisplay === 'high_quality';
  const qualityProtein = useMemo(() => showHighQuality && entries ? highQualityProtein(entries) : null,
    [entries, showHighQuality]);
  const proteinGoal = goals?.protein;

  useEffect(() => {
    if (demo) return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== PROTEIN_DISPLAY_STORAGE_KEY && event.key !== null) return;
      try {
        if (event.storageArea === window.localStorage) setProteinDisplay(readProteinDisplay());
      } catch { /* Keep the current mode when storage access is unavailable. */ }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [demo]);

  const toggleProtein = () => {
    const next = showHighQuality ? 'total' : 'high_quality';
    setProteinDisplay(next);
    if (demo) return;
    try { localStorage.setItem(PROTEIN_DISPLAY_STORAGE_KEY, next); }
    catch { /* The toggle still works for the mounted page. */ }
  };

  // The list may already contain a committed row while the first read is pending.
  if (totals === null) return null;
  const protein = qualityProtein ?? totals.protein;
  const kcalLeft = goals == null ? 0 : Math.max(0, goals.kcal - totals.kcal);
  const kcalOver = goals != null && totals.kcal > goals.kcal;
  const kcalPct = goals != null && goals.kcal > 0 ? Math.min(100, (totals.kcal / goals.kcal) * 100) : 0;

  return (
    <>
      <div className={styles.headline}>
        <div className={styles.kcalCol}>
          <span className={`mono tiny caps ${styles.kcalLabel}`}>
            {notice ?? (goals === null ? 'No goal recorded' : kcalOver ? 'Over budget' : 'Kcal remaining')}
          </span>
          <div className={styles.kcalRow}>
            <span className={`mono ${styles.kcalNum}${kcalOver ? ` ${styles.kcalNumOver}` : ''}`}>
              {goals == null ? '—' : <>{kcalOver ? '+' : ''}{Math.round(kcalOver ? totals.kcal - goals.kcal : kcalLeft)}</>}
            </span>
            {goals != null && <span className={`mono ${styles.kcalGoal}`}>/ {goals.kcal}</span>}
          </div>
        </div>
        <div className={styles.consumedCol}>
          <span className={`mono tiny caps ${styles.consumedLabel}`}>Consumed</span>
          <span className={`mono ${styles.consumedValue}`}>
            {Math.round(totals.kcal)} <span className={styles.consumedUnit}>kcal</span>
          </span>
        </div>
      </div>

      {goals != null && <div className={styles.kcalBar}>
        <div
          className={`${styles.kcalBarFill}${kcalOver ? ` ${styles.kcalBarFillOver}` : ''}`}
          style={cssVars({ '--kcal-pct': `${kcalPct}%` })}
        />
      </div>}

      <div className={styles.macroGrid}>
        {MACRO_KEYS.map((k) => k === 'protein' ? (
          <button
            key={k}
            type="button"
            className={styles.proteinToggle}
            onClick={toggleProtein}
            aria-label="High-quality protein"
            aria-pressed={showHighQuality}
            aria-describedby={proteinDescriptionId}
          >
            <MacroBar macroKey={k} consumed={protein} goal={proteinGoal} label={showHighQuality ? 'HQ P' : MACRO_META[k].short} />
            <span className="visually-hidden" id={proteinDescriptionId}>
              {showHighQuality ? 'High-quality protein' : 'Total protein'}, {Math.round(protein)} grams.
              {proteinGoal != null && <> Daily goal {Math.round(proteinGoal)} grams.</>}
            </span>
          </button>
        ) : <MacroBar key={k} macroKey={k} consumed={totals[k]} goal={goals?.[k]} />)}
      </div>
    </>
  );
}
