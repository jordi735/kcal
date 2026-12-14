// AmountPicker — pick g/ml, or correct a logged food and its clock time.

import { useEffect, useRef, useState } from 'preact/hooks';
import type { EntryWithMacros, Macros, Product } from '../types';
import type { DayGoals } from '../goals';
import { computeMacros, MACRO_KEYS, MACRO_META } from '../macros';
import { sumMacros } from '../../shared/macros';
import { cssVars } from '../styles';
import { useTrackerServices } from '../trackerServices';
import { Sheet } from '../components/Sheet';
import { useSheetSubview } from '../hooks/useSheetSubview';
import { isEntryAmount, isLocalTime, MAX_ENTRY_AMOUNT, MIN_ENTRY_AMOUNT } from '../../shared/constraints';
import { AddPickerContent } from './AddPicker';
import { ArrowRightIcon, MinusIcon, PencilIcon, PlusIcon, TrashIcon } from '../components/Icon';
import styles from './AmountPicker.module.css';

export type EntryEditorDraft = {
  amountText: string;
  amountChanged: boolean;
  localTime: string;
  timeChanged: boolean;
};
export type AmountSelection = { product_id: number; unit: Product['unit']; amount: number; local_time?: string };

type AmountPickerProps = {
  product: Product;
  entry: EntryWithMacros | undefined;
  initialDraft: EntryEditorDraft | undefined;
  dayGoals: DayGoals;
  otherMacros: readonly Macros[] | null;
  onConfirm: (selection: AmountSelection) => void;
  onClose: () => void;
  onDelete: (entry: EntryWithMacros) => void;
  onEditProduct: (product: Product, draft: EntryEditorDraft) => void;
  refreshVersion: number;
  onRefreshError: () => void;
};

const DEFAULT_QUICK_VALUES = [50, 100, 150, 200, 250];

const fmtInt = (n: number): string => String(Math.round(n));
const fmtOneDecimal = (n: number): string => (Math.round(n * 10) / 10).toFixed(1);

export function AmountPicker(props: AmountPickerProps) {
  return (
    <Sheet label={props.entry ? 'Edit entry' : 'Add portion'} onClose={props.onClose}>
      <AmountPickerInner {...props} />
    </Sheet>
  );
}

type GoalRowProps = {
  label: string;
  total: number;
  entry: number;
  goal: number | null | undefined;
  unit: string;
  fmt: (n: number) => string;
  color: string;
  colorDim: string;
};

function GoalRow({ label, total, entry, goal, unit, fmt, color, colorDim }: GoalRowProps) {
  const over = goal != null && total > goal;

  const toTrackPct = (val: number): number =>
    goal != null && goal > 0 ? Math.min((val / goal) * 100, 100) : 0;

  const existingWidth = toTrackPct(Math.max(0, total - entry));
  const totalWidth = toTrackPct(total);
  const entryWidth = Math.max(0, totalWidth - existingWidth);

  return (
    <div className={styles.row}>
      <span
        className={`mono tiny caps ${styles.rowLabel}`}
        style={{ color }}
      >
        {label}
      </span>
      {goal != null ? <div className={styles.track}>
        <div
          className={styles.fillExisting}
          style={{
            width: `${existingWidth}%`,
            background: over ? 'var(--danger)' : colorDim,
          }}
        />
        <div
          className={styles.fillEntry}
          style={{
            left: `${existingWidth}%`,
            width: `${entryWidth}%`,
            background: over ? 'var(--danger)' : color,
          }}
        />
      </div> : <div />}
      <span className={`mono ${styles.numbers}`}>
        <span className={`${styles.current}${over ? ` ${styles.currentOver}` : ''}`}>
          {fmt(total)}
        </span>
        {goal != null && <span className={styles.goal}>
          / {fmtInt(goal)}{unit}
        </span>}
      </span>
    </div>
  );
}

function AmountPickerInner({
  product: originalProduct,
  entry,
  initialDraft,
  dayGoals,
  otherMacros,
  onConfirm,
  onDelete,
  onEditProduct,
  refreshVersion,
  onRefreshError,
}: Omit<AmountPickerProps, 'onClose'>) {
  const { values: goals, notice } = dayGoals;
  const { recentAmounts } = useTrackerServices();
  const initialAmount = entry?.amount ?? 100;
  const foodPicker = useSheetSubview();
  const [replacement, setReplacement] = useState<Product | null>(null);
  const product = replacement ?? originalProduct;
  const [history, setHistory] = useState<number[] | null>(null);
  const [draftAmount, setDraftAmount] = useState<number | null>(() => initialDraft !== undefined
    ? initialDraft.amountText.trim() === '' ? null : Number(initialDraft.amountText)
    : initialAmount);
  const [userChangedAmount, setUserChangedAmount] = useState(initialDraft?.amountChanged ?? false);
  const [text, setText] = useState(initialDraft?.amountText ?? String(initialAmount));
  const focused = useRef(false);
  const [localTime, setLocalTime] = useState(initialDraft?.localTime ?? entry?.local_time ?? '');
  const [userChangedTime, setUserChangedTime] = useState(initialDraft?.timeChanged ?? false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const timeRef = useRef<HTMLInputElement | null>(null);
  const unit = product.unit;

  // Derive the prefill instead of writing to the draft after paint. Input
  // in the frame that history arrives must also win for previews and steps.
  const prefillFromHistory = entry === undefined && !userChangedAmount && initialDraft === undefined;
  const amount = prefillFromHistory ? history?.[0] ?? 100 : draftAmount;

  useEffect(() => {
    if (!focused.current) setText(amount === null ? '' : String(amount));
  }, [amount]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const amounts = await recentAmounts(product.id);
        if (!cancelled) setHistory(amounts);
      } catch {
        if (!cancelled) setHistory([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [product.id, recentAmounts]);

  const quickValues = history?.length ? history : DEFAULT_QUICK_VALUES;

  // Button-triggered amount change (bump +/- and quick-value row). Syncs
  // `text` alongside `amount` because iOS Safari keeps focus on the input
  // when a sibling button is tapped — unfocused synchronization won't run.
  // Only bump buttons clamp to the limits. Typed values stay editable.
  const selectAmount = (next: number) => {
    setUserChangedAmount(true);
    setDraftAmount(next);
    setText(String(next));
  };

  const bump = (delta: number) => {
    // A whole-unit step keeps the portion's decimal precision. Otherwise
    // 133.45 minus 10 can leave 123.44999999999999 in the input and log.
    const current = amount ?? 0;
    const decimals = String(current).split('.')[1]?.length ?? 0;
    const next = Number((current + delta).toFixed(decimals));
    selectAmount(Math.min(MAX_ENTRY_AMOUNT, Math.max(MIN_ENTRY_AMOUNT, next)));
  };
  // Unchanged legacy fields remain usable for partial corrections. Their old
  // values are omitted from the update. New input follows current validation.
  const preserveAmount = entry !== undefined && !userChangedAmount && amount === initialAmount
    && (product.id === entry.product.id || unit === entry.product.unit);
  const amountError = !preserveAmount && !isEntryAmount(amount);
  const timeError = entry !== undefined && userChangedTime && !isLocalTime(localTime);
  // Keep the draft visible without subtracting food or projecting an
  // unloggable portion. Untouched legacy amounts still count as recorded.
  const previewAmount = amountError || amount === null ? 0 : amount;
  const macros = computeMacros(product, previewAmount);
  // Sum the individual portions together so preview and saved totals agree.
  const totals = otherMacros === null ? null : sumMacros([...otherMacros, macros]);

  const editorDraft = (): EntryEditorDraft => {
    const raw = inputRef.current?.value ?? text;
    return {
      amountText: raw.trim() === '' && !userChangedAmount && amount !== null ? String(amount) : raw,
      amountChanged: userChangedAmount,
      localTime: userChangedTime ? timeRef.current?.value ?? localTime : localTime,
      timeChanged: userChangedTime,
    };
  };

  const pickReplacement = (next: Product) => {
    if (next.unit !== product.unit) {
      setUserChangedAmount(true);
      setDraftAmount(null);
      setText('');
    }
    setReplacement(next);
    if (next.id !== product.id) setHistory(null);
    foodPicker.close();
  };

  // Read from the input at the submit boundary. A blur/click can arrive before
  // Preact has rendered the latest onInput state, while the DOM already holds
  // the user's value (notably on touch devices and Playwright's fill + tap).
  const confirmCurrentValue = (raw = inputRef.current?.value ?? text) => {
    if (raw.trim() === '') return;
    const amount = Number(raw);
    const unchangedAmount = preserveAmount && amount === initialAmount;
    if (!unchangedAmount && !isEntryAmount(amount)) {
      setDraftAmount(amount);
      setText(raw);
      return;
    }
    const time = timeRef.current?.value ?? localTime;
    if (entry !== undefined && userChangedTime && !isLocalTime(time)) {
      setLocalTime(time);
      return;
    }
    // Keep invalid input focused so typing and Escape still reach the editor.
    inputRef.current?.blur();
    onConfirm({ product_id: product.id, unit, amount,
      ...(entry !== undefined && userChangedTime ? { local_time: time } : {}),
    });
  };

  const title = entry ? 'Edit entry' : 'How much?';
  const confirmLabel = entry ? 'Save' : 'Add to day';

  return (
    <>
      <div className={styles.pane} hidden={foodPicker.isOpen}>
        <div className={styles.header}>
          <span className={`mono caps ${styles.title}`}>{title}</span>
          <button
            onClick={() => onEditProduct(product, editorDraft())}
            className={styles.editBtn}
            aria-label="Edit product"
          >
            <PencilIcon size={16} />
          </button>
        </div>

        <div {...(!foodPicker.isOpen ? { 'data-sheet-scroll': true } : {})} className={`no-scroll ${styles.scroll}`}>
          <div className={styles.productRow}>
            <div className={styles.productInfo}>
              <div className={styles.productName}>{product.name}</div>
              {product.brand && (
                <div className={`mono tiny caps ${styles.productBrand}`}>{product.brand}</div>
              )}
            </div>
          </div>

          {entry !== undefined && <div className={styles.entryControls}>
            <input ref={timeRef} type="time" aria-label="Entry time" value={localTime}
              aria-invalid={timeError} onInput={(event) => {
                setUserChangedTime(true);
                setLocalTime(event.currentTarget.value);
              }} />
            <button
              className={`mono tiny caps ${styles.changeFood}`}
              onClick={(event) => foodPicker.open(event.currentTarget)}
            >Change food</button>
            {timeError && <span role="alert" className={styles.amountError}>Enter a time in HH:MM format.</span>}
          </div>}

          {totals === null ? (
            <p className={`mono tiny ${styles.macros}`}>Daily totals unavailable</p>
          ) : (
            <div className={styles.macros} role="group" aria-label="Daily totals">
              {goals == null && <p className="mono tiny">{notice ?? 'No goal recorded for this day'}</p>}
              <GoalRow
                label="Kcal"
                total={totals.kcal}
                entry={macros.kcal}
                goal={goals?.kcal}
                unit=""
                fmt={fmtInt}
                color="var(--kcal)"
                colorDim="var(--kcal-dim)"
              />
              {MACRO_KEYS.map((k) => (
                <GoalRow
                  key={k}
                  label={MACRO_META[k].label}
                  color={MACRO_META[k].color}
                  colorDim={MACRO_META[k].colorDim}
                  total={totals[k]}
                  entry={macros[k]}
                  goal={goals?.[k]}
                  unit="g"
                  fmt={fmtOneDecimal}
                />
              ))}
            </div>
          )}

          <div className={styles.amountBox}>
            <div className={styles.amountControls}>
              <button aria-label={`Decrease amount by 10 ${unit}`} onClick={() => bump(-10)} className={styles.bumpBtn}>
                <MinusIcon size={18} />
              </button>
              <div className={styles.amountRow}>
                <input
                  ref={inputRef}
                  type="number"
                  inputMode="decimal"
                  min={MIN_ENTRY_AMOUNT}
                  max={MAX_ENTRY_AMOUNT}
                  step="any"
                  aria-label="Amount"
                  aria-invalid={amountError}
                  aria-describedby={amountError ? 'amount-error' : undefined}
                  value={text}
                  onFocus={() => { focused.current = true; setText(''); }}
                  onBlur={() => {
                    focused.current = false;
                    if (text === '') setText(amount === null ? '' : String(amount));
                  }}
                  onInput={(e) => {
                    const raw = e.currentTarget.value;
                    setText(raw);
                    // Clearing the field on focus keeps the prior amount for blur.
                    if (raw.trim() === '') return;
                    setUserChangedAmount(true);
                    setDraftAmount(Number(raw));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      confirmCurrentValue(e.currentTarget.value);
                    }
                  }}
                  className={`mono ${styles.amountInput}`}
                  style={cssVars({ '--ch': Math.max(2, text.length) })}
                />
                <span className={`mono ${styles.amountUnit}`}>{unit}</span>
              </div>
              <button aria-label={`Increase amount by 10 ${unit}`} onClick={() => bump(10)} className={styles.bumpBtn}>
                <PlusIcon size={18} />
              </button>
            </div>

            {amountError && <p id="amount-error" role="alert" className={styles.amountError}>
              {amount !== null && amount > MAX_ENTRY_AMOUNT
                ? 'Enter a smaller amount.'
                : `Enter at least ${MIN_ENTRY_AMOUNT} ${unit}.`}
            </p>}

            <section className={styles.portion} aria-label="This portion">
              <dl className={styles.portionMacros}>
                <div className={styles.portionMacro} style={{ color: 'var(--kcal)' }}>
                  <dt className={`mono ${styles.portionLabel}`}>Kcal</dt>
                  <dd className={`mono ${styles.portionValue}`}>{fmtInt(macros.kcal)}</dd>
                </div>
                {MACRO_KEYS.map((k) => (
                  <div key={k} className={styles.portionMacro} style={{ color: MACRO_META[k].color }}>
                    <dt className={`mono ${styles.portionLabel}`}>{MACRO_META[k].label}</dt>
                    <dd className={`mono ${styles.portionValue}`}>{fmtOneDecimal(macros[k])} g</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>

          <div className={styles.quickRow}>
            {quickValues.map((v) => (
              <button
                key={v}
                onClick={() => selectAmount(v)}
                className={`${styles.quickBtn}${amount === v ? ` ${styles.quickBtnActive}` : ''}`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.actions}>
          {entry && (
            <button
              onClick={() => onDelete(entry)}
              className={styles.deleteBtn}
              aria-label="Delete entry"
            >
              <TrashIcon size={16} />
            </button>
          )}
          <button className={`btn-primary ${styles.confirmBtn}`} onClick={() => confirmCurrentValue()}>
            {confirmLabel}
            <ArrowRightIcon size={16} />
          </button>
        </div>
      </div>
      {foodPicker.isOpen && <AddPickerContent
        mode="replace"
        onBack={foodPicker.close}
        onPick={pickReplacement}
        refreshVersion={refreshVersion}
        onRefreshError={onRefreshError}
      />}
    </>
  );
}
