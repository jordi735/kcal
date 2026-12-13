// NewProductForm — manual product entry with barcode scanning and chat setup.

import { useId, useState } from 'preact/hooks';
import { MAX_PRODUCT_BARCODE_LENGTH } from '../../shared/constraints';
import type { Macros, NewProductBody } from '../types';
import { caloriesFromMacros, MACRO_KEYS, MACRO_META, type MacroKey } from '../macros';
import { cssVars } from '../styles';
import { Sheet, useSheetClose } from '../components/Sheet';
import { ClearableField } from '../components/ClearableField';
import { ConnectionCard, ConnectionGuide } from '../components/ConnectionGuide';
import { useTrackerServices } from '../trackerServices';
import { useSheetSubview } from '../hooks/useSheetSubview';
import { ArrowRightIcon, BarcodeIcon, ExclamationTriangleIcon, TrashIcon } from '../components/Icon';
import styles from './NewProductForm.module.css';

export type ProductDraft = NewProductBody & { high_quality_protein: boolean };

type NewProductFormProps = {
  initial?: Partial<ProductDraft>;
  mode?: 'create' | 'edit';
  onSave: (draft: ProductDraft) => void | Promise<void>;
  // Only meaningful in edit mode. Two-tap inline-confirm UX; tapping the
  // first time arms the button, second tap invokes.
  onDelete?: () => void | Promise<void>;
  onClose: () => void;
  onDismiss?: () => void;
  onScanBarcode: (draftSoFar: Partial<ProductDraft>) => void;
};

type NumField = number | '';

type NutFieldProps = {
  label: string;
  value: NumField;
  onChange: (v: NumField) => void;
  unit?: string;
  macroKey?: MacroKey;
};

function NutField({ label, value, onChange, unit, macroKey }: NutFieldProps) {
  const id = useId();
  const color = macroKey !== undefined ? MACRO_META[macroKey].color : undefined;
  return (
    <div
      className={styles.nutField}
      style={color ? cssVars({ '--field-color': color }) : undefined}
    >
      <label for={id} className={`mono tiny caps ${styles.nutFieldLabel}`}>{label}</label>
      <div className={styles.nutFieldBox}>
        <input
          id={id}
          type="number"
          step="any"
          inputMode="decimal"
          value={value === '' ? '' : String(value)}
          onFocus={() => onChange('')}
          onInput={(e) => {
            const raw = e.currentTarget.value;
            if (raw === '') {
              onChange('');
              return;
            }
            const n = Number(raw);
            onChange(Number.isFinite(n) ? n : '');
          }}
          placeholder="0"
          className={styles.nutFieldInput}
        />
        {unit && <span className={`mono tiny ${styles.nutFieldUnit}`}>{unit}</span>}
      </div>
    </div>
  );
}

type NutritionDraft = Record<keyof Macros, NumField>;

function completeNutrition({ kcal, protein, carbs, fat }: NutritionDraft): Macros | null {
  if (kcal === '' || protein === '' || carbs === '' || fat === '') return null;
  return { kcal, protein, carbs, fat };
}

export function NewProductForm(props: NewProductFormProps) {
  const guide = useSheetSubview();
  // Forward `onDismiss` only when the parent provided it — Sheet's prop is
  // optional and exactOptionalPropertyTypes forbids passing `undefined`
  // explicitly. Spread keeps the spread shape narrow.
  const dismissProp =
    props.onDismiss !== undefined ? { onDismiss: props.onDismiss } : {};
  return (
    <Sheet
      label={props.mode === 'edit' ? 'Edit product' : props.initial?.is_temp ? 'Add temporary item' : 'New product'}
      onClose={props.onClose}
      {...dismissProp}
      style={cssVars({ '--sheet-max-height': '100%', '--sheet-height': guide.isOpen ? '92%' : 'auto' })}
    >
      <div className={styles.pane} hidden={guide.isOpen}>
        <NewProductFormInner {...props} active={!guide.isOpen} onOpenGuide={guide.open} />
      </div>
      {guide.isOpen && <ConnectionGuide onBack={guide.close} />}
    </Sheet>
  );
}

type InnerProps = Omit<NewProductFormProps, 'onClose'> & {
  active: boolean;
  onOpenGuide: (button: HTMLButtonElement) => void;
};

function NewProductFormInner({ initial, mode = 'create', onSave, onDelete, onScanBarcode, active, onOpenGuide }: InnerProps) {
  const { demo } = useTrackerServices();
  const close = useSheetClose();
  const nameId = useId();
  const brandId = useId();
  const barcodeId = useId();
  const unitId = useId();

  const [name, setName] = useState<string>(initial?.name ?? '');
  const [brand, setBrand] = useState<string>(initial?.brand ?? '');
  const [unit, setUnit] = useState<'g' | 'ml'>(initial?.unit ?? 'g');
  const [nutrition, setNutrition] = useState<NutritionDraft>(() => initial?.per100 ?? {
    kcal: '', protein: '', carbs: '', fat: '',
  });
  const [highQualityProtein, setHighQualityProtein] = useState(initial?.high_quality_protein ?? false);
  const [barcode, setBarcode] = useState<string>(initial?.barcode ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [deleteArmed, setDeleteArmed] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isEdit = mode === 'edit';
  const isTemp = !isEdit && (initial?.is_temp ?? false);

  function editNutrition(key: keyof Macros, value: NumField) {
    setNutrition(current => ({ ...current, [key]: value }));
  }

  const per100 = completeNutrition(nutrition);
  const valid = name.trim().length > 0 && per100 !== null;

  // Snapshot the live form state for scan round-trips. The parent reopens this
  // form with the returned draft as `initial`, so anything omitted here resets.
  // Per100 is all-or-nothing because Macros requires all four fields.
  const currentDraft = (): Partial<ProductDraft> => {
    const draft: Partial<ProductDraft> = { unit, high_quality_protein: highQualityProtein };
    if (name.trim()) draft.name = name;
    if (brand.trim()) draft.brand = brand;
    if (barcode.trim()) draft.barcode = barcode;
    if (per100 !== null) draft.per100 = per100;
    if (isTemp) draft.is_temp = true;
    return draft;
  };

  // Allow 5% variation for products with alcohol or high fiber content.
  const atwaterExpected = per100 === null ? 0 : caloriesFromMacros(per100);
  const actual = per100?.kcal ?? 0;
  const larger = Math.max(actual, atwaterExpected);
  const atwaterMismatch = larger > 0 && Math.abs(actual - atwaterExpected) / larger > 0.05;

  const submit = async () => {
    if (!valid || submitting || per100 === null) return;
    setSubmitting(true);
    try {
      await onSave({
        name: name.trim(),
        brand: brand.trim() ? brand.trim() : null,
        unit,
        barcode: barcode.trim() ? barcode.trim() : null,
        per100,
        high_quality_protein: highQualityProtein,
        is_temp: isTemp,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!onDelete || deleting) return;
    if (!deleteArmed) {
      setDeleteArmed(true);
      return;
    }
    setDeleting(true);
    try {
      await onDelete();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <span className={`mono caps ${styles.title}`}>
            {isEdit ? 'Edit Product' : isTemp ? 'Add Temp Item' : 'New Product'}
          </span>
          {isTemp && (
            <span className={`mono tiny ${styles.tempHint}`}>
              One-off. Won't save to library.
            </span>
          )}
        </div>
        <button onClick={close} className={`mono tiny caps ${styles.cancelBtn}`}>
          Cancel
        </button>
      </div>

      <div data-sheet-scroll={active ? '' : undefined} className={`no-scroll ${styles.scroll}`}>
        {!isEdit && <ConnectionCard onOpen={onOpenGuide} />}

        <div className="field">
          <label for={nameId} className="field-label">Name *</label>
          <ClearableField
            id={nameId}
            value={name}
            onChange={setName}
            placeholder="e.g. Peanut Butter"
          />
        </div>

        <div className="field">
          <label for={brandId} className="field-label">Brand</label>
          <ClearableField
            id={brandId}
            value={brand}
            onChange={setBrand}
            placeholder="optional"
          />
        </div>

        {!demo && <div className="field">
          <label for={barcodeId} className="field-label">Barcode</label>
          <div className={styles.barcodeRow}>
            <ClearableField
              id={barcodeId}
              value={barcode}
              onChange={setBarcode}
              placeholder="optional"
              maxLength={MAX_PRODUCT_BARCODE_LENGTH}
              inputMode="numeric"
              autoComplete="off"
              wrapClassName={styles.barcodeInput}
            />
            <button
              type="button"
              onClick={() => onScanBarcode(currentDraft())}
              className={styles.barcodeScanBtn}
              aria-label="Scan barcode"
            >
              <BarcodeIcon size={20} />
            </button>
          </div>
        </div>}

        <div className="field">
          <span id={unitId} className="field-label">Measured in</span>
          <div role="group" aria-labelledby={unitId} className={styles.unitRow}>
            {(['g', 'ml'] as const).map((u) => (
              <button
                key={u}
                aria-pressed={unit === u}
                onClick={() => setUnit(u)}
                className={`${styles.unitBtn}${unit === u ? ` ${styles.unitBtnActive}` : ''}`}
              >
                {u === 'g' ? 'Grams' : 'Millilitres'}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.macroCard}>
          <div className={`mono tiny caps ${styles.macroCardLabel}`}>Per 100{unit}</div>
          <div className={styles.macroGrid}>
            <NutField label="Kcal" value={nutrition.kcal} onChange={value => editNutrition('kcal', value)} />
            {MACRO_KEYS.map((k) => (
              <NutField
                key={k}
                label={MACRO_META[k].label}
                unit="g"
                macroKey={k}
                value={nutrition[k]}
                onChange={value => editNutrition(k, value)}
              />
            ))}
          </div>
          <label className={styles.proteinQuality}>
            <input
              type="checkbox"
              checked={highQualityProtein}
              onChange={(event) => setHighQualityProtein(event.currentTarget.checked)}
              disabled={submitting || deleting}
              className={styles.proteinQualityInput}
            />
            <span>High-quality protein</span>
          </label>
          {atwaterMismatch && (
            <div className={styles.atwaterWarn}>
              <ExclamationTriangleIcon size={14} />
              <span className={`mono tiny ${styles.atwaterWarnText}`}>
                Macros imply ~{Math.round(atwaterExpected)} kcal — double-check the label.
              </span>
            </div>
          )}
        </div>
      </div>

      <div className={styles.footer}>
        {isEdit && onDelete && (
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting || submitting}
            className={`${styles.deleteBtn}${deleteArmed ? ` ${styles.deleteBtnArmed}` : ''}`}
            aria-label={deleteArmed ? 'Confirm delete' : 'Delete product'}
          >
            {deleteArmed ? (
              <span className="mono tiny caps">{deleting ? 'Deleting…' : 'Confirm'}</span>
            ) : (
              <TrashIcon size={16} />
            )}
          </button>
        )}
        <button
          className={`btn-primary ${styles.submitBtn}`}
          disabled={!valid || submitting || deleting}
          onClick={submit}
        >
          {submitting ? (
            'Saving…'
          ) : (
            <>
              {isEdit ? 'Save changes' : isTemp ? 'Add to Day' : 'Save & Continue'}
              <ArrowRightIcon size={16} />
            </>
          )}
        </button>
      </div>
    </>
  );
}
