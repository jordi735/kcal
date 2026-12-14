import { useLayoutEffect, useRef } from 'preact/hooks';

export function useAnimatedSelection<T>(selected: T, onChange: (choice: T) => void) {
  const panel = useRef<HTMLDivElement>(null);
  const previousHeight = useRef(0);

  function choose(choice: T) {
    if (choice === selected) return;
    // Measure mid-transition too, so another tap continues from the visible height.
    previousHeight.current = panel.current?.getBoundingClientRect().height ?? 0;
    onChange(choice);
  }

  useLayoutEffect(() => {
    const element = panel.current;
    const from = previousHeight.current;
    previousHeight.current = 0;
    if (!element || !from) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduced.matches) return;
    const to = element.getBoundingClientRect().height;
    if (Math.abs(to - from) < 1) return;
    const resize = element.animate({ height: [`${from}px`, `${to}px`] }, { duration: 240, easing: 'ease-out' });
    const cancel = () => resize.cancel();
    reduced.addEventListener('change', cancel, { once: true });
    return () => {
      reduced.removeEventListener('change', cancel);
      cancel();
    };
  }, [selected]);

  return { panel, choose };
}
