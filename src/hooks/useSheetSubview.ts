import { useLayoutEffect, useRef, useState } from 'preact/hooks';

// Host forms remain mounted while a local Sheet subview is visible. Returning
// restores the opening button without clearing a draft by focusing its input.
export function useSheetSubview(initialOpen = false) {
  const [isOpen, setOpen] = useState(initialOpen);
  const trigger = useRef<HTMLButtonElement | null>(null);

  // Commit-time restoration also avoids a delayed initial effect clearing the
  // trigger after a quick opening click but before the subview's first render.
  useLayoutEffect(() => {
    if (!isOpen && trigger.current !== null) {
      trigger.current.focus({ preventScroll: true });
      trigger.current = null;
    }
  }, [isOpen]);

  return {
    isOpen,
    open: (button: HTMLButtonElement) => {
      trigger.current = button;
      setOpen(true);
    },
    close: () => {
      // The reminder can open Settings directly in the guide. Move focus
      // to the Sheet before removing Back when there is no in-form opener.
      if (trigger.current === null) {
        document.activeElement?.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
      }
      setOpen(false);
    },
  };
}
