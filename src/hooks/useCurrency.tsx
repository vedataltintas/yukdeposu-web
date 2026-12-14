import { useCallback, useMemo } from 'react';
import { useLanguage } from '@/hooks/useLanguage';
import {
  formatAmountInWords,
  formatCurrency,
  formatCurrencyPdf,
  formatCurrencyWhole,
  getCurrencyForLanguage,
  getCurrencyFullName,
  getCurrencyLocale,
  getCurrencyShortLabel,
  getCurrencySymbol,
  getCurrencyTextCode,
  getCurrencyUnitPerKm,
  normalizeCurrency,
  type AppCurrency,
  type FormatCurrencyOptions,
} from '@/lib/currency';

export type { AppCurrency };

/**
 * Central language-reactive Currency Hook.
 * Automatically tracks `useLanguage().lang`:
 * - 'tr' -> TRY (₺ / TL, tr-TR format: 12.500,00 ₺)
 * - 'en' -> EUR (€, en-IE format: €12,500.00)
 */
export function useCurrency() {
  const { lang } = useLanguage();
  const currency: AppCurrency = useMemo(() => getCurrencyForLanguage(lang), [lang]);

  const symbol = useMemo(() => getCurrencySymbol(currency), [currency]);
  const shortLabel = useMemo(() => getCurrencyShortLabel(currency), [currency]);
  const textCode = useMemo(() => getCurrencyTextCode(currency), [currency]);
  const fullName = useMemo(() => getCurrencyFullName(currency, lang), [currency, lang]);
  const perKmLabel = useMemo(() => getCurrencyUnitPerKm(currency), [currency]);
  const locale = useMemo(() => getCurrencyLocale(currency), [currency]);

  /** Formats using the explicit currency if provided, otherwise the active UI language's currency */
  const format = useCallback(
    (
      amount: number | null | undefined,
      overrideCurrency?: AppCurrency | string | null,
      options?: FormatCurrencyOptions
    ) => {
      const target = overrideCurrency ? normalizeCurrency(overrideCurrency, currency) : currency;
      return formatCurrency(amount, target, options);
    },
    [currency]
  );

  /** Formats whole-unit amounts (e.g. 12.500 ₺ or €12,500) */
  const formatWhole = useCallback(
    (amount: number | null | undefined, overrideCurrency?: AppCurrency | string | null) => {
      const target = overrideCurrency ? normalizeCurrency(overrideCurrency, currency) : currency;
      return formatCurrencyWhole(amount, target);
    },
    [currency]
  );

  /** Formats ASCII-safe string for PDF outputs */
  const formatPdf = useCallback(
    (
      amount: number | null | undefined,
      overrideCurrency?: AppCurrency | string | null,
      whole = false
    ) => {
      const target = overrideCurrency ? normalizeCurrency(overrideCurrency, currency) : currency;
      return formatCurrencyPdf(amount, target, whole);
    },
    [currency]
  );

  /** Formats amount in words (e.g. "On İki Bin Beş Yüz Türk Lirası (TL)" or "Twelve Thousand Five Hundred Euro (EUR)") */
  const formatWords = useCallback(
    (amount: number | null | undefined, overrideCurrency?: AppCurrency | string | null) => {
      const target = overrideCurrency ? normalizeCurrency(overrideCurrency, currency) : currency;
      return formatAmountInWords(amount, target, lang);
    },
    [currency, lang]
  );

  return {
    lang,
    currency,
    symbol,
    shortLabel,
    textCode,
    fullName,
    perKmLabel,
    locale,
    format,
    formatWhole,
    formatPdf,
    formatWords,
  };
}
