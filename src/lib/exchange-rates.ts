import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { formatCurrency, normalizeCurrency, type AppCurrency } from './currency';
import { getStoredDemoSession } from './demo-session';
import {
  getFirebaseAuthOrNull,
  getFirestoreDbOrNull,
  isFirebaseConfigured,
} from './firebase';

function isDemoSandboxActive(): boolean {
  return Boolean(getStoredDemoSession());
}

export type ExchangeRateSource = 'TCMB_AUTO' | 'ADMIN_MANUAL';

export interface ExchangeRateDoc {
  eurToTry: number;
  usdToTry: number | null;
  source: ExchangeRateSource;
  isManualOverride: boolean;
  tcmbBulletinDate: string;
  updatedAt: string;
  updatedBy: string;
  updatedByName?: string;
}

export interface ExchangeRateAuditLog {
  id: string;
  previousRate: number;
  newRate: number;
  previousSource: ExchangeRateSource;
  newSource: ExchangeRateSource;
  tcmbBulletinDate: string;
  changedByUid: string;
  changedByName: string;
  reason?: string;
  createdAt: string;
}

export interface CrossCurrencyBidMath {
  amount: number;
  currency: AppCurrency;
  targetCurrency: AppCurrency;
  exchangeRate: number;
  convertedAmount: number;
}

export const DEFAULT_FALLBACK_EUR_TO_TRY = 38.45;
export const DEFAULT_FALLBACK_USD_TO_TRY = 35.8;

const DEMO_RATE_STORAGE_KEY = 'yukdeposu_demo_exchange_rate_v1';
const DEMO_RATE_LOGS_STORAGE_KEY = 'yukdeposu_demo_exchange_rate_logs_v1';
const LIVE_RATE_CACHE_KEY = 'yukdeposu_cached_exchange_rate_v1';

let inFlightAutoSync: Promise<ExchangeRateDoc> | null = null;
let lastAutoSyncAttemptAt = 0;

export function roundRate4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

export function roundMoney2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function isValidEurToTryRate(rate: unknown): rate is number {
  return typeof rate === 'number' && Number.isFinite(rate) && rate > 1 && rate < 10000;
}

export function getTurkeyDateKey(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Istanbul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatExchangeRateTr(rate: number): string {
  const safe = isValidEurToTryRate(rate) ? rate : DEFAULT_FALLBACK_EUR_TO_TRY;
  return new Intl.NumberFormat('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(safe);
}

/**
 * Converts a monetary amount between TRY and EUR using the active EUR->TRY exchange rate.
 * - Same currency: exchangeRate = 1, convertedAmount = amount
 * - EUR -> TRY: convertedAmount = round2(amount * eurToTry)
 * - TRY -> EUR: convertedAmount = round2(amount / eurToTry)
 */
export function convertCurrencyAmount(
  amount: number,
  fromCurrency: AppCurrency | string | null | undefined,
  toCurrency: AppCurrency | string | null | undefined,
  eurToTry: number
): CrossCurrencyBidMath {
  const safeAmount = Number.isFinite(amount) && amount > 0 ? roundMoney2(amount) : 0;
  const from = normalizeCurrency(fromCurrency);
  const to = normalizeCurrency(toCurrency);
  const safeRate = isValidEurToTryRate(eurToTry) ? roundRate4(eurToTry) : DEFAULT_FALLBACK_EUR_TO_TRY;

  if (from === to) {
    return {
      amount: safeAmount,
      currency: from,
      targetCurrency: to,
      exchangeRate: 1,
      convertedAmount: safeAmount,
    };
  }

  const converted =
    from === 'EUR' && to === 'TRY'
      ? roundMoney2(safeAmount * safeRate)
      : roundMoney2(safeAmount / safeRate);

  return {
    amount: safeAmount,
    currency: from,
    targetCurrency: to,
    exchangeRate: safeRate,
    convertedAmount: converted,
  };
}

/**
 * Formats a bid amount with its cross-currency equivalent in parentheses when currencies differ.
 * Example: "38.450,00 ₺ (≈ €1,000.00)" or "€1,000.00 (≈ 38.450,00 ₺)"
 */
export function formatBidAmountWithConversion(
  amount: number,
  currency?: AppCurrency | string | null,
  convertedAmount?: number | null,
  targetCurrency?: AppCurrency | string | null
): {
  primary: string;
  secondary: string | null;
  combined: string;
  isCrossCurrency: boolean;
} {
  const bidCur = normalizeCurrency(currency);
  const targetCur = targetCurrency ? normalizeCurrency(targetCurrency) : bidCur;
  const primary = formatCurrency(amount, bidCur);

  if (
    bidCur !== targetCur &&
    typeof convertedAmount === 'number' &&
    Number.isFinite(convertedAmount) &&
    convertedAmount > 0
  ) {
    const secondary = formatCurrency(convertedAmount, targetCur);
    return {
      primary,
      secondary,
      combined: `${primary} (≈ ${secondary})`,
      isCrossCurrency: true,
    };
  }

  return {
    primary,
    secondary: null,
    combined: primary,
    isCrossCurrency: false,
  };
}

function toIsoStringSafe(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  return new Date().toISOString();
}

function buildFallbackRateDoc(): ExchangeRateDoc {
  const cached = readLocalCachedRate();
  if (cached) return cached;
  return {
    eurToTry: DEFAULT_FALLBACK_EUR_TO_TRY,
    usdToTry: DEFAULT_FALLBACK_USD_TO_TRY,
    source: 'TCMB_AUTO',
    isManualOverride: false,
    tcmbBulletinDate: new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul' }).format(new Date()),
    updatedAt: new Date().toISOString(),
    updatedBy: 'SYSTEM_FALLBACK',
    updatedByName: 'Sistem Önbellek',
  };
}

function readLocalCachedRate(): ExchangeRateDoc | null {
  if (typeof window === 'undefined') return null;
  try {
    const key = isDemoSandboxActive() ? DEMO_RATE_STORAGE_KEY : LIVE_RATE_CACHE_KEY;
    const raw = (isDemoSandboxActive() ? window.sessionStorage : window.localStorage).getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ExchangeRateDoc>;
    if (!isValidEurToTryRate(parsed.eurToTry)) return null;
    return {
      eurToTry: roundRate4(parsed.eurToTry),
      usdToTry: isValidEurToTryRate(parsed.usdToTry) ? roundRate4(parsed.usdToTry) : DEFAULT_FALLBACK_USD_TO_TRY,
      source: parsed.source === 'ADMIN_MANUAL' ? 'ADMIN_MANUAL' : 'TCMB_AUTO',
      isManualOverride: Boolean(parsed.isManualOverride || parsed.source === 'ADMIN_MANUAL'),
      tcmbBulletinDate: typeof parsed.tcmbBulletinDate === 'string' && parsed.tcmbBulletinDate ? parsed.tcmbBulletinDate : getTurkeyDateKey(),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : 'SYSTEM_TCMB',
      updatedByName: typeof parsed.updatedByName === 'string' ? parsed.updatedByName : undefined,
    };
  } catch {
    return null;
  }
}

function writeLocalCachedRate(rateDoc: ExchangeRateDoc): void {
  if (typeof window === 'undefined') return;
  try {
    const key = isDemoSandboxActive() ? DEMO_RATE_STORAGE_KEY : LIVE_RATE_CACHE_KEY;
    const storage = isDemoSandboxActive() ? window.sessionStorage : window.localStorage;
    storage.setItem(key, JSON.stringify(rateDoc));
  } catch {
    // Ignore storage quota errors
  }
}

function readDemoLogs(): ExchangeRateAuditLog[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(DEMO_RATE_LOGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ExchangeRateAuditLog[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function appendDemoLog(log: Omit<ExchangeRateAuditLog, 'id' | 'createdAt'>): ExchangeRateAuditLog {
  const entry: ExchangeRateAuditLog = {
    ...log,
    id: `demo-fx-log-${Date.now()}`,
    createdAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    try {
      const existing = readDemoLogs();
      window.sessionStorage.setItem(
        DEMO_RATE_LOGS_STORAGE_KEY,
        JSON.stringify([entry, ...existing].slice(0, 40))
      );
    } catch {
      // Ignore storage errors
    }
  }
  return entry;
}

interface TcmbEndpointResponse {
  ok: boolean;
  unavailable?: boolean;
  eurToTry?: number;
  usdToTry?: number | null;
  tcmbBulletinDate?: string;
  fetchedAt?: string;
  error?: string;
}

export async function fetchTcmbLiveRate(force = false): Promise<TcmbEndpointResponse> {
  try {
    const res = await fetch(`/api/exchange-rates/tcmb${force ? '?force=1' : ''}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { ok: false, unavailable: true, error: `HTTP ${res.status}` };
    }
    return (await res.json()) as TcmbEndpointResponse;
  } catch {
    return {
      ok: false,
      unavailable: true,
      error: 'TCMB kur servisine ulaşılamadı.',
    };
  }
}

function isUpdatedTodayTr(updatedAtIso: string): boolean {
  const parsed = new Date(updatedAtIso);
  if (Number.isNaN(parsed.getTime())) return false;
  return getTurkeyDateKey(parsed) === getTurkeyDateKey(new Date());
}

/**
 * Returns the active daily exchange rate from Firestore `exchange_rates/daily` (or Demo Sandbox).
 * Automatically syncs with TCMB once per Turkey calendar day if not manually locked by Admin.
 * Never throws on TCMB unavailability (weekends/holidays/timeouts) — falls back cleanly to last valid rate.
 */
export async function getDailyExchangeRate(options?: { skipAutoSync?: boolean }): Promise<ExchangeRateDoc> {
  const db = getFirestoreDbOrNull();
  const auth = getFirebaseAuthOrNull();
  if (isDemoSandboxActive() || !isFirebaseConfigured() || !db) {
    const cached = readLocalCachedRate();
    if (cached && (cached.isManualOverride || isUpdatedTodayTr(cached.updatedAt) || options?.skipAutoSync)) {
      return cached;
    }
    const tcmb = await fetchTcmbLiveRate(false);
    if (tcmb.ok && isValidEurToTryRate(tcmb.eurToTry)) {
      const fresh: ExchangeRateDoc = {
        eurToTry: roundRate4(tcmb.eurToTry),
        usdToTry: isValidEurToTryRate(tcmb.usdToTry) ? roundRate4(tcmb.usdToTry) : cached?.usdToTry ?? DEFAULT_FALLBACK_USD_TO_TRY,
        source: 'TCMB_AUTO',
        isManualOverride: false,
        tcmbBulletinDate: tcmb.tcmbBulletinDate || getTurkeyDateKey(),
        updatedAt: tcmb.fetchedAt || new Date().toISOString(),
        updatedBy: 'SYSTEM_TCMB',
        updatedByName: 'TCMB Otomatik',
      };
      writeLocalCachedRate(fresh);
      return fresh;
    }
    const fallback = cached ?? buildFallbackRateDoc();
    writeLocalCachedRate(fallback);
    return fallback;
  }

  let currentDoc: ExchangeRateDoc | null = null;
  try {
    const snap = await getDoc(doc(db, 'exchange_rates', 'daily'));
    if (snap.exists()) {
      const d = snap.data() as Record<string, unknown>;
      if (isValidEurToTryRate(d.eurToTry)) {
        const source: ExchangeRateSource = d.source === 'ADMIN_MANUAL' ? 'ADMIN_MANUAL' : 'TCMB_AUTO';
        currentDoc = {
          eurToTry: roundRate4(d.eurToTry),
          usdToTry: isValidEurToTryRate(d.usdToTry) ? roundRate4(d.usdToTry) : null,
          source,
          isManualOverride: Boolean(d.isManualOverride ?? source === 'ADMIN_MANUAL'),
          tcmbBulletinDate: typeof d.tcmbBulletinDate === 'string' ? d.tcmbBulletinDate : getTurkeyDateKey(),
          updatedAt: toIsoStringSafe(d.updatedAt),
          updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : 'SYSTEM_TCMB',
          updatedByName: typeof d.updatedByName === 'string' ? d.updatedByName : undefined,
        };
        writeLocalCachedRate(currentDoc);
      }
    }
  } catch {
    // Fall back to local cache / TCMB fetch below
  }

  // If doc exists and either manually locked OR already updated today, return immediately
  if (currentDoc && (currentDoc.isManualOverride || isUpdatedTodayTr(currentDoc.updatedAt) || options?.skipAutoSync)) {
    return currentDoc;
  }

  // Avoid storming TCMB on concurrent calls or rapid retries within 60s
  if (inFlightAutoSync) {
    return inFlightAutoSync;
  }
  if (currentDoc && Date.now() - lastAutoSyncAttemptAt < 60_000) {
    return currentDoc;
  }

  lastAutoSyncAttemptAt = Date.now();
  inFlightAutoSync = (async () => {
    try {
      const tcmb = await fetchTcmbLiveRate(false);
      if (!tcmb.ok || !isValidEurToTryRate(tcmb.eurToTry)) {
        return currentDoc ?? buildFallbackRateDoc();
      }

      const fresh: ExchangeRateDoc = {
        eurToTry: roundRate4(tcmb.eurToTry),
        usdToTry: isValidEurToTryRate(tcmb.usdToTry) ? roundRate4(tcmb.usdToTry) : currentDoc?.usdToTry ?? null,
        source: 'TCMB_AUTO',
        isManualOverride: false,
        tcmbBulletinDate: tcmb.tcmbBulletinDate || getTurkeyDateKey(),
        updatedAt: tcmb.fetchedAt || new Date().toISOString(),
        updatedBy: auth?.currentUser?.uid || 'SYSTEM_TCMB',
        updatedByName: 'TCMB Otomatik',
      };
      writeLocalCachedRate(fresh);

      // Persist to Firestore if authenticated and not manually locked
      if (db && auth?.currentUser) {
        try {
          await setDoc(
            doc(db, 'exchange_rates', 'daily'),
            {
              eurToTry: fresh.eurToTry,
              usdToTry: fresh.usdToTry,
              source: 'TCMB_AUTO',
              isManualOverride: false,
              tcmbBulletinDate: fresh.tcmbBulletinDate,
              updatedAt: serverTimestamp(),
              updatedBy: 'SYSTEM_TCMB',
              updatedByName: 'TCMB Otomatik',
            },
            { merge: true }
          );
        } catch {
          // Silently keep fetched rate in memory/cache if security rule rejected concurrent lock
        }
      }

      return fresh;
    } finally {
      inFlightAutoSync = null;
    }
  })();

  return inFlightAutoSync;
}

export async function refreshExchangeRateFromTcmb(actor: {
  uid: string;
  name: string;
  reason?: string;
}): Promise<{ ok: boolean; rateDoc: ExchangeRateDoc; message: string }> {
  const prev = await getDailyExchangeRate({ skipAutoSync: true });
  const tcmb = await fetchTcmbLiveRate(true);

  if (!tcmb.ok || !isValidEurToTryRate(tcmb.eurToTry)) {
    return {
      ok: false,
      rateDoc: prev,
      message:
        tcmb.error ||
        'TCMB servisine şu an erişilemiyor (hafta sonu/resmi tatil olabilir). Mevcut son geçerli kur korundu.',
    };
  }

  const fresh: ExchangeRateDoc = {
    eurToTry: roundRate4(tcmb.eurToTry),
    usdToTry: isValidEurToTryRate(tcmb.usdToTry) ? roundRate4(tcmb.usdToTry) : prev.usdToTry,
    source: 'TCMB_AUTO',
    isManualOverride: false,
    tcmbBulletinDate: tcmb.tcmbBulletinDate || getTurkeyDateKey(),
    updatedAt: new Date().toISOString(),
    updatedBy: actor.uid || 'SYSTEM_TCMB',
    updatedByName: actor.name || 'Yönetici (TCMB Güncelleme)',
  };

  writeLocalCachedRate(fresh);

  const db = getFirestoreDbOrNull();
  if (isDemoSandboxActive() || !isFirebaseConfigured() || !db) {
    appendDemoLog({
      previousRate: prev.eurToTry,
      newRate: fresh.eurToTry,
      previousSource: prev.source,
      newSource: 'TCMB_AUTO',
      tcmbBulletinDate: fresh.tcmbBulletinDate,
      changedByUid: actor.uid,
      changedByName: actor.name,
      reason: actor.reason || 'TCMB güncel bülteninden manuel yenileme',
    });
    return {
      ok: true,
      rateDoc: fresh,
      message: `TCMB bülteni (${fresh.tcmbBulletinDate}) başarıyla uygulandı: 1 € = ${formatExchangeRateTr(fresh.eurToTry)} ₺`,
    };
  }

  await setDoc(doc(db, 'exchange_rates', 'daily'), {
    eurToTry: fresh.eurToTry,
    usdToTry: fresh.usdToTry,
    source: 'TCMB_AUTO',
    isManualOverride: false,
    tcmbBulletinDate: fresh.tcmbBulletinDate,
    updatedAt: serverTimestamp(),
    updatedBy: actor.uid,
    updatedByName: actor.name,
  });

  await addDoc(collection(db, 'exchange_rate_logs'), {
    previousRate: prev.eurToTry,
    newRate: fresh.eurToTry,
    previousSource: prev.source,
    newSource: 'TCMB_AUTO',
    tcmbBulletinDate: fresh.tcmbBulletinDate,
    changedByUid: actor.uid,
    changedByName: actor.name,
    reason: actor.reason || 'TCMB güncel bülteninden senkronize edildi',
    createdAt: serverTimestamp(),
  });

  return {
    ok: true,
    rateDoc: fresh,
    message: `TCMB bülteni (${fresh.tcmbBulletinDate}) başarıyla uygulandı: 1 € = ${formatExchangeRateTr(fresh.eurToTry)} ₺`,
  };
}

export async function setManualExchangeRate(params: {
  eurToTry: number;
  usdToTry?: number | null;
  actor: { uid: string; name: string };
  reason?: string;
}): Promise<ExchangeRateDoc> {
  if (!isValidEurToTryRate(params.eurToTry)) {
    throw new Error('Lütfen 1 ile 10.000 arasında geçerli bir EUR/TRY kuru girin.');
  }
  const prev = await getDailyExchangeRate({ skipAutoSync: true });
  const nextRate = roundRate4(params.eurToTry);
  const nextUsd = isValidEurToTryRate(params.usdToTry) ? roundRate4(params.usdToTry) : prev.usdToTry;

  const updated: ExchangeRateDoc = {
    eurToTry: nextRate,
    usdToTry: nextUsd,
    source: 'ADMIN_MANUAL',
    isManualOverride: true,
    tcmbBulletinDate: prev.tcmbBulletinDate || getTurkeyDateKey(),
    updatedAt: new Date().toISOString(),
    updatedBy: params.actor.uid,
    updatedByName: params.actor.name,
  };

  writeLocalCachedRate(updated);

  const db = getFirestoreDbOrNull();
  if (isDemoSandboxActive() || !isFirebaseConfigured() || !db) {
    appendDemoLog({
      previousRate: prev.eurToTry,
      newRate: nextRate,
      previousSource: prev.source,
      newSource: 'ADMIN_MANUAL',
      tcmbBulletinDate: updated.tcmbBulletinDate,
      changedByUid: params.actor.uid,
      changedByName: params.actor.name,
      reason: params.reason || 'Admin manuel kur kilidi uygulandı',
    });
    return updated;
  }

  await setDoc(doc(db, 'exchange_rates', 'daily'), {
    eurToTry: nextRate,
    usdToTry: nextUsd,
    source: 'ADMIN_MANUAL',
    isManualOverride: true,
    tcmbBulletinDate: updated.tcmbBulletinDate,
    updatedAt: serverTimestamp(),
    updatedBy: params.actor.uid,
    updatedByName: params.actor.name,
  });

  await addDoc(collection(db, 'exchange_rate_logs'), {
    previousRate: prev.eurToTry,
    newRate: nextRate,
    previousSource: prev.source,
    newSource: 'ADMIN_MANUAL',
    tcmbBulletinDate: updated.tcmbBulletinDate,
    changedByUid: params.actor.uid,
    changedByName: params.actor.name,
    reason: params.reason || 'Admin tarafından manuel kur belirlendi',
    createdAt: serverTimestamp(),
  });

  return updated;
}

export async function resetExchangeRateToAuto(actor: {
  uid: string;
  name: string;
}): Promise<{ ok: boolean; rateDoc: ExchangeRateDoc; message: string }> {
  const res = await refreshExchangeRateFromTcmb({
    uid: actor.uid,
    name: actor.name,
    reason: 'Manuel kur kilidi kaldırıldı, otomatik TCMB moduna dönüldü',
  });
  if (res.ok) return res;

  // Even if TCMB is unreachable right now (e.g. weekend), unlock manual override flag so next weekday auto-syncs
  const prev = res.rateDoc;
  const unlocked: ExchangeRateDoc = {
    ...prev,
    source: 'TCMB_AUTO',
    isManualOverride: false,
    updatedAt: new Date().toISOString(),
    updatedBy: actor.uid,
    updatedByName: actor.name,
  };
  writeLocalCachedRate(unlocked);

  const db = getFirestoreDbOrNull();
  if (!isDemoSandboxActive() && isFirebaseConfigured() && db) {
    await setDoc(
      doc(db, 'exchange_rates', 'daily'),
      {
        eurToTry: unlocked.eurToTry,
        usdToTry: unlocked.usdToTry,
        source: 'TCMB_AUTO',
        isManualOverride: false,
        tcmbBulletinDate: unlocked.tcmbBulletinDate,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
        updatedByName: actor.name,
      },
      { merge: true }
    );
    await addDoc(collection(db, 'exchange_rate_logs'), {
      previousRate: prev.eurToTry,
      newRate: unlocked.eurToTry,
      previousSource: prev.source,
      newSource: 'TCMB_AUTO',
      tcmbBulletinDate: unlocked.tcmbBulletinDate,
      changedByUid: actor.uid,
      changedByName: actor.name,
      reason: 'Otomatik TCMB moduna dönüldü (TCMB erişilemediği için son geçerli kur korundu)',
      createdAt: serverTimestamp(),
    });
  } else {
    appendDemoLog({
      previousRate: prev.eurToTry,
      newRate: unlocked.eurToTry,
      previousSource: prev.source,
      newSource: 'TCMB_AUTO',
      tcmbBulletinDate: unlocked.tcmbBulletinDate,
      changedByUid: actor.uid,
      changedByName: actor.name,
      reason: 'Otomatik TCMB moduna dönüldü',
    });
  }

  return {
    ok: true,
    rateDoc: unlocked,
    message: 'Manuel kilit kaldırıldı ve otomatik TCMB modu açıldı (mevcut son geçerli kur korundu).',
  };
}

export async function listExchangeRateLogs(maxRows = 25): Promise<ExchangeRateAuditLog[]> {
  const db = getFirestoreDbOrNull();
  if (isDemoSandboxActive() || !isFirebaseConfigured() || !db) {
    return readDemoLogs().slice(0, maxRows);
  }
  try {
    const snap = await getDocs(
      query(collection(db, 'exchange_rate_logs'), orderBy('createdAt', 'desc'), limit(maxRows))
    );
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        previousRate: Number(data.previousRate ?? 0),
        newRate: Number(data.newRate ?? 0),
        previousSource: data.previousSource === 'ADMIN_MANUAL' ? 'ADMIN_MANUAL' : 'TCMB_AUTO',
        newSource: data.newSource === 'ADMIN_MANUAL' ? 'ADMIN_MANUAL' : 'TCMB_AUTO',
        tcmbBulletinDate: typeof data.tcmbBulletinDate === 'string' ? data.tcmbBulletinDate : '',
        changedByUid: typeof data.changedByUid === 'string' ? data.changedByUid : '',
        changedByName: typeof data.changedByName === 'string' ? data.changedByName : 'Sistem',
        reason: typeof data.reason === 'string' ? data.reason : undefined,
        createdAt: toIsoStringSafe(data.createdAt),
      };
    });
  } catch {
    return [];
  }
}
