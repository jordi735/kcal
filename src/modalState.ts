import type { ProductDraft } from './modals/NewProductForm';
import type { EntryEditorDraft } from './modals/AmountPicker';
import type { EntryGroup, EntryWithMacros, Product } from './types';
import { computeMacros } from './macros';

export type ModalState =
  | { kind: 'none' }
  | { kind: 'add-picker' }
  | { kind: 'barcode-scanner' }
  | {
      kind: 'barcode-scanner-fill';
      returnTo: 'new';
      draftSoFar: Partial<ProductDraft>;
    }
  | {
      kind: 'barcode-scanner-fill';
      returnTo: 'edit';
      draftSoFar: Partial<ProductDraft>;
      editProduct: Product;
      editEntry: EntryWithMacros | undefined;
      entryDraft?: EntryEditorDraft;
    }
  | { kind: 'new-product'; initial: Partial<ProductDraft> | undefined }
  | { kind: 'amount-picker'; product: Product; entry: EntryWithMacros | undefined; entryDraft?: EntryEditorDraft }
  | {
      kind: 'edit-product';
      product: Product;
      entry: EntryWithMacros | undefined;
      initialOverride?: Partial<ProductDraft>;
      entryDraft?: EntryEditorDraft;
    }
  | { kind: 'settings'; initialGuide?: boolean }
  | { kind: 'weights' }
  | { kind: 'entry-group-create'; entryIds: number[]; onCreated: () => void }
  | { kind: 'entry-group-edit'; group: EntryGroup };

// Modals that render inside <Sheet> and share the hoisted SheetOverlay.
const SHEET_KINDS: ReadonlySet<ModalState['kind']> = new Set([
  'add-picker',
  'new-product',
  'amount-picker',
  'edit-product',
  'settings',
  'weights',
  'entry-group-create',
  'entry-group-edit',
]);

export function isSheetModal(kind: ModalState['kind']): boolean {
  return SHEET_KINDS.has(kind);
}

export function productToDraft(product: Product): Partial<ProductDraft> {
  return {
    name: product.name,
    brand: product.brand,
    unit: product.unit,
    barcode: product.barcode,
    per100: product.per100,
    high_quality_protein: product.high_quality_protein,
  };
}

export function barcodeFillReturnState(
  modal: Extract<ModalState, { kind: 'barcode-scanner-fill' }>,
  barcode?: string,
): Extract<ModalState, { kind: 'new-product' | 'edit-product' }> {
  const draft = barcode === undefined ? modal.draftSoFar : { ...modal.draftSoFar, barcode };
  if (modal.returnTo === 'new') {
    return { kind: 'new-product', initial: draft };
  }
  return {
    kind: 'edit-product',
    product: modal.editProduct,
    entry: modal.editEntry,
    initialOverride: draft,
    ...(modal.entryDraft !== undefined ? { entryDraft: modal.entryDraft } : {}),
  };
}

export function returnToAmountPicker(
  editor: Extract<ModalState, { kind: 'edit-product' }>,
  product = editor.product,
): Extract<ModalState, { kind: 'amount-picker' }> {
  const { entry, entryDraft } = editor;
  // A library edit changes the unit of already-linked entries in place. A
  // replacement is still a draft, so a change of unit needs an explicit amount.
  const changedReplacementUnit = entry !== undefined && entry.product.id !== product.id
    && editor.product.unit !== product.unit;
  return {
    kind: 'amount-picker',
    product,
    entry: entry?.product.id === product.id
      ? { ...entry, product, macros: computeMacros(product, entry.amount) }
      : entry,
    ...(entryDraft !== undefined ? {
      entryDraft: changedReplacementUnit ? { ...entryDraft, amountText: '', amountChanged: true } : entryDraft,
    } : {}),
  };
}
