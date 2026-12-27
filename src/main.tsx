import { createRoot } from 'react-dom/client';
import { audio, getState } from './app/state';
import { sim } from './app/sim';
import { App } from './ui/App';
import './ui/styles.css';

createRoot(document.getElementById('root')!).render(<App />);

// Handle for the end-to-end tests and for poking around in the console.
Object.assign(window, { fretcoach: { audio, sim, getState } });
