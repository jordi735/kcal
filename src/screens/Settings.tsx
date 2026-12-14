import { useEffect, useRef, useState } from 'preact/hooks';
import { isGoalAmount, MAX_GOAL_KCAL, MAX_GOAL_MACRO_GRAMS } from '../../shared/constraints';
import type { Goals, GoalHistoryItem } from '../types';
import type { GoalSettings } from '../goals';
import { caloriesFromMacros, MACRO_KEYS, MACRO_META, type MacroKey } from '../macros';
import { cssVars } from '../styles';
import { Sheet, useSheetClose } from '../components/Sheet';
import { AccountCard } from '../components/AccountCard';
import { ConnectionCard, ConnectionGuide } from '../components/ConnectionGuide';
import { MacroBreakdown } from '../components/MacroBreakdown';
import { useSheetSubview } from '../hooks/useSheetSubview';
import { useTrackerServices } from '../trackerServices';
import { useTheme } from '../hooks/useTheme';
import { THEMES } from '../themes';
import { CheckCircleIcon, CircleIcon, MinusIcon, PlusIcon } from '../components/Icon';
import { useFocusClearableNumber } from '../hooks/useFocusClearableNumber';
import styles from './Settings.module.css';

type SettingsProps = GoalSettings & {
  initialGuide: boolean;
  onClose: () => void;
};

export function Settings(props: SettingsProps) {
  const guide = useSheetSubview(props.initialGuide);
  const history = useSheetSubview();
  const themes = useSheetSubview();
  const active = !guide.isOpen && !history.isOpen && !themes.isOpen;
  return (
    <Sheet label="Settings" onClose={props.onClose} style={cssVars({ '--sheet-height': '92%' })}>
      <div className={styles.pane} hidden={!active}>
        <SettingsInner {...props} active={active} onOpenGuide={guide.open} onOpenHistory={history.open} onOpenThemes={themes.open} />
      </div>
      {guide.isOpen && <ConnectionGuide onBack={guide.close} />}
      {history.isOpen && <GoalHistory history={props.goalHistory} onRetry={props.onRetry} onBack={history.close} />}
      {themes.isOpen && <ThemePicker onBack={themes.close} />}
    </Sheet>
  );
}

type InnerProps = GoalSettings & {
  active: boolean;
  onOpenGuide: (button: HTMLButtonElement) => void;
  onOpenHistory: (button: HTMLButtonElement) => void;
  onOpenThemes: (button: HTMLButtonElement) => void;
};

type GoalFieldProps = {
  label: string;
  value: number;
  onChange: (n: number) => void;
  macroKey?: MacroKey;
  suffix?: string;
  step?: number;
  isLast?: boolean;
  disabled: boolean;
  max?: number;
};

function GoalField({ label, value, onChange, macroKey, suffix = 'g', step = 5, isLast = false,
  disabled, max = MAX_GOAL_MACRO_GRAMS }: GoalFieldProps) {
  const { text, setText, onFocus, onBlur } = useFocusClearableNumber(value);
  const color = macroKey !== undefined ? MACRO_META[macroKey].color : undefined;

  // iOS Safari keeps focus on the input when a sibling button is tapped, so
  // the hook's useEffect won't fire. Force-sync text alongside onChange.
  const bump = (next: number) => {
    if (disabled) return;
    const bounded = Math.max(0, Math.min(max, next));
    onChange(bounded);
    setText(String(bounded));
  };

  return (
    <div
      className={`${styles.field}${isLast ? ` ${styles.fieldLast}` : ''}`}
      style={color ? cssVars({ '--field-color': color }) : undefined}
    >
      <div className={styles.fieldInfo}>
        <span className={styles.fieldLabel}>{label}</span>
        <span className={`mono tiny caps ${styles.fieldSub}`}>per day</span>
        {!isGoalAmount(value, max) && <span className={`mono tiny ${styles.errorText}`}>
          Use a whole number from 0 to {max}.
        </span>}
      </div>
      <div className={styles.fieldRight}>
        <button
          aria-label={`Decrease ${label} by ${step}`}
          onClick={() => bump(value - step)}
          disabled={disabled}
          className={styles.bumpBtn}
        >
          <MinusIcon size={14} />
        </button>
        <div className={styles.valueBox}>
          <input
            type="number"
            inputMode="numeric"
            aria-label={label}
            min={0}
            max={max}
            step={1}
            disabled={disabled}
            value={text}
            onFocus={onFocus}
            onBlur={onBlur}
            onInput={(e) => {
              const raw = e.currentTarget.value;
              setText(raw);
              onChange(Number(raw));
            }}
            className={`mono ${styles.valueInput}`}
            style={cssVars({ '--ch': text.length })}
          />
          {suffix ? (
            <span className={`mono tiny ${styles.valueSuffix}`}>{suffix}</span>
          ) : null}
        </div>
        <button
          aria-label={`Increase ${label} by ${step}`}
          onClick={() => bump(value + step)}
          disabled={disabled}
          className={styles.bumpBtn}
        >
          <PlusIcon size={14} />
        </button>
      </div>
    </div>
  );
}

type LegendDotProps = { macroKey: MacroKey; label: string };

function LegendDot({ macroKey, label }: LegendDotProps) {
  return (
    <div className={styles.legendItem}>
      <div className={styles.legendDot} style={cssVars({ '--dot-color': MACRO_META[macroKey].color })} />
      <span className={`mono tiny caps ${styles.legendLabel}`}>{label}</span>
    </div>
  );
}

function SettingsInner({ goals, goalHistory, onRetry, onSave, active, onOpenGuide, onOpenHistory, onOpenThemes }: InnerProps) {
  const { account } = useTrackerServices();
  const ready = goalHistory !== undefined;
  const close = useSheetClose();
  const [draft, setDraft] = useState<Goals | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Follow refreshed goals until the first edit. From then on the complete
  // vector belongs to the form, including fields the user hasn't touched yet.
  const values = draft ?? goals;
  const { kcal, protein, carbs, fat } = values;
  function edit(key: keyof Goals, value: number) {
    setDraft(current => ({ ...(current ?? { kcal, protein, carbs, fat }), [key]: value }));
  }
  const macrosValid = MACRO_KEYS.every(key => isGoalAmount(values[key], MAX_GOAL_MACRO_GRAMS));
  const valid = macrosValid && isGoalAmount(kcal, MAX_GOAL_KCAL);

  const derivedKcal = macrosValid ? caloriesFromMacros(values) : 0;
  const mismatch = valid && Math.abs(derivedKcal - kcal) > 50;
  // When two shares end in .5, rounding both up can leave a negative
  // remainder for fat. Give carbs at most the space left after protein.
  const proteinPct = derivedKcal ? Math.round((protein * 4 / derivedKcal) * 100) : 0;
  const carbsPct = derivedKcal
    ? Math.min(100 - proteinPct, Math.round((carbs * 4 / derivedKcal) * 100))
    : 0;
  const pctByKey: Record<MacroKey, number> = {
    protein: proteinPct,
    carbs: carbsPct,
    fat: derivedKcal ? 100 - proteinPct - carbsPct : 0,
  };

  const save = async () => {
    if (!ready || !valid || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSave({ kcal, protein, carbs, fat });
      close();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Save failed';
      setError(message === 'goal_date_before_latest'
        ? 'Your local date is earlier than your latest saved goal. Try again when your local date has caught up.'
        : message === 'app_refresh_required' ? 'Refresh KCAL before saving your goals.' : message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className={styles.header}>
        <button onClick={close} className={`mono tiny caps ${styles.closeBtn}`}>
          Cancel
        </button>
        <button
          onClick={save}
          disabled={!ready || !valid || saving}
          className={`mono tiny caps ${styles.saveBtn}${saving ? ` ${styles.saveBtnSaving}` : ''}`}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>

      <div data-sheet-scroll={active ? '' : undefined} className={`no-scroll ${styles.content}`}>
        <div className={styles.section}>
          <div className={`mono tiny caps ${styles.sectionLabel}`}>Daily goals</div>
          <p className="mono tiny">Changes apply from today. Earlier days keep their recorded goals.</p>
          {!ready && <GoalLoadStatus onRetry={onRetry} />}
          {MACRO_KEYS.map((k) => (
            <GoalField
              key={k}
              label={MACRO_META[k].label}
              value={values[k]}
              onChange={value => edit(k, value)}
              macroKey={k}
              disabled={!ready || saving}
            />
          ))}
          <GoalField label="Kcal" value={kcal} onChange={value => edit('kcal', value)} suffix="" step={50}
            max={MAX_GOAL_KCAL} disabled={!ready || saving} isLast />

          <div className={styles.macroCard}>
            <div className={styles.macroHeader}>
              <span className={`mono tiny caps ${styles.macroHeaderTitle}`}>Macro split</span>
              <span className={`mono tiny ${styles.macroHeaderValue}${mismatch ? ` ${styles.macroHeaderValueMismatch}` : ''}`}>
                {derivedKcal} kcal from macros
              </span>
            </div>
            <div className={styles.macroBar}>
              {MACRO_KEYS.map((k) => (
                <div
                  key={k}
                  className={styles.macroSlice}
                  style={cssVars({
                    '--w': `${pctByKey[k]}%`,
                    '--slice-color': MACRO_META[k].color,
                  })}
                />
              ))}
            </div>
            <div className={styles.legend}>
              {MACRO_KEYS.map((k) => (
                <LegendDot
                  key={k}
                  macroKey={k}
                  label={`${MACRO_META[k].short} ${pctByKey[k]}%`}
                />
              ))}
            </div>
            {mismatch ? (
              <div className={styles.mismatchWarn}>
                Heads up — your macros add up to {derivedKcal} kcal, not {kcal}.
              </div>
            ) : null}
          </div>

          {error !== null && (
            <div className={`mono tiny ${styles.errorText}`}>{error}</div>
          )}
        </div>

        <div className={`${styles.section} ${styles.navigation}`}>
          <button
            type="button"
            className={`btn-ghost ${styles.navigationBtn}`}
            onClick={(event) => onOpenHistory(event.currentTarget)}
          >
            Goal history
          </button>
          <button
            type="button"
            className={`btn-ghost ${styles.navigationBtn}`}
            onClick={(event) => onOpenThemes(event.currentTarget)}
          >
            Themes
          </button>
        </div>

        <div className={styles.connectionSection}>
          <ConnectionCard onOpen={onOpenGuide} />
        </div>

        {account && <div className={styles.accountSection}>
          <div className={`mono tiny caps ${styles.sectionLabel}`}>Account</div>
          <AccountCard email={account.email} />
          <button onClick={account.onLogout} className={`btn-ghost ${styles.logoutBtn}`}>
            Sign out
          </button>
        </div>}

        <div className={styles.footer}>kcal. v1</div>
      </div>
    </>
  );
}

function GoalLoadStatus({ onRetry }: { onRetry: (() => void) | undefined }) {
  if (!onRetry) return <p className="mono tiny">Loading goals…</p>;
  return <div className="mono tiny">
    <p>Couldn’t load goals. Try again.</p>
    <button type="button" onClick={onRetry}>Retry</button>
  </div>;
}

function GoalHistory({ history, onRetry, onBack }: {
  history: GoalHistoryItem[] | undefined;
  onRetry: (() => void) | undefined;
  onBack: () => void;
}) {
  const heading = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return <>
    <div className={`${styles.header} ${styles.subviewHeader}`}>
      <h2 ref={heading} tabIndex={-1} className={`mono caps ${styles.subviewTitle}`}>Goal history</h2>
      <button type="button" onClick={onBack} className={`mono tiny caps ${styles.closeBtn} ${styles.subviewBack}`}>Back</button>
    </div>
    <div data-sheet-scroll className={`no-scroll ${styles.subviewContent}`}>
      <p className={styles.subviewDescription}>Goals carry forward until the next change. Dates before the first record have no recorded goal.</p>
      {history === undefined ? (
        <div className={styles.historyStatus}><GoalLoadStatus onRetry={onRetry} /></div>
      ) : [...history].reverse().map((item) => (
        <div key={item.effective_date} className={styles.historyRow}>
          <div className={styles.historyRowTop}>
            <span className={`mono ${styles.historyKcal}`}>{item.goals.kcal} kcal</span>
            <time className={`mono tiny caps ${styles.historyDate}`} dateTime={item.effective_date}>{item.effective_date}</time>
          </div>
          <MacroBreakdown macros={item.goals} />
        </div>
      ))}
    </div>
  </>;
}

function ThemePicker({ onBack }: { onBack: () => void }) {
  const { theme, selectTheme } = useTheme();
  const heading = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return <>
    <div className={`${styles.header} ${styles.subviewHeader}`}>
      <h2 ref={heading} tabIndex={-1} className={`mono caps ${styles.subviewTitle}`}>Themes</h2>
      <button type="button" onClick={onBack} className={`mono tiny caps ${styles.closeBtn} ${styles.subviewBack}`}>Back</button>
    </div>
    <div data-sheet-scroll className={`no-scroll ${styles.subviewContent}`}>
      <p className={styles.subviewDescription}>Changes apply immediately on this device.</p>
      <fieldset className={styles.themeOptions}>
        <legend className="visually-hidden">Themes</legend>
        {THEMES.map((option) => (
          <label key={option.id} className={styles.themeOption} data-selected={theme === option.id}>
            <input
              type="radio"
              name="theme"
              value={option.id}
              checked={theme === option.id}
              onChange={() => selectTheme(option.id)}
              className={`visually-hidden ${styles.themeRadio}`}
            />
            <span className={styles.themeIndicator} aria-hidden="true">
              {theme === option.id ? <CheckCircleIcon size={20} /> : <CircleIcon size={20} />}
            </span>
            <span className={styles.themeName}>{option.name}</span>
            <span data-theme={option.id} className={styles.themePreview} aria-hidden="true">
              <span className={styles.themePreviewAccent} />
              {MACRO_KEYS.map((key) => (
                <span key={key} style={cssVars({ '--preview-color': MACRO_META[key].color })} />
              ))}
            </span>
          </label>
        ))}
      </fieldset>
    </div>
  </>;
}
