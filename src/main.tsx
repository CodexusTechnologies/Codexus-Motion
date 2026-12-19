import { createRoot } from 'react-dom/client';
import { App } from './App';
import { store } from './core/store';
import { restoreSession, scheduleAutosave } from './core/media';
import { engine } from './engine/renderer';
import { isElectron, isNative } from './engine/platform';
import './styles.css';

store.onChange = scheduleAutosave;
engine.start();
restoreSession().finally(() => {
  createRoot(document.getElementById('root')!).render(<App />);
});

// Offline support for the web version (native shells bundle the files already)
if ('serviceWorker' in navigator && location.protocol === 'https:' && !isNative() && !isElectron()) {
  navigator.serviceWorker.register('./sw.js').catch(() => undefined);
}
