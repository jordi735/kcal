import type { DOMAttributes } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

// Some touch browsers never send contextmenu on a button. Select once
// whether the browser or the hold timer gets there first. Let scroll win.
export function useRowPress(onTap: () => void, onSelect: () => void): DOMAttributes<HTMLButtonElement> {
  const pending = useRef<{ x: number; y: number; timer: number } | null>(null);
  const handled = useRef(false);

  const cancel = () => {
    if (pending.current) window.clearTimeout(pending.current.timer);
    pending.current = null;
  };
  useLayoutEffect(() => cancel, []);

  const select = () => {
    cancel();
    handled.current = true;
    onSelect();
  };

  return {
    onPointerDown(event) {
      cancel();
      handled.current = false;
      if (event.pointerType !== 'touch' || !event.isPrimary) return;
      pending.current = { x: event.clientX, y: event.clientY, timer: window.setTimeout(select, 500) };
    },
    onPointerMove(event) {
      const start = pending.current;
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onKeyDown() { handled.current = false; },
    onContextMenu(event) {
      event.preventDefault();
      if (handled.current) return;
      if (pending.current) select();
      else onSelect();
    },
    onClick(event) {
      // Releasing a touch hold can synthesize a click. Keyboard clicks
      // have no pointer down and must remain usable after a selection.
      if (!handled.current || event.detail === 0) onTap();
      handled.current = false;
    },
  };
}
