import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DEFAULT_FALLBACK_EUR_TO_TRY,
  convertCurrencyAmount,
  formatBidAmountWithConversion,
  formatExchangeRateTr,
  getDailyExchangeRate,
  listExchangeRateLogs,
  refreshExchangeRateFromTcmb,
  resetExchangeRateToAuto,
  setManualExchangeRate,
  type CrossCurrencyBidMath,
  type ExchangeRateAuditLog,
  type ExchangeRateDoc,
} from '@/lib/exchange-rates';
import type { AppCurrency } from '@/lib/currency';

export const EXCHANGE_RATE_QUERY_KEY = ['exchange-rates', 'daily'] as const;
export const EXCHANGE_RATE_LOGS_QUERY_KEY = ['exchange-rates', 'logs'] as const;

export function useExchangeRate(options?: { loadLogs?: boolean }) {
  const queryClient = useQueryClient();

  const rateQuery = useQuery<ExchangeRateDoc>({
    queryKey: EXCHANGE_RATE_QUERY_KEY,
    queryFn: () => getDailyExchangeRate(),
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
  });

  const logsQuery = useQuery<ExchangeRateAuditLog[]>({
    queryKey: EXCHANGE_RATE_LOGS_QUERY_KEY,
    queryFn: () => listExchangeRateLogs(30),
    enabled: Boolean(options?.loadLogs),
    staleTime: 1000 * 30,
  });

  const rateDoc = rateQuery.data;
  const eurToTry = rateDoc?.eurToTry ?? DEFAULT_FALLBACK_EUR_TO_TRY;
  const usdToTry = rateDoc?.usdToTry ?? null;

  const invalidateAll = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: EXCHANGE_RATE_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: EXCHANGE_RATE_LOGS_QUERY_KEY }),
    ]);
  }, [queryClient]);

  const convert = useCallback(
    (
      amount: number,
      fromCurrency: AppCurrency | string | null | undefined,
      toCurrency: AppCurrency | string | null | undefined
    ): CrossCurrencyBidMath => convertCurrencyAmount(amount, fromCurrency, toCurrency, eurToTry),
    [eurToTry]
  );

  const syncFromTcmb = useCallback(
    async (actor: { uid: string; name: string; reason?: string }) => {
      const result = await refreshExchangeRateFromTcmb(actor);
      await invalidateAll();
      return result;
    },
    [invalidateAll]
  );

  const applyManualRate = useCallback(
    async (params: {
      eurToTry: number;
      usdToTry?: number | null;
      actor: { uid: string; name: string };
      reason?: string;
    }) => {
      const updated = await setManualExchangeRate(params);
      await invalidateAll();
      return updated;
    },
    [invalidateAll]
  );

  const switchToAuto = useCallback(
    async (actor: { uid: string; name: string }) => {
      const result = await resetExchangeRateToAuto(actor);
      await invalidateAll();
      return result;
    },
    [invalidateAll]
  );

  return {
    rateDoc,
    eurToTry,
    usdToTry,
    formattedRate: formatExchangeRateTr(eurToTry),
    isLoading: rateQuery.isLoading,
    isFetching: rateQuery.isFetching,
    logs: logsQuery.data ?? [],
    logsLoading: logsQuery.isLoading,
    convert,
    formatBidWithConversion: formatBidAmountWithConversion,
    syncFromTcmb,
    applyManualRate,
    switchToAuto,
    refetch: invalidateAll,
  };
}
