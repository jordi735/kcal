import { useLayoutEffect, useState } from 'preact/hooks';
import { getTheme, hasThemeChoice, selectTheme, subscribeTheme } from '../theme';

// Another tab can complete the choice. Once inside the tracker, resetting
// the palette must never replace a live editor or discard its draft.
export function useInitialThemeChoice() {
  const [choice, setChoice] = useState<'saved' | 'choosing' | 'confirmed'>(() =>
    hasThemeChoice() ? 'saved' : 'choosing',
  );
  useLayoutEffect(() => {
    if (choice !== 'choosing') return;
    return subscribeTheme(() => {
      if (hasThemeChoice()) setChoice('confirmed');
    });
  }, [choice]);
  return choice;
}

export function useTheme() {
  const [theme, setTheme] = useState(getTheme);
  useLayoutEffect(() => {
    const unsubscribe = subscribeTheme(setTheme);
    setTheme(getTheme());
    return unsubscribe;
  }, []);
  return { theme, selectTheme };
}
