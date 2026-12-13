import type { EntryWithMacros, Goals, GoalHistoryItem, Product } from '../types';
import { sumMacros } from '../macros';
import { productToDraft, type ModalState } from '../modalState';
import { Settings } from '../screens/Settings';
import { AddPicker } from '../modals/AddPicker';
import { BarcodeScanner } from '../modals/BarcodeScanner';
import { NewProductForm, type ProductDraft } from '../modals/NewProductForm';
import { AmountPicker, type AmountSelection, type EntryEditorDraft } from '../modals/AmountPicker';
import { EntryGroupForm } from '../modals/EntryGroupForm';
import { WeightTracker } from '../modals/WeightTracker';
import { SheetCloseRegisterProvider } from './Sheet';

type AppModalHandlers = {
  closeModal: () => void;
  onAddEntry: () => void;
  onPick: (product: Product) => Promise<void>;
  onCreateNew: (name: string) => void;
  onAddTemp: (name: string) => void;
  onScanBarcode: () => void;
  onProductSave: (draft: ProductDraft) => Promise<void>;
  onScanBarcodeFromForm: (draft: Partial<ProductDraft>) => void;
  onAmountDelete: () => void;
  onAmountConfirm: (selection: AmountSelection) => void;
  onEditProduct: (product: Product, draft: EntryEditorDraft) => void;
  onProductEditSave: (draft: ProductDraft) => Promise<void>;
  onProductDelete: () => Promise<void>;
  onEditProductClose: () => void;
  onSaveGoals: (goals: Goals) => Promise<void>;
  onLogout: () => void;
  onCreateEntryGroup: (name: string) => Promise<void>;
  onRenameEntryGroup: (name: string) => Promise<void>;
  onUngroupEntries: () => Promise<void>;
  onBarcodeDetect: (code: string) => Promise<void>;
  onScannerCloseStart: () => void;
  onBarcodeFillDetect: (code: string) => void;
  onBarcodeFillClose: () => void;
};

type AppModalsProps = {
  modal: ModalState;
  currentGoals: Goals;
  settingsReady: boolean;
  settingsLoadError: boolean;
  onRetrySettings: () => void;
  dayGoals: Goals | null | undefined;
  goalHistory: GoalHistoryItem[] | undefined;
  entriesForSelected: EntryWithMacros[];
  addedProductIds: ReadonlySet<number>;
  refreshVersion: number;
  onRefreshError: () => void;
  userEmail: string;
  registerSheetClose: (close: (() => void) | null) => void;
  notifySheetExit: () => void;
  handlers: AppModalHandlers;
};

// Keep each modal kind in its own sibling slot, including variants sharing a
// component type. Moving between variants must mount a fresh local form state.
export function AppModals({
  modal,
  currentGoals,
  settingsReady,
  settingsLoadError,
  onRetrySettings,
  dayGoals,
  goalHistory,
  entriesForSelected,
  addedProductIds,
  refreshVersion,
  onRefreshError,
  userEmail,
  registerSheetClose,
  notifySheetExit,
  handlers,
}: AppModalsProps) {
  return (
    <>
      <SheetCloseRegisterProvider register={registerSheetClose} notifyExit={notifySheetExit}>
        {modal.kind === 'add-picker' && (
          <AddPicker
            onPick={handlers.onPick}
            onCreateNew={handlers.onCreateNew}
            onAddTemp={handlers.onAddTemp}
            onScanBarcode={handlers.onScanBarcode}
            onClose={handlers.closeModal}
            addedProductIds={addedProductIds}
            refreshVersion={refreshVersion}
            onRefreshError={onRefreshError}
          />
        )}

        {modal.kind === 'new-product' && (
          <NewProductForm
            {...(modal.initial !== undefined ? { initial: modal.initial } : {})}
            onSave={handlers.onProductSave}
            onClose={handlers.onAddEntry}
            onDismiss={handlers.closeModal}
            onScanBarcode={handlers.onScanBarcodeFromForm}
          />
        )}

        {modal.kind === 'amount-picker' && (
          <AmountPicker
            product={entriesForSelected.find((entry) => entry.product.id === modal.product.id)?.product ?? modal.product}
            goals={dayGoals}
            existingTotals={sumMacros(
              modal.entry !== undefined
                ? entriesForSelected.filter((e) => e.id !== modal.entry?.id)
                : entriesForSelected,
            )}
            {...(modal.entry !== undefined
              ? {
                  initialAmount: modal.entry.amount,
                  initialUnit: modal.entry.product.unit,
                  initialTime: modal.entry.local_time,
                  mode: 'edit' as const,
                  onDelete: handlers.onAmountDelete,
                }
              : { mode: 'add' as const })}
            {...(modal.entryDraft !== undefined ? { initialDraft: modal.entryDraft } : {})}
            onConfirm={handlers.onAmountConfirm}
            onClose={handlers.closeModal}
            onEditProduct={handlers.onEditProduct}
            refreshVersion={refreshVersion}
            onRefreshError={onRefreshError}
          />
        )}

        {modal.kind === 'edit-product' && (
          <NewProductForm
            initial={modal.initialOverride ?? productToDraft(modal.product)}
            mode="edit"
            onSave={handlers.onProductEditSave}
            onDelete={handlers.onProductDelete}
            onClose={handlers.onEditProductClose}
            onDismiss={handlers.closeModal}
            onScanBarcode={handlers.onScanBarcodeFromForm}
          />
        )}

        {modal.kind === 'settings' && (
          <Settings
            initialGuide={modal.initialGuide ?? false}
            goals={currentGoals}
            ready={settingsReady}
            loadError={settingsLoadError}
            onRetry={onRetrySettings}
            goalHistory={goalHistory}
            onSave={handlers.onSaveGoals}
            onClose={handlers.closeModal}
            onLogout={handlers.onLogout}
            userEmail={userEmail}
          />
        )}

        {modal.kind === 'weights' && (
          <WeightTracker
            onClose={handlers.closeModal}
            refreshVersion={refreshVersion}
            onRefreshError={onRefreshError}
          />
        )}

        {modal.kind === 'entry-group-create' && (
          <EntryGroupForm
            mode="create"
            onSave={handlers.onCreateEntryGroup}
            onClose={handlers.closeModal}
          />
        )}

        {modal.kind === 'entry-group-edit' && (
          <EntryGroupForm
            mode="edit"
            initialName={modal.group.name}
            onSave={handlers.onRenameEntryGroup}
            onUngroup={handlers.onUngroupEntries}
            onClose={handlers.closeModal}
          />
        )}
      </SheetCloseRegisterProvider>

      {modal.kind === 'barcode-scanner' && (
        <BarcodeScanner
          onDetect={handlers.onBarcodeDetect}
          onCloseStart={handlers.onScannerCloseStart}
          onClose={handlers.onAddEntry}
        />
      )}

      {modal.kind === 'barcode-scanner-fill' && (
        <BarcodeScanner
          onDetect={handlers.onBarcodeFillDetect}
          onCloseStart={handlers.onScannerCloseStart}
          onClose={handlers.onBarcodeFillClose}
        />
      )}
    </>
  );
}
