import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './styles.css';

// Google Maps Platform Demo Key runtime quota & auth error listeners
(window as Window & { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const _gmpOrigConsoleError = console.error;
console.error = (...args: unknown[]) => {
  if (
    args.some(
      (a) =>
        typeof a === 'string' &&
        (a.includes('OverQuotaMapError') || a.includes('QuotaExceededError'))
    )
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
  _gmpOrigConsoleError.apply(console, args);
};

createRoot(document.getElementById('root')!).render(<App />);
