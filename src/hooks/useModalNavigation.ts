import { useCallback, useRef, useState } from 'preact/hooks';
import { isSheetModal, type ModalState } from '../modalState';

export function useModalNavigation(reportError: (message: string) => void) {
  const [modal, setModalState] = useState<ModalState>({ kind: 'none' });
  const [sheetExiting, setSheetExiting] = useState(false);
  const activeSheetClose = useRef<(() => void) | null>(null);
  const generation = useRef(0);

  const invalidateNavigation = useCallback(() => {
    generation.current++;
  }, []);

  const setModal = useCallback((next: ModalState) => {
    invalidateNavigation();
    // Cancel can return directly to a parent sheet without passing through 'none'.
    // Keep the exit signal until then so the backdrop finishes its current fade.
    if (isSheetModal(next.kind)) setSheetExiting(false);
    setModalState(next);
  }, [invalidateNavigation]);

  const registerSheetClose = useCallback((close: (() => void) | null) => {
    activeSheetClose.current = close;
  }, []);

  const notifySheetExit = useCallback(() => {
    invalidateNavigation();
    setSheetExiting(true);
  }, [invalidateNavigation]);

  // A committed write still updates data. Only the originating modal may
  // navigate or show an error, and it loses that right as soon as its exit starts.
  async function runModalAction(
    action: () => Promise<ModalState>,
    fallbackMessage: string,
    onFailure?: ModalState,
  ): Promise<void> {
    const startedAt = generation.current;
    try {
      const next = await action();
      if (startedAt === generation.current) setModal(next);
    } catch (error) {
      if (startedAt !== generation.current) return;
      if (onFailure) setModal(onFailure);
      reportError(error instanceof Error ? error.message : fallbackMessage);
    }
  }

  return {
    modal,
    setModal,
    runModalAction,
    sheetExiting,
    registerSheetClose,
    requestSheetClose: () => activeSheetClose.current?.(),
    notifySheetExit,
    onScannerCloseStart: invalidateNavigation,
  };
}
