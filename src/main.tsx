import { render } from 'preact';
import { App } from './App';
import './styles.css';
import { initializeTheme } from './theme';

const disposeTheme = initializeTheme();
if (import.meta.hot) import.meta.hot.dispose(disposeTheme);

const root = document.getElementById('root');
if (!root) throw new Error('#root element missing');
render(<App />, root);

// Fetch the optional typefaces early, but never block startup on a third-party stylesheet.
document.getElementById('tracker-fonts')?.setAttribute('rel', 'stylesheet');

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js');
  });
}
