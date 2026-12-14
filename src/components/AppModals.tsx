import type { EntryWithMacros, Product } from '../types';
import { ApiError } from '../api';
import { useTrackerServices } from '../trackerServices';
import type { TrackerFood } from '../hooks/useFoodData';
import type { useModalNavigation } from '../hooks/useModalNavigation';
import { barcodeFillReturnState, isSheetModal, productToDraft, returnToAmountPicker } from '../modalState';
import type { DayGoals, GoalSettings } from '../goals';
import { Settings } from '../screens/Settings';
import { AddPicker } from '../modals/AddPicker';
import { BarcodeScanner } from '../modals/BarcodeScanner';
import { NewProductForm } from '../modals/NewProductForm';
import { AmountPicker, type AmountSelection } from '../modals/AmountPicker';
import { EntryGroupForm } from '../modals/EntryGroupForm';
import { WeightTracker } from '../modals/WeightTracker';
import { SheetCloseRegisterProvider } from './Sheet';
import { SheetOverlay } from './SheetOverlay';

type AppModalsProps = {
  navigation: ReturnType<typeof useModalNavigation>;
  food: TrackerFood;
  settings: GoalSettings;
  dayGoals: DayGoals;
  entries: EntryWithMacros[];
  addedProductIds: ReadonlySet<number>;
  refreshVersion: number;
  onRefreshError: () => void;
  onAmountConfirm: (entry: EntryWithMacros | undefined, selection: AmountSelection) => void;
  onDeleteEntry: (entry: EntryWithMacros) => void;
};

// Keep each modal kind in its own sibling slot. Even variants sharing a
// component type must mount fresh form state when the user switches editors.
export function AppModals({
  navigation, food, settings, dayGoals, entries, addedProductIds,
  refreshVersion, onRefreshError, onAmountConfirm, onDeleteEntry,
}: AppModalsProps) {
  const { account } = useTrackerServices();
  const { modal, setModal, runModalAction } = navigation;
  const closeModal = () => setModal({ kind: 'none' });
  const openPicker = () => setModal({ kind: 'add-picker' });

  function pickProduct(product: Product) {
    if (product.is_mine !== false) {
      setModal({ kind: 'amount-picker', product, entry: undefined });
    } else if (account) {
      // Global results need a caller-owned copy before they can be logged.
      void runModalAction(async () => {
        const owned = await account.adoptProduct(product.id);
        return { kind: 'amount-picker', product: owned, entry: undefined };
      }, "Couldn't add product");
    }
  }

  function newProduct(query: string, temporary: boolean) {
    const name = query.trim();
    const initial = name ? { name } : undefined;
    setModal({ kind: 'new-product', initial: temporary ? { ...initial, is_temp: true } : initial });
  }

  function lookupBarcode(code: string) {
    if (!account) return;
    void runModalAction(async () => {
      try {
        const result = await account.lookupBarcode(code);
        return result.kind === 'own'
          ? { kind: 'amount-picker', product: result.product, entry: undefined }
          : { kind: 'new-product', initial: result.template };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { kind: 'new-product', initial: { barcode: code } };
        }
        throw error;
      }
    }, "Couldn't look up barcode", { kind: 'add-picker' });
  }

  return (
    <>
      <SheetOverlay
        visible={isSheetModal(modal.kind)}
        exiting={navigation.sheetExiting}
        onClick={navigation.requestSheetClose}
      />

      <SheetCloseRegisterProvider register={navigation.registerSheetClose} notifyExit={navigation.notifySheetExit}>
        {modal.kind === 'add-picker' && (
          <AddPicker
            onPick={pickProduct}
            onCreateNew={name => newProduct(name, false)}
            onAddTemp={name => newProduct(name, true)}
            onScanBarcode={() => setModal({ kind: 'barcode-scanner' })}
            onClose={closeModal}
            addedProductIds={addedProductIds}
            refreshVersion={refreshVersion}
            onRefreshError={onRefreshError}
          />
        )}

        {modal.kind === 'new-product' && (
          <NewProductForm
            initial={modal.initial}
            onSave={draft => runModalAction(async () => {
              const product = await food.createProduct(draft);
              return { kind: 'amount-picker', product, entry: undefined };
            }, "Couldn't save product")}
            onClose={openPicker}
            onDismiss={closeModal}
            onScanBarcode={draftSoFar => setModal({ kind: 'barcode-scanner-fill', returnTo: 'new', draftSoFar })}
          />
        )}

        {modal.kind === 'amount-picker' && (
          <AmountPicker
            product={entries.find(entry => entry.product.id === modal.product.id)?.product ?? modal.product}
            dayGoals={dayGoals}
            otherMacros={food.dayLoad.status === 'ready'
              ? entries.filter(e => e.id !== modal.entry?.id).map(e => e.macros)
              : null}
            entry={modal.entry}
            initialDraft={modal.entryDraft}
            onConfirm={selection => {
              onAmountConfirm(modal.entry, selection);
              closeModal();
            }}
            onDelete={entry => {
              onDeleteEntry(entry);
              closeModal();
            }}
            onClose={closeModal}
            onEditProduct={(product, entryDraft) => setModal({
              kind: 'edit-product', product, entry: modal.entry, entryDraft,
            })}
            refreshVersion={refreshVersion}
            onRefreshError={onRefreshError}
          />
        )}

        {modal.kind === 'edit-product' && (
          <NewProductForm
            initial={modal.initialOverride ?? productToDraft(modal.product)}
            mode="edit"
            onSave={draft => runModalAction(async () => {
              const { is_temp: _unused, high_quality_protein, ...fields } = draft;
              const body = high_quality_protein === modal.product.high_quality_protein
                ? fields
                : { ...fields, high_quality_protein };
              const saved = await food.updateProduct(modal.product.id, body);
              return modal.entry === undefined ? { kind: 'none' } : returnToAmountPicker(modal, saved);
            }, "Couldn't save product")}
            onDelete={() => runModalAction(async () => {
              await food.deleteProduct(modal.product.id);
              return { kind: 'none' };
            }, "Couldn't delete product")}
            onClose={() => setModal(returnToAmountPicker(modal))}
            onDismiss={closeModal}
            onScanBarcode={draftSoFar => setModal({
              kind: 'barcode-scanner-fill', returnTo: 'edit', draftSoFar,
              editProduct: modal.product, editEntry: modal.entry,
              ...(modal.entryDraft !== undefined ? { entryDraft: modal.entryDraft } : {}),
            })}
          />
        )}

        {modal.kind === 'settings' && (
          <Settings {...settings} initialGuide={modal.initialGuide ?? false} onClose={closeModal} />
        )}

        {modal.kind === 'weights' && (
          <WeightTracker onClose={closeModal} refreshVersion={refreshVersion} onRefreshError={onRefreshError} />
        )}

        {modal.kind === 'entry-group-create' && (
          <EntryGroupForm
            mode="create"
            onSave={name => runModalAction(async () => {
              await food.createGroup({ name, entry_ids: modal.entryIds });
              modal.onCreated();
              return { kind: 'none' };
            }, "Couldn't create group")}
            onClose={closeModal}
          />
        )}

        {modal.kind === 'entry-group-edit' && (
          <EntryGroupForm
            mode="edit"
            initialName={modal.group.name}
            onSave={name => runModalAction(async () => {
              await food.renameGroup(modal.group.id, name);
              return { kind: 'none' };
            }, "Couldn't rename group")}
            onUngroup={() => runModalAction(async () => {
              await food.ungroup(modal.group);
              return { kind: 'none' };
            }, "Couldn't ungroup entries")}
            onClose={closeModal}
          />
        )}
      </SheetCloseRegisterProvider>

      {modal.kind === 'barcode-scanner' && (
        <BarcodeScanner
          onDetect={lookupBarcode}
          onCloseStart={navigation.onScannerCloseStart}
          onClose={openPicker}
        />
      )}

      {modal.kind === 'barcode-scanner-fill' && (
        <BarcodeScanner
          onDetect={code => setModal(barcodeFillReturnState(modal, code))}
          onCloseStart={navigation.onScannerCloseStart}
          onClose={() => setModal(barcodeFillReturnState(modal))}
        />
      )}
    </>
  );
}
