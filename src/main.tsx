import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './styles.css';

type GmpFallbackReason =
  | 'RefererNotAllowedMapError'
  | 'ApiNotActivatedMapError'
  | 'InvalidKeyMapError'
  | 'BillingNotEnabledMapError'
  | 'OverQuotaMapError'
  | 'AuthFailure';

const gmpWindow = window as Window & {
  gm_authFailure?: () => void;
  __gmpFallbackReason?: GmpFallbackReason;
};

function notifyGmpFallback(reason: GmpFallbackReason) {
  gmpWindow.__gmpFallbackReason = reason;
  window.dispatchEvent(
    new CustomEvent('gmp-fallback-needed', {
      detail: { reason },
    })
  );
}

gmpWindow.gm_authFailure = () => {
  if (!gmpWindow.__gmpFallbackReason) {
    notifyGmpFallback('AuthFailure');
  }
};

const _gmpOrigConsoleError = console.error;
console.error = (...args: unknown[]) => {
  const joined = args.map((a) => (typeof a === 'string' ? a : String(a))).join(' ');
  if (joined.includes('RefererNotAllowedMapError')) {
    notifyGmpFallback('RefererNotAllowedMapError');
  } else if (joined.includes('ApiNotActivatedMapError')) {
    notifyGmpFallback('ApiNotActivatedMapError');
  } else if (joined.includes('InvalidKeyMapError')) {
    notifyGmpFallback('InvalidKeyMapError');
  } else if (joined.includes('BillingNotEnabledMapError')) {
    notifyGmpFallback('BillingNotEnabledMapError');
  } else if (joined.includes('OverQuotaMapError') || joined.includes('QuotaExceededError')) {
    notifyGmpFallback('OverQuotaMapError');
  }
  _gmpOrigConsoleError.apply(console, args);
};

createRoot(document.getElementById('root')!).render(<App />);
