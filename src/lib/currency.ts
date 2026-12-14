import type { AppLanguage } from './i18n';

export type AppCurrency = 'TRY' | 'EUR';

const LANG_STORAGE_KEY = 'yukdeposu_lang';

export function getActiveAppLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'tr';
  try {
    return window.localStorage.getItem(LANG_STORAGE_KEY) === 'en' ? 'en' : 'tr';
  } catch {
    return 'tr';
  }
}

export function getCurrencyForLanguage(lang?: AppLanguage | string | null): AppCurrency {
  return lang === 'en' ? 'EUR' : 'TRY';
}

export function getActiveCurrency(): AppCurrency {
  return getCurrencyForLanguage(getActiveAppLanguage());
}

export function normalizeCurrency(
  raw?: unknown,
  fallback: AppCurrency = 'TRY'
): AppCurrency {
  if (typeof raw === 'string') {
    const upper = raw.trim().toUpperCase();
    if (upper === 'EUR' || upper === 'EURO' || upper === '€') return 'EUR';
    if (upper === 'TRY' || upper === 'TL' || upper === '₺') return 'TRY';
  }
  return fallback;
}

export function getCurrencySymbol(currency?: AppCurrency | string | null): '₺' | '€' {
  const code = currency ? normalizeCurrency(currency) : getActiveCurrency();
  return code === 'EUR' ? '€' : '₺';
}

export function getCurrencyShortLabel(currency?: AppCurrency | string | null): 'TL' | '€' {
  const code = currency ? normalizeCurrency(currency) : getActiveCurrency();
  return code === 'EUR' ? '€' : 'TL';
}

export function getCurrencyTextCode(currency?: AppCurrency | string | null): 'TL' | 'EUR' {
  const code = currency ? normalizeCurrency(currency) : getActiveCurrency();
  return code === 'EUR' ? 'EUR' : 'TL';
}

export function getCurrencyLocale(currency?: AppCurrency | string | null): 'tr-TR' | 'en-IE' {
  const code = currency ? normalizeCurrency(currency) : getActiveCurrency();
  return code === 'EUR' ? 'en-IE' : 'tr-TR';
}

export function getCurrencyFullName(
  currency?: AppCurrency | string | null,
  lang?: AppLanguage
): string {
  const code = currency ? normalizeCurrency(currency) : getActiveCurrency();
  const effectiveLang = lang ?? getActiveAppLanguage();
  if (code === 'EUR') {
    return 'Euro (EUR)';
  }
  return effectiveLang === 'en' ? 'Turkish Lira (TRY)' : 'Türk Lirası (TL)';
}

export function getCurrencyUnitPerKm(currency?: AppCurrency | string | null): 'TL/km' | '€/km' {
  const code = currency ? normalizeCurrency(currency) : getActiveCurrency();
  return code === 'EUR' ? '€/km' : 'TL/km';
}

export interface FormatCurrencyOptions {
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
  /** Render '12.500 TL' or '€12,500' instead of 2 decimals */
  whole?: boolean;
  /** Prefer ASCII-safe text code ('12.500,00 TL' / '12,500.00 EUR') for PDFs where ₺ glyph may not exist */
  asciiSafe?: boolean;
}

/**
 * Formats a numeric amount according to the given currency (or active UI language currency if omitted).
 * - TRY ('tr'): tr-TR locale (`.` thousands, `,` decimals), e.g. `12.500,00 ₺` (or `12.500 ₺` when whole)
 * - EUR ('en'): en-IE locale (`,` thousands, `.` decimals), e.g. `€12,500.00` (or `€12,500` when whole)
 */
export function formatCurrency(
  amount: number | null | undefined,
  currency?: AppCurrency | string | null,
  options: FormatCurrencyOptions = {}
): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  const code: AppCurrency = currency ? normalizeCurrency(currency) : getActiveCurrency();
  const minFrac = options.whole ? 0 : (options.minimumFractionDigits ?? 2);
  const maxFrac = options.whole ? 0 : (options.maximumFractionDigits ?? Math.max(2, minFrac));

  if (options.asciiSafe) {
    const locale = code === 'EUR' ? 'en-IE' : 'tr-TR';
    const numStr = new Intl.NumberFormat(locale, {
      minimumFractionDigits: minFrac,
      maximumFractionDigits: maxFrac,
    }).format(safe);
    return code === 'EUR' ? `${numStr} EUR` : `${numStr} TL`;
  }

  if (code === 'EUR') {
    return new Intl.NumberFormat('en-IE', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: minFrac,
      maximumFractionDigits: maxFrac,
    }).format(safe);
  }

  // Turkish standard: 12.500,00 ₺ (symbol trailing with space for crisp legibility in tables/cards)
  const formattedNumber = new Intl.NumberFormat('tr-TR', {
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac,
  }).format(safe);
  return `${formattedNumber} ₺`;
}

export function formatCurrencyWhole(
  amount: number | null | undefined,
  currency?: AppCurrency | string | null
): string {
  return formatCurrency(amount, currency, { whole: true });
}

export function formatCurrencyPdf(
  amount: number | null | undefined,
  currency?: AppCurrency | string | null,
  whole = false
): string {
  return formatCurrency(amount, currency, { whole, asciiSafe: true });
}

// ---------------------------------------------------------------------------
// Number-to-Words (Türkçe & English) for Service Contracts & PDF Clauses
// ---------------------------------------------------------------------------

const TR_ONES = ['', 'Bir', 'İki', 'Üç', 'Dört', 'Beş', 'Altı', 'Yedi', 'Sekiz', 'Dokuz'];
const TR_TENS = ['', 'On', 'Yirmi', 'Otuz', 'Kırk', 'Elli', 'Altmış', 'Yetmiş', 'Seksen', 'Doksan'];
const TR_SCALES = ['', 'Bin', 'Milyon', 'Milyar'];

function chunkToTurkishWords(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const remainder = n % 100;
  const tens = Math.floor(remainder / 10);
  const ones = remainder % 10;
  if (hundreds === 1) parts.push('Yüz');
  else if (hundreds > 1) parts.push(`${TR_ONES[hundreds]} Yüz`);
  if (tens > 0) parts.push(TR_TENS[tens]);
  if (ones > 0) parts.push(TR_ONES[ones]);
  return parts.join(' ');
}

function integerToTurkishWords(n: number): string {
  if (n === 0) return 'Sıfır';
  const parts: string[] = [];
  let rem = Math.floor(Math.abs(n));
  let scaleIdx = 0;
  while (rem > 0 && scaleIdx < TR_SCALES.length) {
    const chunk = rem % 1000;
    if (chunk > 0) {
      if (scaleIdx === 1 && chunk === 1) {
        parts.unshift('Bin');
      } else {
        const words = chunkToTurkishWords(chunk);
        const scale = TR_SCALES[scaleIdx];
        parts.unshift(scale ? `${words} ${scale}` : words);
      }
    }
    rem = Math.floor(rem / 1000);
    scaleIdx += 1;
  }
  return parts.join(' ');
}

const EN_ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const EN_TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const EN_SCALES = ['', 'Thousand', 'Million', 'Billion'];

function chunkToEnglishWords(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rem = n % 100;
  if (hundreds > 0) parts.push(`${EN_ONES[hundreds]} Hundred`);
  if (rem > 0) {
    if (rem < 20) parts.push(EN_ONES[rem]);
    else {
      const t = Math.floor(rem / 10);
      const o = rem % 10;
      parts.push(o > 0 ? `${EN_TENS[t]}-${EN_ONES[o]}` : EN_TENS[t]);
    }
  }
  return parts.join(' ');
}

function integerToEnglishWords(n: number): string {
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  let rem = Math.floor(Math.abs(n));
  let scaleIdx = 0;
  while (rem > 0 && scaleIdx < EN_SCALES.length) {
    const chunk = rem % 1000;
    if (chunk > 0) {
      const words = chunkToEnglishWords(chunk);
      const scale = EN_SCALES[scaleIdx];
      parts.unshift(scale ? `${words} ${scale}` : words);
    }
    rem = Math.floor(rem / 1000);
    scaleIdx += 1;
  }
  return parts.join(' ');
}

export function formatAmountInWords(
  amount: number | null | undefined,
  currency?: AppCurrency | string | null,
  lang?: AppLanguage
): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) && amount >= 0 ? amount : 0;
  const code: AppCurrency = currency ? normalizeCurrency(currency) : getActiveCurrency();
  const effectiveLang = lang ?? (code === 'EUR' ? 'en' : 'tr');

  const whole = Math.floor(safe);
  const cents = Math.round((safe - whole) * 100);

  if (effectiveLang === 'en') {
    const unitMain = code === 'EUR' ? 'Euro (EUR)' : 'Turkish Lira (TRY)';
    const unitSub = code === 'EUR' ? 'Cents' : 'Kurus';
    const mainWords = `${integerToEnglishWords(whole)} ${unitMain}`;
    return cents > 0 ? `${mainWords} and ${integerToEnglishWords(cents)} ${unitSub}` : mainWords;
  }

  const unitMain = code === 'EUR' ? 'Euro (EUR)' : 'Türk Lirası (TL)';
  const unitSub = code === 'EUR' ? 'Sent' : 'Kuruş';
  const mainWords = `${integerToTurkishWords(whole)} ${unitMain}`;
  return cents > 0 ? `${mainWords} ${integerToTurkishWords(cents)} ${unitSub}` : mainWords;
}
