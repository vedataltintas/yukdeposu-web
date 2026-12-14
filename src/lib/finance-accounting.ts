/**
 * Yük Deposu — Kurumsal Finans Kartları, Yol Masrafları, Kar/Zarar (P&L) Motoru
 * ve Muhasebe Dışa Aktarım (Excel .xlsx / CSV / PDF) Kütüphanesi
 */

import { jsPDF } from 'jspdf';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { getFirebaseStorageOrNull } from '@/lib/firebase';
import {
  formatCurrency,
  formatCurrencyPdf,
  getActiveCurrency,
  getCurrencyLocale,
  getCurrencyTextCode,
  getCurrencyUnitPerKm,
  normalizeCurrency,
  type AppCurrency,
} from '@/lib/currency';
import {
  DEFAULT_FALLBACK_EUR_TO_TRY,
  convertCurrencyAmount,
} from '@/lib/exchange-rates';

export type FinanceCardType = 'COMPANY_MASTER' | 'VEHICLE' | 'DRIVER' | 'SOLO_DRIVER';
export type FinanceTransactionType = 'INCOME' | 'EXPENSE' | 'ADVANCE';
export type FinanceTransactionSource =
  | 'PLATFORM_SETTLEMENT'
  | 'EXTERNAL_FREIGHT'
  | 'MANUAL_ENTRY';
export type FinanceTransactionStatus = 'APPROVED' | 'PENDING_APPROVAL';
export type VatRate = 0 | 10 | 20;

export type PnlDatePreset =
  | 'this_month'
  | 'last_month'
  | 'last_3_months'
  | 'this_year'
  | 'all'
  | 'custom';

export interface FinanceCard {
  cardId: string;
  ownerId: string;
  parentCardId: string | null;
  cardType: FinanceCardType;
  title: string;
  plateNumber: string | null;
  driverId: string | null;
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  currency?: AppCurrency;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceTransaction {
  txId: string;
  ownerId: string;
  cardId: string;
  vehicleCardId: string | null;
  driverCardId: string | null;
  shipmentId: string | null;
  type: FinanceTransactionType;
  source: FinanceTransactionSource;
  category: string;
  amount: number;
  currency?: AppCurrency;
  vatRate: VatRate;
  vatAmount: number;
  netAmount: number;
  transactionDate: string;
  odometerKm: number | null;
  receiptUrl: string | null;
  status: FinanceTransactionStatus;
  description: string;
  submittedByUid: string | null;
  submittedByName: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceDashboardResponse {
  mode: 'company' | 'solo' | 'company_driver';
  ownerId: string;
  ownerName: string;
  companyName: string | null;
  masterCard: FinanceCard | null;
  cards: FinanceCard[];
  vehicleCards: FinanceCard[];
  driverCards: FinanceCard[];
  transactions: FinanceTransaction[];
  pendingApprovals: FinanceTransaction[];
  syncedSettlementCount: number;
  linkedDriverCardId: string | null;
}

// ---------------------------------------------------------------------------
// Kategoriler (Muhasebe Standartlarına Uygun)
// ---------------------------------------------------------------------------

export const INCOME_CATEGORIES = [
  'Platform İhale Geliri (Net)',
  'Harici Yük/Navlun Geliri',
  'Diğer Gelirler',
] as const;

export const COGS_CATEGORIES = [
  'Akaryakıt (Motorin/Benzin)',
  'HGS / OGS / Köprü / Otoyol',
  'Sürücü Harcırah & Yemek',
  'Yükleme / Boşaltma (Hammaliye)',
  'Trafik Cezası',
] as const;

export const VEHICLE_OPEX_CATEGORIES = [
  'Periyodik Bakım & Tamir',
  'Lastik & Yedek Parça',
  'Kasko / Trafik Sigortası / MTV',
  'Araç Muayene',
] as const;

export const GENERAL_OPEX_CATEGORIES = [
  'Sürücü Maaş & Prim',
  'SGK / Bağ-Kur',
  'Ofis / Kira / Muhasebe',
  'Vergi / KDV / Stopaj',
  'Diğer Giderler',
] as const;

export const ADVANCE_CATEGORIES = [
  'Yol Avansı',
  'Sürücü Harcırah Avansı',
  'Diğer Avanslar',
] as const;

export const ALL_EXPENSE_CATEGORIES = [
  ...COGS_CATEGORIES,
  ...VEHICLE_OPEX_CATEGORIES,
  ...GENERAL_OPEX_CATEGORIES,
] as const;

export const ROAD_DRIVER_EXPENSE_CATEGORIES = [
  ...COGS_CATEGORIES,
  'Periyodik Bakım & Tamir',
  'Lastik & Yedek Parça',
  'Diğer Giderler',
] as const;

// ---------------------------------------------------------------------------
// Sayısal / KDV Yardımcıları
// ---------------------------------------------------------------------------

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatCurrencyTry(value: number, currency?: AppCurrency | string | null): string {
  return formatCurrency(value, currency);
}

export function formatCompactNumber(value: number, currency?: AppCurrency | string | null): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat(getCurrencyLocale(currency), {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function calculateVatBreakdown(
  grossAmount: number,
  vatRate: VatRate
): { amount: number; vatRate: VatRate; vatAmount: number; netAmount: number } {
  const amount = round2(Math.max(0, Number(grossAmount) || 0));
  const normalizedRate: VatRate = vatRate === 10 ? 10 : vatRate === 20 ? 20 : 0;
  if (normalizedRate === 0) {
    return { amount, vatRate: 0, vatAmount: 0, netAmount: amount };
  }
  const netAmount = round2(amount / (1 + normalizedRate / 100));
  const vatAmount = round2(amount - netAmount);
  return { amount, vatRate: normalizedRate, vatAmount, netAmount };
}

// ---------------------------------------------------------------------------
// Tarih Aralığı Çözümleyici
// ---------------------------------------------------------------------------

export interface ResolvedDateRange {
  fromDate: Date | null;
  toDate: Date | null;
  label: string;
}

export function resolvePnlDateRange(
  preset: PnlDatePreset,
  customFrom?: string,
  customTo?: string
): ResolvedDateRange {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();

  switch (preset) {
    case 'this_month': {
      const from = new Date(y, m, 1, 0, 0, 0, 0);
      const to = new Date(y, m + 1, 0, 23, 59, 59, 999);
      return {
        fromDate: from,
        toDate: to,
        label: `Bu Ay (${from.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })})`,
      };
    }
    case 'last_month': {
      const from = new Date(y, m - 1, 1, 0, 0, 0, 0);
      const to = new Date(y, m, 0, 23, 59, 59, 999);
      return {
        fromDate: from,
        toDate: to,
        label: `Geçen Ay (${from.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })})`,
      };
    }
    case 'last_3_months': {
      const from = new Date(y, m - 2, 1, 0, 0, 0, 0);
      const to = new Date(y, m + 1, 0, 23, 59, 59, 999);
      return {
        fromDate: from,
        toDate: to,
        label: `Son 3 Ay (${from.toLocaleDateString('tr-TR')} - ${to.toLocaleDateString('tr-TR')})`,
      };
    }
    case 'this_year': {
      const from = new Date(y, 0, 1, 0, 0, 0, 0);
      const to = new Date(y, 11, 31, 23, 59, 59, 999);
      return {
        fromDate: from,
        toDate: to,
        label: `Bu Yıl (${y})`,
      };
    }
    case 'custom': {
      const from = customFrom ? new Date(`${customFrom}T00:00:00`) : null;
      const to = customTo ? new Date(`${customTo}T23:59:59.999`) : null;
      const validFrom = from && !Number.isNaN(from.getTime()) ? from : null;
      const validTo = to && !Number.isNaN(to.getTime()) ? to : null;
      return {
        fromDate: validFrom,
        toDate: validTo,
        label: `${validFrom ? validFrom.toLocaleDateString('tr-TR') : 'Başlangıç'} - ${
          validTo ? validTo.toLocaleDateString('tr-TR') : 'Bugün'
        }`,
      };
    }
    case 'all':
    default:
      return {
        fromDate: null,
        toDate: null,
        label: 'Tüm Dönemler',
      };
  }
}

// ---------------------------------------------------------------------------
// Kar / Zarar (P&L) Hesaplama Motoru
// ---------------------------------------------------------------------------

export interface PnlReport {
  periodLabel: string;
  scopeLabel: string;
  currency: AppCurrency;
  hasMixedCurrencies: boolean;
  transactionCount: number;
  // 1. BRÜT GELİRLER (Ciro)
  platformIncome: number;
  externalIncome: number;
  otherIncome: number;
  totalGrossIncome: number; // A

  // 2. DOĞRUDAN SEFER / YOL MALİYETLERİ (COGS)
  fuelCost: number;
  tollsCost: number;
  driverAllowanceCost: number;
  handlingAndFinesCost: number;
  totalCogs: number;
  grossOperatingProfit: number; // B = A - COGS
  grossMarginPct: number;

  // 3. İŞLETME VE GENEL YÖNETİM GİDERLERİ (OPEX)
  vehicleMaintenanceAndInsuranceCost: number;
  personnelAndSocialSecurityCost: number;
  officeAndGeneralCost: number;
  totalOpex: number;
  ebitda: number; // C = B - OPEX

  // 4. VERGİ VE NET DÖNEM KARI / ZARARI
  outputVat: number; // Hesaplanan KDV (Gelirlerden)
  inputVat: number; // İndirilecek KDV (Giderlerden)
  netVatPayable: number; // >0 Ödenecek KDV, <0 Devreden KDV
  taxAndWithholdingCost: number; // Vergi / KDV / Stopaj
  totalExpenses: number; // COGS + OPEX + Tax
  netPeriodProfit: number; // D = C - Tax
  netMarginPct: number;

  // Ek izleme metrikleri
  totalAdvancesGiven: number;

  // Grafik verileri
  summaryBars: Array<{ name: string; tutar: number; fill: string }>;
  expenseDistribution: Array<{ name: string; tutar: number; payPct: number }>;
}

export function filterFinanceTransactions(
  transactions: FinanceTransaction[],
  options: {
    fromDate?: Date | null;
    toDate?: Date | null;
    vehicleCardId?: string | null;
    driverCardId?: string | null;
    onlyApproved?: boolean;
  }
): FinanceTransaction[] {
  return transactions.filter((tx) => {
    if (options.onlyApproved && tx.status !== 'APPROVED') return false;
    if (options.vehicleCardId) {
      const matchesVehicle =
        tx.vehicleCardId === options.vehicleCardId || tx.cardId === options.vehicleCardId;
      if (!matchesVehicle) return false;
    }
    if (options.driverCardId) {
      const matchesDriver =
        tx.driverCardId === options.driverCardId || tx.cardId === options.driverCardId;
      if (!matchesDriver) return false;
    }
    const txTime = new Date(tx.transactionDate || tx.createdAt).getTime();
    if (options.fromDate && Number.isFinite(txTime) && txTime < options.fromDate.getTime()) {
      return false;
    }
    if (options.toDate && Number.isFinite(txTime) && txTime > options.toDate.getTime()) {
      return false;
    }
    return true;
  });
}

export function computeProfitAndLoss(
  transactions: FinanceTransaction[],
  options: {
    fromDate?: Date | null;
    toDate?: Date | null;
    vehicleCardId?: string | null;
    periodLabel?: string;
    scopeLabel?: string;
    targetCurrency?: AppCurrency;
    eurToTry?: number;
  } = {}
): PnlReport {
  const targetCurrency: AppCurrency = options.targetCurrency ?? getActiveCurrency();
  const safeRate =
    typeof options.eurToTry === 'number' && Number.isFinite(options.eurToTry) && options.eurToTry > 1
      ? options.eurToTry
      : DEFAULT_FALLBACK_EUR_TO_TRY;

  const approved = filterFinanceTransactions(transactions, {
    fromDate: options.fromDate,
    toDate: options.toDate,
    vehicleCardId: options.vehicleCardId,
    onlyApproved: true,
  });

  const seenCurrencies = new Set<AppCurrency>();
  for (const tx of approved) {
    seenCurrencies.add(normalizeCurrency(tx.currency, 'TRY'));
  }
  const hasMixedCurrencies = seenCurrencies.size > 1 || (seenCurrencies.size === 1 && !seenCurrencies.has(targetCurrency));

  let platformIncome = 0;
  let externalIncome = 0;
  let otherIncome = 0;

  let fuelCost = 0;
  let tollsCost = 0;
  let driverAllowanceCost = 0;
  let handlingAndFinesCost = 0;

  let vehicleMaintenanceAndInsuranceCost = 0;
  let personnelAndSocialSecurityCost = 0;
  let officeAndGeneralCost = 0;
  let taxAndWithholdingCost = 0;

  let outputVat = 0;
  let inputVat = 0;
  let totalAdvancesGiven = 0;

  for (const tx of approved) {
    const txCur = normalizeCurrency(tx.currency, 'TRY');
    const rawAmt = Number(tx.amount) || 0;
    const rawVat = Number(tx.vatAmount) || 0;
    const amt =
      txCur === targetCurrency
        ? rawAmt
        : convertCurrencyAmount(rawAmt, txCur, targetCurrency, safeRate).convertedAmount;
    const vat =
      txCur === targetCurrency
        ? rawVat
        : convertCurrencyAmount(rawVat, txCur, targetCurrency, safeRate).convertedAmount;

    if (tx.type === 'INCOME') {
      outputVat += vat;
      if (
        tx.source === 'PLATFORM_SETTLEMENT' ||
        tx.category === 'Platform İhale Geliri (Net)'
      ) {
        platformIncome += amt;
      } else if (
        tx.source === 'EXTERNAL_FREIGHT' ||
        tx.category === 'Harici Yük/Navlun Geliri'
      ) {
        externalIncome += amt;
      } else {
        otherIncome += amt;
      }
      continue;
    }

    if (tx.type === 'ADVANCE') {
      totalAdvancesGiven += amt;
      continue;
    }

    // EXPENSE
    inputVat += vat;
    switch (tx.category) {
      case 'Akaryakıt (Motorin/Benzin)':
        fuelCost += amt;
        break;
      case 'HGS / OGS / Köprü / Otoyol':
        tollsCost += amt;
        break;
      case 'Sürücü Harcırah & Yemek':
        driverAllowanceCost += amt;
        break;
      case 'Yükleme / Boşaltma (Hammaliye)':
      case 'Trafik Cezası':
        handlingAndFinesCost += amt;
        break;
      case 'Periyodik Bakım & Tamir':
      case 'Lastik & Yedek Parça':
      case 'Kasko / Trafik Sigortası / MTV':
      case 'Araç Muayene':
        vehicleMaintenanceAndInsuranceCost += amt;
        break;
      case 'Sürücü Maaş & Prim':
      case 'SGK / Bağ-Kur':
        personnelAndSocialSecurityCost += amt;
        break;
      case 'Vergi / KDV / Stopaj':
        taxAndWithholdingCost += amt;
        break;
      case 'Ofis / Kira / Muhasebe':
      case 'Diğer Giderler':
      default:
        officeAndGeneralCost += amt;
        break;
    }
  }

  platformIncome = round2(platformIncome);
  externalIncome = round2(externalIncome);
  otherIncome = round2(otherIncome);
  const totalGrossIncome = round2(platformIncome + externalIncome + otherIncome);

  fuelCost = round2(fuelCost);
  tollsCost = round2(tollsCost);
  driverAllowanceCost = round2(driverAllowanceCost);
  handlingAndFinesCost = round2(handlingAndFinesCost);
  const totalCogs = round2(fuelCost + tollsCost + driverAllowanceCost + handlingAndFinesCost);

  const grossOperatingProfit = round2(totalGrossIncome - totalCogs);
  const grossMarginPct =
    totalGrossIncome > 0 ? round2((grossOperatingProfit / totalGrossIncome) * 100) : 0;

  vehicleMaintenanceAndInsuranceCost = round2(vehicleMaintenanceAndInsuranceCost);
  personnelAndSocialSecurityCost = round2(personnelAndSocialSecurityCost);
  officeAndGeneralCost = round2(officeAndGeneralCost);
  const totalOpex = round2(
    vehicleMaintenanceAndInsuranceCost + personnelAndSocialSecurityCost + officeAndGeneralCost
  );

  const ebitda = round2(grossOperatingProfit - totalOpex);

  outputVat = round2(outputVat);
  inputVat = round2(inputVat);
  const netVatPayable = round2(outputVat - inputVat);
  taxAndWithholdingCost = round2(taxAndWithholdingCost);

  const totalExpenses = round2(totalCogs + totalOpex + taxAndWithholdingCost);
  const netPeriodProfit = round2(ebitda - taxAndWithholdingCost);
  const netMarginPct =
    totalGrossIncome > 0 ? round2((netPeriodProfit / totalGrossIncome) * 100) : 0;

  totalAdvancesGiven = round2(totalAdvancesGiven);

  const summaryBars = [
    { name: 'Brüt Gelir', tutar: totalGrossIncome, fill: '#0f172a' },
    { name: 'Yol Maliyeti (COGS)', tutar: totalCogs, fill: '#d97706' },
    { name: 'İşletme (OPEX)', tutar: totalOpex, fill: '#475569' },
    {
      name: netPeriodProfit >= 0 ? 'Net Kar' : 'Net Zarar',
      tutar: Math.abs(netPeriodProfit),
      fill: netPeriodProfit >= 0 ? '#059669' : '#dc2626',
    },
  ];

  const rawExpenseBuckets = [
    { name: 'Akaryakıt', tutar: fuelCost },
    { name: 'HGS / Otoyol', tutar: tollsCost },
    { name: 'Sürücü Harcırah', tutar: driverAllowanceCost },
    { name: 'Hammaliye & Ceza', tutar: handlingAndFinesCost },
    { name: 'Araç Bakım & Sigorta', tutar: vehicleMaintenanceAndInsuranceCost },
    { name: 'Maaş & SGK / Bağ-Kur', tutar: personnelAndSocialSecurityCost },
    { name: 'Ofis & Genel', tutar: officeAndGeneralCost },
    { name: 'Vergi & Stopaj', tutar: taxAndWithholdingCost },
  ].filter((b) => b.tutar > 0);

  const expenseDistribution = rawExpenseBuckets
    .map((b) => ({
      name: b.name,
      tutar: b.tutar,
      payPct: totalExpenses > 0 ? round2((b.tutar / totalExpenses) * 100) : 0,
    }))
    .sort((a, b) => b.tutar - a.tutar);

  return {
    periodLabel: options.periodLabel ?? 'Tüm Dönemler',
    scopeLabel: options.scopeLabel ?? 'Tüm Filo / Genel',
    currency: targetCurrency,
    hasMixedCurrencies,
    transactionCount: approved.length,
    platformIncome,
    externalIncome,
    otherIncome,
    totalGrossIncome,
    fuelCost,
    tollsCost,
    driverAllowanceCost,
    handlingAndFinesCost,
    totalCogs,
    grossOperatingProfit,
    grossMarginPct,
    vehicleMaintenanceAndInsuranceCost,
    personnelAndSocialSecurityCost,
    officeAndGeneralCost,
    totalOpex,
    ebitda,
    outputVat,
    inputVat,
    netVatPayable,
    taxAndWithholdingCost,
    totalExpenses,
    netPeriodProfit,
    netMarginPct,
    totalAdvancesGiven,
    summaryBars,
    expenseDistribution,
  };
}

// ---------------------------------------------------------------------------
// Birim Maliyet (TL/km) & Araç Başına Net Karlılık Analizi
// ---------------------------------------------------------------------------

export interface VehicleUnitAnalytics {
  cardId: string;
  plateNumber: string;
  title: string;
  totalIncome: number;
  totalExpense: number;
  fuelExpense: number;
  tollsExpense: number;
  maintenanceExpense: number;
  netProfit: number;
  marginPct: number;
  txCount: number;
  minOdometerKm: number | null;
  maxOdometerKm: number | null;
  trackedKm: number;
  fuelCostPerKm: number | null;
  totalCostPerKm: number | null;
}

export function computeVehicleUnitAnalytics(
  vehicleCards: FinanceCard[],
  transactions: FinanceTransaction[],
  options: {
    fromDate?: Date | null;
    toDate?: Date | null;
    targetCurrency?: AppCurrency;
    eurToTry?: number;
  } = {}
): VehicleUnitAnalytics[] {
  const targetCurrency: AppCurrency = options.targetCurrency ?? getActiveCurrency();
  const safeRate =
    typeof options.eurToTry === 'number' && Number.isFinite(options.eurToTry) && options.eurToTry > 1
      ? options.eurToTry
      : DEFAULT_FALLBACK_EUR_TO_TRY;

  const approved = filterFinanceTransactions(transactions, {
    fromDate: options.fromDate,
    toDate: options.toDate,
    onlyApproved: true,
  });

  const rows: VehicleUnitAnalytics[] = vehicleCards.map((card) => {
    const vehicleTxs = approved.filter(
      (tx) => tx.vehicleCardId === card.cardId || tx.cardId === card.cardId
    );
    let totalIncome = 0;
    let totalExpense = 0;
    let fuelExpense = 0;
    let tollsExpense = 0;
    let maintenanceExpense = 0;
    const odometers: number[] = [];

    for (const tx of vehicleTxs) {
      const txCur = normalizeCurrency(tx.currency, 'TRY');
      const rawAmt = Number(tx.amount) || 0;
      const amt =
        txCur === targetCurrency
          ? rawAmt
          : convertCurrencyAmount(rawAmt, txCur, targetCurrency, safeRate).convertedAmount;
      if (tx.type === 'INCOME') {
        totalIncome += amt;
      } else if (tx.type === 'EXPENSE') {
        totalExpense += amt;
        if (tx.category === 'Akaryakıt (Motorin/Benzin)') fuelExpense += amt;
        if (tx.category === 'HGS / OGS / Köprü / Otoyol') tollsExpense += amt;
        if (
          tx.category === 'Periyodik Bakım & Tamir' ||
          tx.category === 'Lastik & Yedek Parça' ||
          tx.category === 'Kasko / Trafik Sigortası / MTV' ||
          tx.category === 'Araç Muayene'
        ) {
          maintenanceExpense += amt;
        }
      }
      if (typeof tx.odometerKm === 'number' && Number.isFinite(tx.odometerKm) && tx.odometerKm > 0) {
        odometers.push(tx.odometerKm);
      }
    }

    totalIncome = round2(totalIncome);
    totalExpense = round2(totalExpense);
    fuelExpense = round2(fuelExpense);
    tollsExpense = round2(tollsExpense);
    maintenanceExpense = round2(maintenanceExpense);
    const netProfit = round2(totalIncome - totalExpense);
    const marginPct = totalIncome > 0 ? round2((netProfit / totalIncome) * 100) : 0;

    const minOdometerKm = odometers.length > 0 ? Math.min(...odometers) : null;
    const maxOdometerKm = odometers.length > 0 ? Math.max(...odometers) : null;
    const trackedKm =
      minOdometerKm !== null && maxOdometerKm !== null && maxOdometerKm > minOdometerKm
        ? round2(maxOdometerKm - minOdometerKm)
        : 0;

    const fuelCostPerKm = trackedKm > 0 && fuelExpense > 0 ? round2(fuelExpense / trackedKm) : null;
    const totalCostPerKm =
      trackedKm > 0 && totalExpense > 0 ? round2(totalExpense / trackedKm) : null;

    return {
      cardId: card.cardId,
      plateNumber: card.plateNumber || card.title,
      title: card.title,
      totalIncome,
      totalExpense,
      fuelExpense,
      tollsExpense,
      maintenanceExpense,
      netProfit,
      marginPct,
      txCount: vehicleTxs.length,
      minOdometerKm,
      maxOdometerKm,
      trackedKm,
      fuelCostPerKm,
      totalCostPerKm,
    };
  });

  return rows.sort((a, b) => b.netProfit - a.netProfit);
}

// ---------------------------------------------------------------------------
// Firebase Storage Fiş / Fatura Yükleme (Güvenli Sıkıştırılmış Data URL Yedekli)
// ---------------------------------------------------------------------------

function compressImageToDataUrl(file: File, maxDimension = 1280, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Dosya okunamadı.'));
    reader.onload = () => {
      const rawUrl = String(reader.result ?? '');
      if (!file.type.startsWith('image/')) {
        if (file.size > 700 * 1024) {
          reject(new Error('PDF/belge boyutu yedek depolama için 700 KB sınırını aşıyor.'));
          return;
        }
        resolve(rawUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawUrl);
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed);
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadFinanceReceiptFile(
  file: File,
  ownerId: string,
  txId: string
): Promise<string> {
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Fiş/fatura dosyası 8 MB sınırından büyük olamaz.');
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64) || 'receipt';
  const storage = getFirebaseStorageOrNull();

  if (storage) {
    try {
      const path = `receipts/${ownerId}/${txId}_${safeName}`;
      const fileRef = storageRef(storage, path);
      await uploadBytes(fileRef, file, {
        contentType: file.type || 'application/octet-stream',
      });
      return await getDownloadURL(fileRef);
    } catch {
      // Fallback to compressed inline receipt preview if Storage bucket rules/CORS reject
    }
  }

  return compressImageToDataUrl(file);
}

// ---------------------------------------------------------------------------
// Muhasebe Dışa Aktarım (CSV / Excel .xlsx / Türkçe Fontlu PDF)
// ---------------------------------------------------------------------------

function sanitizeSpreadsheetText(raw: string): string {
  const text = String(raw ?? '').replace(/\r?\n/g, ' ').trim();
  if (/^[=+\-@]/.test(text)) {
    return `'${text}`;
  }
  return text;
}

function csvEscape(value: string | number): string {
  const str =
    typeof value === 'number'
      ? value.toFixed(2).replace('.', ',')
      : sanitizeSpreadsheetText(value);
  return `"${str.replace(/"/g, '""')}"`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function txTypeLabelTr(type: FinanceTransactionType): string {
  if (type === 'INCOME') return 'Gelir';
  if (type === 'ADVANCE') return 'Avans';
  return 'Gider';
}

function txSourceLabelTr(source: FinanceTransactionSource): string {
  if (source === 'PLATFORM_SETTLEMENT') return 'Yük Deposu Hakediş';
  if (source === 'EXTERNAL_FREIGHT') return 'Harici Navlun';
  return 'Manuel Kayıt';
}

// 1. CSV Dışa Aktarım (UTF-8 BOM, Türkçe Excel uyumlu)
export function exportFinancePnlCsv(
  report: PnlReport,
  transactions: FinanceTransaction[],
  cardTitleMap: Map<string, string>,
  ownerName: string,
  currency?: AppCurrency
): string {
  const activeCurrency = currency ?? getActiveCurrency();
  const unitCode = getCurrencyTextCode(activeCurrency);
  const pnlLines: Array<Array<string | number>> = [
    [`YÜK DEPOSU — KAR / ZARAR (P&L) VE FİNANS RAPORU (${ownerName})`],
    [`Dönem: ${report.periodLabel}`, `Kapsam: ${report.scopeLabel}`, `Para Birimi: ${unitCode}`],
    [],
    ['1. BRÜT GELİRLER (CİRO)', `Tutar (${unitCode})`],
    ['Platform İhale Gelirleri (Net Hakediş)', report.platformIncome],
    ['Harici Yük / Navlun Gelirleri', report.externalIncome],
    ['Diğer Gelirler', report.otherIncome],
    ['TOPLAM BRÜT GELİR (A)', report.totalGrossIncome],
    [],
    ['2. DOĞRUDAN SEFER / YOL MALİYETLERİ (COGS)', `Tutar (${unitCode})`],
    ['Akaryakıt (Motorin/Benzin)', report.fuelCost],
    ['HGS / OGS / Köprü / Otoyol', report.tollsCost],
    ['Sürücü Harcırah & Yemek', report.driverAllowanceCost],
    ['Yükleme / Boşaltma & Trafik Cezası', report.handlingAndFinesCost],
    ['TOPLAM DOĞRUDAN MALİYET (COGS)', report.totalCogs],
    ['BRÜT OPERASYON KARI (B = A - COGS)', report.grossOperatingProfit],
    ['Brüt Kar Marjı (%)', report.grossMarginPct],
    [],
    ['3. İŞLETME VE GENEL YÖNETİM GİDERLERİ (OPEX)', `Tutar (${unitCode})`],
    ['Araç Bakım, Lastik, Sigorta, MTV & Muayene', report.vehicleMaintenanceAndInsuranceCost],
    ['Personel Maaş, Prim & SGK / Bağ-Kur', report.personnelAndSocialSecurityCost],
    ['Ofis, Kira, Muhasebe & Diğer Giderler', report.officeAndGeneralCost],
    ['TOPLAM İŞLETME GİDERİ (OPEX)', report.totalOpex],
    ['FAVÖK / EBITDA (C = B - OPEX)', report.ebitda],
    [],
    ['4. VERGİ, KDV MAHSUPLAŞMA VE NET DÖNEM KARI', `Tutar (${unitCode})`],
    ['Hesaplanan KDV (Gelir)', report.outputVat],
    ['İndirilecek KDV (Gider)', report.inputVat],
    ['Net KDV Dengesi (+ Ödenecek / - Devreden)', report.netVatPayable],
    ['Vergi / KDV / Stopaj Ödemeleri', report.taxAndWithholdingCost],
    ['NET DÖNEM KARI / ZARARI (D)', report.netPeriodProfit],
    ['Net Kar Marjı (%)', report.netMarginPct],
    [],
    [
      'Tarih',
      'Tür',
      'Kaynak',
      'Kart',
      'Kategori',
      `Matrah (${unitCode})`,
      'KDV Oranı (%)',
      `KDV Tutarı (${unitCode})`,
      `Brüt Tutar (${unitCode})`,
      'Kilometre',
      'Durum',
      'Açıklama',
    ],
    ...transactions.map((tx) => [
      new Date(tx.transactionDate || tx.createdAt).toLocaleDateString('tr-TR'),
      txTypeLabelTr(tx.type),
      txSourceLabelTr(tx.source),
      cardTitleMap.get(tx.vehicleCardId || tx.driverCardId || tx.cardId) ?? tx.cardId,
      tx.category,
      tx.netAmount,
      tx.vatRate,
      tx.vatAmount,
      tx.amount,
      tx.odometerKm ?? '',
      tx.status === 'APPROVED' ? 'Onaylı' : 'Onay Bekliyor',
      tx.description || '-',
    ]),
  ];

  const bom = '\uFEFF';
  const csvContent = pnlLines.map((row) => row.map(csvEscape).join(';')).join('\r\n');
  const filename = `yukdeposu_finans_pnl_${new Date().toISOString().slice(0, 10)}.csv`;
  triggerBlobDownload(new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' }), filename);
  return filename;
}

// 2. Saf OOXML Çok Sayfalı Excel (.xlsx) Dışa Aktarım
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createStoredZip(files: Array<{ name: string; content: string }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = encoder.encode(file.content);
    const checksum = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);
    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    out.set(part, pos);
    pos += part.length;
  }
  out.set(eocd, pos);
  return out;
}

function xmlEscape(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(indexZeroBased: number): string {
  let n = indexZeroBased + 1;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function buildWorksheetXml(
  rows: Array<Array<string | number>>,
  colWidths: number[]
): string {
  const colsXml = colWidths
    .map(
      (w, idx) =>
        `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`
    )
    .join('');

  const rowsXml = rows
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1;
      const cellsXml = cells
        .map((cell, cIdx) => {
          const ref = `${colLetter(cIdx)}${rowNum}`;
          if (typeof cell === 'number' && Number.isFinite(cell)) {
            return `<c r="${ref}"><v>${round2(cell)}</v></c>`;
          }
          const safe = xmlEscape(sanitizeSpreadsheetText(String(cell ?? '')));
          return `<c r="${ref}" t="inlineStr"><is><t>${safe}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;
}

export function exportFinancePnlXlsx(
  report: PnlReport,
  vehicleAnalytics: VehicleUnitAnalytics[],
  transactions: FinanceTransaction[],
  cardTitleMap: Map<string, string>,
  ownerName: string,
  currency?: AppCurrency
): string {
  const activeCurrency = currency ?? getActiveCurrency();
  const unitCode = getCurrencyTextCode(activeCurrency);
  const perKmUnit = getCurrencyUnitPerKm(activeCurrency);
  const sheet1Rows: Array<Array<string | number>> = [
    [`YÜK DEPOSU — KURUMSAL KAR / ZARAR (P&L) TABLOSU`, ownerName],
    ['Dönem', report.periodLabel, 'Kapsam', `${report.scopeLabel} (${unitCode})`],
    [],
    ['Kalem', `Tutar (${unitCode})`, 'Not / Oran'],
    ['1. BRÜT GELİRLER (CİRO)', '', ''],
    ['Platform İhale Gelirleri (Net Hakediş)', report.platformIncome, 'Yük Deposu'],
    ['Harici Yük / Navlun Gelirleri', report.externalIncome, 'Platform Dışı'],
    ['Diğer Gelirler', report.otherIncome, ''],
    ['TOPLAM BRÜT GELİR (A)', report.totalGrossIncome, '100%'],
    [],
    ['2. DOĞRUDAN SEFER / YOL MALİYETLERİ (COGS)', '', ''],
    ['Akaryakıt (Motorin/Benzin)', report.fuelCost, ''],
    ['HGS / OGS / Köprü / Otoyol', report.tollsCost, ''],
    ['Sürücü Harcırah & Yemek', report.driverAllowanceCost, ''],
    ['Yükleme / Boşaltma & Trafik Cezası', report.handlingAndFinesCost, ''],
    ['TOPLAM DOĞRUDAN MALİYET (COGS)', report.totalCogs, ''],
    ['BRÜT OPERASYON KARI (B = A - COGS)', report.grossOperatingProfit, `%${report.grossMarginPct}`],
    [],
    ['3. İŞLETME VE GENEL YÖNETİM GİDERLERİ (OPEX)', '', ''],
    ['Araç Bakım, Lastik, Sigorta, MTV & Muayene', report.vehicleMaintenanceAndInsuranceCost, ''],
    ['Personel Maaş, Prim & SGK / Bağ-Kur', report.personnelAndSocialSecurityCost, ''],
    ['Ofis, Kira, Muhasebe & Diğer Giderler', report.officeAndGeneralCost, ''],
    ['TOPLAM İŞLETME GİDERİ (OPEX)', report.totalOpex, ''],
    ['FAVÖK / EBITDA (C = B - OPEX)', report.ebitda, ''],
    [],
    ['4. VERGİ, KDV MAHSUPLAŞMA VE NET DÖNEM KARI', '', ''],
    ['Hesaplanan KDV (Gelir)', report.outputVat, ''],
    ['İndirilecek KDV (Gider)', report.inputVat, ''],
    ['Net KDV Dengesi', report.netVatPayable, report.netVatPayable >= 0 ? 'Ödenecek KDV' : 'Devreden KDV'],
    ['Vergi / KDV / Stopaj Ödemeleri', report.taxAndWithholdingCost, ''],
    ['NET DÖNEM KARI / ZARARI (D)', report.netPeriodProfit, `%${report.netMarginPct}`],
  ];

  const sheet2Rows: Array<Array<string | number>> = [
    [
      'Plaka / Araç',
      `Toplam Gelir (${unitCode})`,
      `Toplam Gider (${unitCode})`,
      `Akaryakıt (${unitCode})`,
      `HGS / Otoyol (${unitCode})`,
      `Bakım / Sigorta (${unitCode})`,
      `Net Kar / Zarar (${unitCode})`,
      'Kar Marjı (%)',
      'İzlenen KM',
      `KM Başı Yakıt (${perKmUnit})`,
      `KM Başı Toplam (${perKmUnit})`,
    ],
    ...vehicleAnalytics.map((v) => [
      v.plateNumber,
      v.totalIncome,
      v.totalExpense,
      v.fuelExpense,
      v.tollsExpense,
      v.maintenanceExpense,
      v.netProfit,
      v.marginPct,
      v.trackedKm,
      v.fuelCostPerKm ?? '-',
      v.totalCostPerKm ?? '-',
    ]),
  ];

  const sheet3Rows: Array<Array<string | number>> = [
    [
      'Tarih',
      'Tür',
      'Kaynak',
      'Kart / Plaka',
      'Kategori',
      `Matrah (${unitCode})`,
      'KDV (%)',
      `KDV Tutarı (${unitCode})`,
      `Brüt Tutar (${unitCode})`,
      'KM',
      'Durum',
      'Açıklama',
    ],
    ...transactions.map((tx) => [
      new Date(tx.transactionDate || tx.createdAt).toLocaleDateString('tr-TR'),
      txTypeLabelTr(tx.type),
      txSourceLabelTr(tx.source),
      cardTitleMap.get(tx.vehicleCardId || tx.driverCardId || tx.cardId) ?? tx.cardId,
      tx.category,
      tx.netAmount,
      tx.vatRate,
      tx.vatAmount,
      tx.amount,
      tx.odometerKm ?? '',
      tx.status === 'APPROVED' ? 'Onaylı' : 'Onay Bekliyor',
      tx.description || '-',
    ]),
  ];

  const zipFiles = [
    {
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`,
    },
    {
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Kar_Zarar_PnL" sheetId="1" r:id="rId1"/>
    <sheet name="Arac_Karlilik_Analizi" sheetId="2" r:id="rId2"/>
    <sheet name="Hareket_Defteri" sheetId="3" r:id="rId3"/>
  </sheets>
</workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      content: buildWorksheetXml(sheet1Rows, [46, 20, 24, 24]),
    },
    {
      name: 'xl/worksheets/sheet2.xml',
      content: buildWorksheetXml(sheet2Rows, [20, 18, 18, 16, 16, 18, 18, 14, 14, 18, 18]),
    },
    {
      name: 'xl/worksheets/sheet3.xml',
      content: buildWorksheetXml(sheet3Rows, [14, 10, 20, 24, 28, 16, 10, 16, 16, 12, 14, 34]),
    },
  ];

  const zipBytes = createStoredZip(zipFiles);
  const blob = new Blob([zipBytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const filename = `yukdeposu_kar_zarar_raporu_${new Date().toISOString().slice(0, 10)}.xlsx`;
  triggerBlobDownload(blob, filename);
  return filename;
}

// 3. Kurumsal PDF Raporu (LiberationSans Türkçe TrueType Fontlu)
let pdfFontCache: { regular: string; bold: string } | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function ensureTurkishPdfFonts(doc: jsPDF): Promise<string> {
  try {
    if (!pdfFontCache) {
      const [regRes, boldRes] = await Promise.all([
        fetch('/fonts/LiberationSans-Regular.ttf'),
        fetch('/fonts/LiberationSans-Bold.ttf'),
      ]);
      if (regRes.ok && boldRes.ok) {
        const [regBuf, boldBuf] = await Promise.all([
          regRes.arrayBuffer(),
          boldRes.arrayBuffer(),
        ]);
        pdfFontCache = {
          regular: arrayBufferToBase64(regBuf),
          bold: arrayBufferToBase64(boldBuf),
        };
      }
    }
    if (pdfFontCache) {
      doc.addFileToVFS('LiberationSans-Regular.ttf', pdfFontCache.regular);
      doc.addFont('LiberationSans-Regular.ttf', 'LiberationSans', 'normal');
      doc.addFileToVFS('LiberationSans-Bold.ttf', pdfFontCache.bold);
      doc.addFont('LiberationSans-Bold.ttf', 'LiberationSans', 'bold');
      return 'LiberationSans';
    }
  } catch {
    // fallback
  }
  return 'helvetica';
}

export async function exportFinancePnlPdf(
  report: PnlReport,
  vehicleAnalytics: VehicleUnitAnalytics[],
  ownerName: string,
  currency?: AppCurrency
): Promise<string> {
  const activeCurrency = currency ?? getActiveCurrency();
  const perKmUnit = getCurrencyUnitPerKm(activeCurrency);
  const fmtPdf = (val: number) => formatCurrencyPdf(val, activeCurrency);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const fontName = await ensureTurkishPdfFonts(doc);

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont(fontName, 'bold');
  doc.setFontSize(14);
  doc.text('YÜK DEPOSU — KURUMSAL KAR / ZARAR (P&L) RAPORU', 14, 12);
  doc.setFont(fontName, 'normal');
  doc.setFontSize(9);
  doc.text(`İşletme / Hesap: ${ownerName}`, 14, 19);
  doc.text(`Dönem: ${report.periodLabel}  |  Kapsam: ${report.scopeLabel}  |  Para Birimi: ${getCurrencyTextCode(activeCurrency)}`, 14, 24);
  doc.text(`Oluşturulma: ${new Date().toLocaleDateString(getCurrencyLocale(activeCurrency))}`, 160, 19);

  let y = 36;
  const drawSectionHeader = (title: string) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y - 4.5, 182, 7, 'F');
    doc.setTextColor(15, 23, 42);
    doc.setFont(fontName, 'bold');
    doc.setFontSize(9.5);
    doc.text(title, 16, y);
    y += 7;
  };

  const drawRow = (
    label: string,
    value: string,
    options?: { bold?: boolean; accent?: 'profit' | 'loss' | 'dark' }
  ) => {
    doc.setFont(fontName, options?.bold ? 'bold' : 'normal');
    doc.setFontSize(9);
    if (options?.accent === 'profit') {
      doc.setTextColor(5, 150, 105);
    } else if (options?.accent === 'loss') {
      doc.setTextColor(220, 38, 38);
    } else {
      doc.setTextColor(30, 41, 59);
    }
    doc.text(label, 16, y);
    doc.text(value, 194, y, { align: 'right' });
    doc.setDrawColor(226, 232, 240);
    doc.line(14, y + 1.8, 196, y + 1.8);
    y += 6.2;
  };

  drawSectionHeader('1. BRÜT GELİRLER (CİRO)');
  drawRow('Platform İhale Gelirleri (Net Hakediş)', fmtPdf(report.platformIncome));
  drawRow('Harici Yük / Navlun Gelirleri', fmtPdf(report.externalIncome));
  drawRow('Diğer Gelirler', fmtPdf(report.otherIncome));
  drawRow('TOPLAM BRÜT GELİR (A)', fmtPdf(report.totalGrossIncome), { bold: true });
  y += 2;

  drawSectionHeader('2. DOĞRUDAN SEFER / YOL MALİYETLERİ (COGS)');
  drawRow('Akaryakıt (Motorin/Benzin)', fmtPdf(report.fuelCost));
  drawRow('HGS / OGS / Köprü / Otoyol', fmtPdf(report.tollsCost));
  drawRow('Sürücü Harcırah & Yemek', fmtPdf(report.driverAllowanceCost));
  drawRow('Yükleme / Boşaltma & Trafik Cezası', fmtPdf(report.handlingAndFinesCost));
  drawRow('TOPLAM DOĞRUDAN MALİYET (COGS)', fmtPdf(report.totalCogs), { bold: true });
  drawRow(
    `BRÜT OPERASYON KARI (B = A - COGS)  [Marj: %${report.grossMarginPct}]`,
    fmtPdf(report.grossOperatingProfit),
    { bold: true, accent: report.grossOperatingProfit >= 0 ? 'profit' : 'loss' }
  );
  y += 2;

  drawSectionHeader('3. İŞLETME VE GENEL YÖNETİM GİDERLERİ (OPEX)');
  drawRow(
    'Araç Bakım, Lastik, Sigorta, MTV & Muayene',
    fmtPdf(report.vehicleMaintenanceAndInsuranceCost)
  );
  drawRow(
    'Personel Maaş, Prim & SGK / Bağ-Kur',
    fmtPdf(report.personnelAndSocialSecurityCost)
  );
  drawRow('Ofis, Kira, Muhasebe & Diğer Giderler', fmtPdf(report.officeAndGeneralCost));
  drawRow('TOPLAM İŞLETME GİDERİ (OPEX)', fmtPdf(report.totalOpex), { bold: true });
  drawRow('FAVÖK / EBITDA (C = B - OPEX)', fmtPdf(report.ebitda), { bold: true });
  y += 2;

  drawSectionHeader('4. VERGİ, KDV MAHSUPLAŞMA VE NET DÖNEM KARI / ZARARI');
  drawRow('Hesaplanan KDV (Gelirler)', fmtPdf(report.outputVat));
  drawRow('İndirilecek KDV (Giderler)', fmtPdf(report.inputVat));
  drawRow(
    report.netVatPayable >= 0 ? 'Ödenecek Net KDV Dengesi' : 'Devreden KDV Dengesi',
    fmtPdf(Math.abs(report.netVatPayable))
  );
  drawRow('Vergi / KDV / Stopaj Ödemeleri', fmtPdf(report.taxAndWithholdingCost));
  drawRow(
    `NET DÖNEM KARI / ZARARI (D)  [Net Marj: %${report.netMarginPct}]`,
    fmtPdf(report.netPeriodProfit),
    { bold: true, accent: report.netPeriodProfit >= 0 ? 'profit' : 'loss' }
  );

  if (vehicleAnalytics.length > 0) {
    if (y > 225) {
      doc.addPage();
      y = 20;
    } else {
      y += 5;
    }
    drawSectionHeader(`ARAÇ BAZLI KARLILIK VE BİRİM MALİYET (${perKmUnit.toUpperCase()}) SIRALAMASI`);
    doc.setFont(fontName, 'bold');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('Plaka', 16, y);
    doc.text('Gelir', 74, y, { align: 'right' });
    doc.text('Gider', 106, y, { align: 'right' });
    doc.text('Net Kar', 140, y, { align: 'right' });
    doc.text('Marj', 160, y, { align: 'right' });
    doc.text(`Yakıt ${perKmUnit}`, 194, y, { align: 'right' });
    y += 5;

    doc.setFont(fontName, 'normal');
    for (const v of vehicleAnalytics.slice(0, 12)) {
      if (y > 276) {
        doc.addPage();
        y = 20;
      }
      doc.setTextColor(15, 23, 42);
      doc.text(v.plateNumber.slice(0, 18), 16, y);
      doc.text(fmtPdf(v.totalIncome), 74, y, { align: 'right' });
      doc.text(fmtPdf(v.totalExpense), 106, y, { align: 'right' });
      doc.setTextColor(v.netProfit >= 0 ? 5 : 220, v.netProfit >= 0 ? 150 : 38, v.netProfit >= 0 ? 105 : 38);
      doc.text(fmtPdf(v.netProfit), 140, y, { align: 'right' });
      doc.setTextColor(30, 41, 59);
      doc.text(`%${v.marginPct}`, 160, y, { align: 'right' });
      doc.text(v.fuelCostPerKm !== null ? fmtPdf(v.fuelCostPerKm) : '-', 194, y, {
        align: 'right',
      });
      y += 5.5;
    }
  }

  doc.setFont(fontName, 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Yük Deposu (yukdeposu.com) — Finans Kartları & Kurumsal Muhasebe Modülü', 14, 289);

  const filename = `yukdeposu_kar_zarar_raporu_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
  return filename;
}
