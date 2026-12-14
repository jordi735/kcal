// A Sheet owns its drag, keyboard and exit lifecycle. Touch listeners can
// prevent native scrolling once a downward drag wins. Mouse/pen use pointer
// capture only after committing to drag, so a tap still reaches its button.
// Explicit Close may return to a parent. Escape, backdrop and a completed
// downward swipe dismiss the stack through the shared overlay.

import { createContext } from 'preact';
import type { ComponentChildren, CSSProperties, TargetedPointerEvent } from 'preact';
import { useCallback, useContext, useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { FADE_EXIT_MS } from '../hooks/useFadeClose';

type SheetProps = {
  label: string;
  onClose: () => void;
  // Optional override for backdrop-tap and drag-commit dismiss paths. Wire
  // this when `onClose` performs back-nav so interactive dismiss still
  // fully closes the sheet stack. Falls back to `onClose` when omitted.
  onDismiss?: () => void;
  children: ComponentChildren;
  style?: CSSProperties;
};

const DISMISS_THRESHOLD_PX = 80;
const SLOP_PX = 6;

const SheetCloseContext = createContext<(() => void) | null>(null);

type SheetCloseRegister = (fn: (() => void) | null) => void;
type SheetExitNotify = () => void;

const SheetCloseRegisterContext = createContext<SheetCloseRegister | null>(null);
const SheetExitNotifyContext = createContext<SheetExitNotify | null>(null);

export function SheetCloseRegisterProvider({
  register,
  notifyExit,
  children,
}: {
  register: SheetCloseRegister;
  notifyExit: SheetExitNotify;
  children: ComponentChildren;
}) {
  return (
    <SheetCloseRegisterContext.Provider value={register}>
      <SheetExitNotifyContext.Provider value={notifyExit}>
        {children}
      </SheetExitNotifyContext.Provider>
    </SheetCloseRegisterContext.Provider>
  );
}

export function useSheetClose(): () => void {
  const close = useContext(SheetCloseContext);
  if (close === null) {
    throw new Error('useSheetClose must be used inside a <Sheet>');
  }
  return close;
}

type Phase = 'undecided' | 'dragging' | 'scrolling';

type DragState = {
  active: boolean;
  phase: Phase;
  startY: number;
};

export function Sheet({ label, onClose, onDismiss, children, style }: SheetProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitingRef = useRef(false);
  const mountedRef = useRef(true);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const registerClose = useContext(SheetCloseRegisterContext);
  const notifyExit = useContext(SheetExitNotifyContext);
  const notifyExitRef = useRef(notifyExit);
  notifyExitRef.current = notifyExit;
  const dragRef = useRef<DragState>({
    active: false,
    phase: 'undecided',
    startY: 0,
  });
  const pointerIdRef = useRef<number>(-1);

  // Every exit funnels through here. Inline styles — not a CSS keyframe —
  // so the slide-off starts from wherever the sheet currently is (the
  // finger's release position during drag, or translateY(0) for a button
  // tap). Notifying App on exit lets the shared overlay fade in parallel.
  // `kind` decides which callback fires after the slide-off: 'close' is
  // the explicit Cancel-button path (parent decides — may back-nav);
  // 'dismiss' is the gesture/backdrop path (always fully tear down, with
  // `onClose` as a fallback for sheets that don't need the distinction).
  const beginExit = useCallback((kind: 'close' | 'dismiss') => {
    if (!mountedRef.current || exitingRef.current) return;
    exitingRef.current = true;
    dragRef.current.active = false;
    notifyExitRef.current?.();
    const sheet = sheetRef.current;
    if (sheet !== null) {
      sheet.style.transition = 'transform 0.3s ease-in';
      sheet.style.transform = 'translateY(100%)';
      sheet.style.pointerEvents = 'none';
      // Browsers can defer moving focus out of an inert subtree until
      // the next paint. Release it before another key can submit a draft.
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && sheet.contains(focused)) focused.blur();
      sheet.inert = true;
    }
    const finalize =
      kind === 'dismiss'
        ? (onDismissRef.current ?? onCloseRef.current)
        : onCloseRef.current;
    exitTimerRef.current = setTimeout(() => finalize(), FADE_EXIT_MS);
  }, []);

  const requestClose = useCallback(() => beginExit('close'), [beginExit]);
  const requestDismiss = useCallback(() => beginExit('dismiss'), [beginExit]);

  // Start keyboard navigation inside the sheet without opening a phone's
  // keyboard or clearing a portion field. Respect a form's own autofocus.
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (sheet && !sheet.contains(document.activeElement)) sheet.focus({ preventScroll: true });
  }, []);

  // Guard: if this component unmounts mid-exit (e.g. parent force-closes),
  // clear the pending timer so a stale onClose doesn't fire.
  useLayoutEffect(() => {
    return () => {
      mountedRef.current = false;
      if (exitTimerRef.current !== null) clearTimeout(exitTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (registerClose === null) return;
    // Backdrop tap routes through the registered callback; register the
    // dismiss path so a tap on the dim layer always fully closes, even
    // when `onClose` would back-nav to a previous sheet.
    registerClose(requestDismiss);
    return () => registerClose(null);
  }, [registerClose, requestDismiss]);

  // respectScroll=true for touch (mobile): if the finger lands inside a
  // scroll container that's already scrolled down, the gesture is scroll-
  // only from frame one. respectScroll=false for mouse/pen (desktop):
  // mouse drag never conflicts with scroll (wheel handles that), so drag
  // always gets the chance to engage.
  const beginGesture = (
    target: EventTarget | null,
    clientY: number,
    respectScroll: boolean,
  ): boolean => {
    if (exitingRef.current) return false;
    if (sheetRef.current === null) return false;
    // Skip text inputs so native focus/selection keeps working.
    if (target instanceof Element && target.closest('input, textarea, select') !== null) {
      return false;
    }

    let phase: Phase = 'undecided';
    if (respectScroll) {
      const scrollEl = target instanceof Element ? target.closest('[data-sheet-scroll]') : null;
      if (scrollEl !== null && scrollEl.scrollTop > 0) phase = 'scrolling';
    }

    dragRef.current = {
      active: true,
      phase,
      startY: clientY,
    };
    return true;
  };

  const updateGesture = (clientY: number): Phase => {
    const drag = dragRef.current;
    if (!drag.active) return drag.phase;
    const deltaY = clientY - drag.startY;

    if (drag.phase === 'undecided') {
      if (deltaY > SLOP_PX) {
        drag.phase = 'dragging';
        if (sheetRef.current) sheetRef.current.style.transition = 'none';
      } else if (deltaY < -SLOP_PX) drag.phase = 'scrolling';
    }

    if (drag.phase === 'dragging' && sheetRef.current !== null) {
      sheetRef.current.style.transform =
        deltaY > 0 ? `translateY(${deltaY}px)` : 'translateY(0)';
    }

    return drag.phase;
  };

  // Cancellation has no release coordinate. Restore the resting transform
  // even when the last move crossed the dismissal threshold.
  const endGesture = (releaseY?: number) => {
    const drag = dragRef.current;
    if (!drag.active) return;
    drag.active = false;
    const sheet = sheetRef.current;
    if (drag.phase !== 'dragging' || sheet === null) return;
    if (releaseY !== undefined && releaseY - drag.startY >= DISMISS_THRESHOLD_PX) {
      requestDismiss();
      return;
    }
    sheet.style.transition = '';
    sheet.style.transform = '';
  };

  // Mobile touch path: non-passive so we can preventDefault native scroll
  // while the gesture is still ours (undecided or dragging). Once phase
  // commits to 'scrolling' we release control and the browser pans.
  useEffect(() => {
    const el = sheetRef.current;
    if (el === null) return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return endGesture();
      const t = e.touches[0];
      if (t === undefined) return;
      beginGesture(e.target, t.clientY, true);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!dragRef.current.active) return;
      if (e.touches.length !== 1) return endGesture();
      const t = e.touches[0];
      if (t === undefined) return;
      const phase = updateGesture(t.clientY);
      if (phase !== 'scrolling') e.preventDefault();
    };
    const onTouchEnd = (e: TouchEvent) => endGesture(e.changedTouches[0]?.clientY);
    const onTouchCancel = () => endGesture();

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    el.addEventListener('touchcancel', onTouchCancel);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchCancel);
    };
  }, []);

  // Desktop mouse / pen. Ignore pointerType='touch' so we don't double-
  // fire with the touch listeners above on mobile. Capture is deferred
  // until the drag commits — capturing on pointerdown would swallow
  // clicks on child buttons inside the sheet.
  const onPointerDown = (e: TargetedPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || !e.isPrimary || e.button !== 0) return;
    if (!beginGesture(e.target, e.clientY, false)) return;
    pointerIdRef.current = e.pointerId;
  };
  const onPointerMove = (e: TargetedPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (pointerIdRef.current !== e.pointerId) return;
    // A release outside the surface can precede pointer capture.
    if ((e.buttons & 1) === 0) return onPointerEnd(e);
    const wasDragging = dragRef.current.phase === 'dragging';
    updateGesture(e.clientY);
    if (!wasDragging && dragRef.current.phase === 'dragging') {
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };
  const onPointerEnd = (e: TargetedPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (pointerIdRef.current !== e.pointerId) return;
    pointerIdRef.current = -1;
    endGesture(e.type === 'pointerup' ? e.clientY : undefined);
  };

  return (
    <SheetCloseContext.Provider value={requestClose}>
      <div
        className="sheet"
        role="dialog"
        aria-label={label}
        aria-modal="true"
        ref={sheetRef}
        tabIndex={-1}
        onKeyDown={event => {
          if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing) requestDismiss();
        }}
        style={style}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        <div className="sheet-handle" />
        {children}
      </div>
    </SheetCloseContext.Provider>
  );
}
