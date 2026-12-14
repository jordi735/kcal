import { useCallback, useEffect, useRef } from 'preact/hooks';
import { MACRO_KEYS, MACRO_META } from '../macros';
import { cssVars } from '../styles';
import { THEMES, type ThemeId } from '../themes';
import { CheckCircleIcon, CircleIcon } from './Icon';
import styles from './ThemeOptions.module.css';

type Props = {
  theme: ThemeId | null;
  onSelect: (theme: ThemeId) => void;
  grid?: boolean;
};

export function ThemeOptions({ theme, onSelect, grid = false }: Props) {
  const options = useRef<HTMLFieldSetElement>(null);
  // Native scrolling can reveal just the 1px radio. Keep its full label
  // visible on keyboard navigation and when rotation shrinks the list.
  const revealFocus = useCallback(() => {
    options.current?.querySelector('label:focus-within')?.scrollIntoView({ block: 'nearest' });
  }, []);
  useEffect(() => {
    // Both layouts place the fieldset directly in the scroll pane. Its
    // dynamic viewport height can settle after the window resize event.
    const pane = options.current?.parentElement;
    if (!pane) return;
    const observer = new ResizeObserver(revealFocus);
    observer.observe(pane);
    return () => observer.disconnect();
  }, [revealFocus]);

  return (
    <fieldset ref={options} onFocusIn={revealFocus}
      className={grid ? `${styles.themeOptions} ${styles.grid}` : styles.themeOptions}>
      <legend className="visually-hidden">Themes</legend>
      {THEMES.map((option) => (
        <label key={option.id} className={styles.themeOption} data-selected={theme === option.id}
          data-theme={grid ? option.id : undefined}>
          {/* A tap can choose Carbon even when it's already the checked fallback. */}
          <input
            type="radio"
            name="theme"
            value={option.id}
            checked={theme === option.id}
            onClick={() => onSelect(option.id)}
            className={`visually-hidden ${styles.themeRadio}`}
          />
          <span className={styles.themeIndicator} aria-hidden="true">
            {theme === option.id ? <CheckCircleIcon size={20} /> : <CircleIcon size={20} />}
          </span>
          <span className={styles.themeName}>{option.name}</span>
          <span data-theme={grid ? undefined : option.id} className={styles.themePreview} aria-hidden="true">
            <span className={styles.themePreviewAccent} />
            {MACRO_KEYS.map((key) => (
              <span key={key} style={cssVars({ '--preview-color': MACRO_META[key].color })} />
            ))}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
