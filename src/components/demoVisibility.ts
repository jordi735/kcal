type Visibility = 'hidden' | 'partial' | 'visible';

// Switching tabs leaves the video's position unchanged. Autoplay needs
// at least half the video in view and a visible tab.
export function observeDemo(element: Element, onChange: (view: Visibility) => void) {
  let view: Visibility = 'hidden';
  const notify = () => onChange(document.hidden ? 'hidden' : view);
  const observer = new IntersectionObserver(entries => {
    const entry = entries.at(-1);
    if (!entry || !element.isConnected) return;
    view = !entry.isIntersecting ? 'hidden' : entry.intersectionRatio < .5 ? 'partial' : 'visible';
    notify();
  }, { threshold: [0, .5] });
  observer.observe(element);
  document.addEventListener('visibilitychange', notify);
  return () => {
    observer.disconnect();
    document.removeEventListener('visibilitychange', notify);
  };
}
