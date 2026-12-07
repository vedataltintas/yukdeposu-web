// BDDK (6493 Sayılı Kanun) Pazaryeri Alt Üye İşyeri, Hibrit Ödeme (%95/%5 Split),
// 40 Günlük Banka Mutabakatı, Komisyon Faturalandırma ve Değiştirilemez Finansal Denetim Deposu

export type TaxpayerType = 'sahis' | 'sirket' | 'bireysel';
export type SubMerchantKycStatus = 'Bekliyor' | 'Onaylandı' | 'Eksik Evrak';
export type PaymentGatewayProvider = 'iyzico' | 'paytr';
export type PaymentMethodType = 'kredi_karti' | 'havale_eft';
export type ReconciliationStatus =
  | 'mutabakat_bekliyor'
  | 'mutabik'
  | 'mutabakat_farki'
  | 'ters_kayit';
export type CarrierPayoutStatus =
  | 'emanette_bekliyor'
  | 'odeme_bekliyor'
  | 'odendi'
  | 'ters_kayit';
export type CommissionInvoiceStatus = 'kesilecek' | 'kesildi' | 'iptal_ters_kayit';

export interface SubMerchantProfile {
  id: string;
  carrierUid: string;
  carrierName: string;
  carrierRole: 'driver' | 'company';
  mukellefiyetTuru: TaxpayerType;
  yasalUnvan: string;
  vergiNoVeyaTckn: string;
  vergiDairesi: string;
  yetkiliAdSoyad: string;
  yetkiliTckn: string;
  yetkiliTelefon: string;
  yetkiliEposta: string;
  yasalAdres: string;
  iban: string;
  bankaAdi: string;
  provider: PaymentGatewayProvider;
  subMerchantKey: string; // iyzico Alt Üye İşyeri Anahtarı
  subMerchantId: string; // PayTR Alt Üye İşyeri Kimliği
  kycOnayDurumu: SubMerchantKycStatus;
  kycNotu: string;
  updatedAt: string;
  approvedAt?: string;
  approvedBy?: string;
}

export interface ReconciliationLedgerEntry {
  id: string;
  islemTarihi: string; // YYYY-MM-DD
  islemSaati: string; // HH:mm
  ihaleKodu: string; // Örn: IHL-2026-1045
  loadId?: string;
  guzergah: string;
  musteriUnvan: string;
  musteriVkn: string;
  tasiyiciUid: string;
  tasiyiciUnvan: string;
  tasiyiciIban: string;
  subMerchantRef: string;
  odemeYontemi: PaymentMethodType;
  odemeSaglayici: 'iyzico' | 'paytr' | 'banka_havale';
  posValorTarihi?: string;
  sistemTutariTry: number;
  bankaEkstreTutariTry: number | null;
  farkTutariTry: number;
  tasiyiciHakEdisTry: number; // %95
  platformKomisyonTry: number; // %5
  mutabakatDurumu: ReconciliationStatus;
  havaleAciklamaKodu?: string;
  musteriDekontAdi?: string;
  musteriDekontRef?: string;
  musteriOdemeDurumu: string;
  teslimatOnaylandi: boolean;
  tasiyiciOdemeDurumu: CarrierPayoutStatus;
  tasiyiciOdemeDekontRef?: string;
  tasiyiciOdemeTarihi?: string;
  mutabakatOnaylayan?: string;
  mutabakatOnayTarihi?: string;
  komisyonFaturaId?: string;
  isReversal?: boolean;
  reversedEntryId?: string;
  reversalReason?: string;
  notlar?: string;
}

export interface CommissionInvoiceRecord {
  id: string;
  ledgerEntryId: string;
  ihaleKodu: string;
  islemTarihi: string;
  musteriUnvan: string;
  tasiyiciUnvan: string;
  tasiyiciVkn: string;
  toplamIhaleTutariTry: number;
  komisyonOraniYuzde: number; // 5
  matrahTry: number; // KDV hariç (%5 / 1.20)
  kdvOraniYuzde: number; // 20
  kdvTutariTry: number;
  toplamKomisyonTry: number; // KDV dahil (%5)
  durum: CommissionInvoiceStatus;
  faturaNo?: string;
  ettn?: string;
  kesimTarihi?: string;
  kesenPersonel?: string;
}

export interface FinancialAuditEntry {
  id: string;
  createdAt: string;
  actorName: string;
  actorDepartment: string;
  actionType:
    | 'MUTABAKAT_ONAY'
    | 'HAVALE_ONAY'
    | 'TASIYICI_ODEME'
    | 'TERS_KAYIT'
    | 'KYC_KARAR'
    | 'KOMISYON_FATURA'
    | 'API_AYAR_DEGISIKLIK'
    | 'TAHSILAT_KAYDI';
  summary: string;
  targetRef: string;
  amountTry?: number;
  ipAddress: string;
  previousHash: string;
  integrityHash: string;
}

export interface BddkFinanceState {
  subMerchants: SubMerchantProfile[];
  ledgerEntries: ReconciliationLedgerEntry[];
  commissionInvoices: CommissionInvoiceRecord[];
  auditLogs: FinancialAuditEntry[];
  reconciliationWindowDays: number;
}

export const PLATFORM_BANK_INFO = {
  hesapSahibi: 'YÜK DEPOSU LOJİSTİK TEKNOLOJİLERİ A.Ş.',
  bankaAdi: 'Türkiye İş Bankası A.Ş.',
  subeAdi: 'İstanbul Kurumsal Ticari Şubesi (1042)',
  iban: 'TR330006100519786457841326',
  vergiDairesi: 'Büyük Mükellefler Vergi Dairesi',
  vkn: '9840512763',
  komisyonOrani: 5,
  tasiyiciOrani: 95,
  kdvOrani: 20,
} as const;

const STORAGE_KEY = 'yuk_deposu_bddk_finance_v1';

export function round2(value: number): number {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

export function formatTry(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function taxpayerTypeLabel(type: TaxpayerType): string {
  switch (type) {
    case 'sahis':
      return 'Şahıs Şirketi';
    case 'sirket':
      return 'Limited / Anonim Şirket';
    case 'bireysel':
      return 'Vergi Muafiyeti / Bireysel';
  }
}

export function normalizeIban(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function formatIbanDisplay(raw: string): string {
  const clean = normalizeIban(raw);
  return clean.replace(/(.{4})/g, '$1 ').trim();
}

/**
 * ISO 13616 MOD-97 kontrolü ile Türkiye 26 haneli IBAN doğrulaması (TR + 24 rakam)
 */
export function validateTurkishIban(raw: string): { valid: boolean; normalized: string; message?: string } {
  const normalized = normalizeIban(raw);
  if (!normalized) {
    return { valid: false, normalized, message: 'IBAN numarası zorunludur.' };
  }
  if (!normalized.startsWith('TR')) {
    return { valid: false, normalized, message: 'IBAN numarası "TR" ile başlamalıdır.' };
  }
  if (normalized.length !== 26) {
    return {
      valid: false,
      normalized,
      message: `Türkiye IBAN numarası tam 26 karakter olmalıdır (girilen: ${normalized.length}).`,
    };
  }
  if (!/^TR\d{24}$/.test(normalized)) {
    return { valid: false, normalized, message: 'TR sonrası yalnızca 24 adet rakam yer almalıdır.' };
  }

  // ISO 13616 MOD-97 doğrulaması (T=29, R=27)
  const rearranged = `${normalized.slice(4)}2927${normalized.slice(2, 4)}`;
  let remainder = 0;
  for (let i = 0; i < rearranged.length; i++) {
    const digit = rearranged.charCodeAt(i) - 48;
    remainder = (remainder * 10 + digit) % 97;
  }
  if (remainder !== 1) {
    return {
      valid: false,
      normalized,
      message: 'IBAN kontrol hanesi (MOD-97) geçersiz. Lütfen banka IBAN bilgisini kontrol ediniz.',
    };
  }
  return { valid: true, normalized };
}

export function validateTaxOrIdentityNo(
  raw: string,
  mukellefiyetTuru: TaxpayerType
): { valid: boolean; normalized: string; message?: string } {
  const normalized = String(raw || '').replace(/\D/g, '');
  if (mukellefiyetTuru === 'sirket') {
    if (normalized.length !== 10) {
      return { valid: false, normalized, message: 'Limited / Anonim Şirket için 10 haneli VKN girilmelidir.' };
    }
    return { valid: true, normalized };
  }
  if (normalized.length !== 11) {
    return { valid: false, normalized, message: 'Şahıs / Bireysel mükellefiyet için 11 haneli TCKN girilmelidir.' };
  }
  if (normalized[0] === '0') {
    return { valid: false, normalized, message: 'TCKN 0 rakamı ile başlayamaz.' };
  }
  return { valid: true, normalized };
}

export interface MarketplaceSplitBreakdown {
  grossAmountTry: number;
  carrierPayoutTry: number; // %95
  platformCommissionTry: number; // %5 (KDV Dahil)
  commissionVatExclTry: number; // Matrah
  commissionVatTry: number; // KDV %20
  commissionRatePercent: number;
  carrierSharePercent: number;
  vatRatePercent: number;
}

export function calculateMarketplaceSplit(totalAmountTry: number): MarketplaceSplitBreakdown {
  const grossAmountTry = round2(Math.max(0, Number(totalAmountTry) || 0));
  const platformCommissionTry = round2(grossAmountTry * 0.05);
  const carrierPayoutTry = round2(grossAmountTry - platformCommissionTry);
  const commissionVatExclTry = round2(platformCommissionTry / 1.2);
  const commissionVatTry = round2(platformCommissionTry - commissionVatExclTry);
  return {
    grossAmountTry,
    carrierPayoutTry,
    platformCommissionTry,
    commissionVatExclTry,
    commissionVatTry,
    commissionRatePercent: 5,
    carrierSharePercent: 95,
    vatRatePercent: 20,
  };
}

export function canCarrierAcceptCardPayments(profile?: SubMerchantProfile | null): {
  allowed: boolean;
  reason?: string;
} {
  if (!profile) {
    return {
      allowed: false,
      reason:
        'Taşıyıcının BDDK Alt Üye İşyeri (Sub-Merchant) kaydı bulunmuyor. Kredi kartı ile ödeme başlatılamaz; Banka Havalesi / EFT seçeneğini kullanabilirsiniz.',
    };
  }
  if (profile.kycOnayDurumu !== 'Onaylandı') {
    return {
      allowed: false,
      reason: `Taşıyıcı BDDK KYC durumu "${profile.kycOnayDurumu}". 6493 sayılı Kanun gereği Alt Üye İşyeri onayı tamamlanmadan kredi kartı tahsilatı başlatılamaz.`,
    };
  }
  const ibanCheck = validateTurkishIban(profile.iban);
  if (!ibanCheck.valid) {
    return {
      allowed: false,
      reason: 'Taşıyıcıya ait doğrulanmış 26 haneli TR IBAN kaydı eksik. Kredi kartı ödemesi kilitlendi.',
    };
  }
  if (!profile.subMerchantKey.trim() && !profile.subMerchantId.trim()) {
    return {
      allowed: false,
      reason: 'Ödeme kuruluşu (iyzico / PayTR) Alt Üye İşyeri anahtarı tanımlı değil.',
    };
  }
  return { allowed: true };
}

export function buildTenderPaymentRef(tenderId: string | number): string {
  const digits = String(tenderId || '')
    .replace(/\D/g, '')
    .slice(-4);
  const suffix = digits ? digits.padStart(4, '0') : String(1000 + Math.floor(Math.random() * 8999));
  const year = new Date().getFullYear();
  return `IHL-${year}-${suffix}`;
}

export function computeLedgerDiscrepancy(
  sistemTutariTry: number,
  bankaEkstreTutariTry: number | null
): { farkTutariTry: number; hasDiscrepancy: boolean } {
  if (bankaEkstreTutariTry === null || !Number.isFinite(bankaEkstreTutariTry)) {
    return { farkTutariTry: 0, hasDiscrepancy: false };
  }
  const farkTutariTry = round2(bankaEkstreTutariTry - sistemTutariTry);
  return {
    farkTutariTry,
    hasDiscrepancy: Math.abs(farkTutariTry) >= 0.01,
  };
}

export async function sha256Hex(payload: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(payload);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // fallback
  }
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export async function createFinancialAuditEntry(params: {
  actorName: string;
  actorDepartment: string;
  actionType: FinancialAuditEntry['actionType'];
  summary: string;
  targetRef: string;
  amountTry?: number;
  ipAddress: string;
  previousHash: string;
}): Promise<FinancialAuditEntry> {
  const createdAt = new Date().toISOString();
  const id = `FIN-LOG-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
  const raw = [
    id,
    createdAt,
    params.actorName,
    params.actorDepartment,
    params.actionType,
    params.summary,
    params.targetRef,
    params.amountTry ?? '',
    params.ipAddress,
    params.previousHash,
  ].join('|');
  const integrityHash = await sha256Hex(raw);
  return {
    id,
    createdAt,
    actorName: params.actorName,
    actorDepartment: params.actorDepartment,
    actionType: params.actionType,
    summary: params.summary,
    targetRef: params.targetRef,
    amountTry: params.amountTry,
    ipAddress: params.ipAddress,
    previousHash: params.previousHash,
    integrityHash,
  };
}

function daysAgoIsoDate(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function addDaysToIsoDate(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function createInitialBddkFinanceState(): BddkFinanceState {
  const subMerchants: SubMerchantProfile[] = [
    {
      id: 'SM-1001',
      carrierUid: 'carrier-anadolu-lojistik',
      carrierName: 'Anadolu Ekspres Lojistik A.Ş.',
      carrierRole: 'company',
      mukellefiyetTuru: 'sirket',
      yasalUnvan: 'Anadolu Ekspres Uluslararası Nakliyat ve Lojistik A.Ş.',
      vergiNoVeyaTckn: '0690482315',
      vergiDairesi: 'İkitelli Vergi Dairesi',
      yetkiliAdSoyad: 'Murat Demirtaş',
      yetkiliTckn: '28461950342',
      yetkiliTelefon: '+90 532 418 76 20',
      yetkiliEposta: 'finans@anadoluekspres.com.tr',
      yasalAdres: 'İkitelli OSB Mah. Tormak Sanayi Sitesi B Blok No:14 Başakşehir / İstanbul',
      iban: 'TR330006100519786457841326',
      bankaAdi: 'Türkiye İş Bankası',
      provider: 'iyzico',
      subMerchantKey: 'IYZ-SM-884291-TR',
      subMerchantId: '',
      kycOnayDurumu: 'Onaylandı',
      kycNotu: 'BDDK 6493 Alt Üye İşyeri doğrulaması ve vergi levhası kontrolü tamamlandı.',
      updatedAt: daysAgoIsoDate(18),
      approvedAt: daysAgoIsoDate(17),
      approvedBy: 'Selin Kaya (Muhasebe & Finans)',
    },
    {
      id: 'SM-1002',
      carrierUid: 'carrier-marmara-filo',
      carrierName: 'Marmara Filo Taşımacılık Ltd. Şti.',
      carrierRole: 'company',
      mukellefiyetTuru: 'sirket',
      yasalUnvan: 'Marmara Filo Karayolu Taşımacılık Ticaret Ltd. Şti.',
      vergiNoVeyaTckn: '6120394811',
      vergiDairesi: 'Gebze İhtisas Vergi Dairesi',
      yetkiliAdSoyad: 'Hakan Yılmaz',
      yetkiliTckn: '39184726108',
      yetkiliTelefon: '+90 533 742 19 85',
      yetkiliEposta: 'muhasebe@marmarafilo.com.tr',
      yasalAdres: 'Güzeller OSB Mah. Galvano Teknik Cad. No:22 Gebze / Kocaeli',
      iban: 'TR560006200011200006297128',
      bankaAdi: 'Garanti BBVA',
      provider: 'paytr',
      subMerchantKey: '',
      subMerchantId: 'PTR-SUB-440192',
      kycOnayDurumu: 'Onaylandı',
      kycNotu: 'PayTR Pazaryeri alt üye işyeri aktivasyonu onaylı.',
      updatedAt: daysAgoIsoDate(12),
      approvedAt: daysAgoIsoDate(11),
      approvedBy: 'Selin Kaya (Muhasebe & Finans)',
    },
    {
      id: 'SM-1003',
      carrierUid: 'driver-kemal-arslan',
      carrierName: 'Kemal Arslan (Bireysel Taşıyıcı)',
      carrierRole: 'driver',
      mukellefiyetTuru: 'sahis',
      yasalUnvan: 'Kemal Arslan Nakliyat',
      vergiNoVeyaTckn: '45281936470',
      vergiDairesi: 'Nilüfer Vergi Dairesi',
      yetkiliAdSoyad: 'Kemal Arslan',
      yetkiliTckn: '45281936470',
      yetkiliTelefon: '+90 544 612 33 91',
      yetkiliEposta: 'kemal.arslan.nakliyat@gmail.com',
      yasalAdres: 'Üçevler Mah. Tanay Cad. No:8 Nilüfer / Bursa',
      iban: 'TR320010009999901234567890',
      bankaAdi: 'Ziraat Bankası',
      provider: 'iyzico',
      subMerchantKey: '',
      subMerchantId: '',
      kycOnayDurumu: 'Bekliyor',
      kycNotu: 'Vergi levhası ve imza beyannamesi finans birimi incelemesinde.',
      updatedAt: daysAgoIsoDate(2),
    },
    {
      id: 'SM-1004',
      carrierUid: 'driver-okan-celik',
      carrierName: 'Okan Çelik (Bireysel Sürücü)',
      carrierRole: 'driver',
      mukellefiyetTuru: 'bireysel',
      yasalUnvan: 'Okan Çelik',
      vergiNoVeyaTckn: '51829473612',
      vergiDairesi: 'Bornova Vergi Dairesi',
      yetkiliAdSoyad: 'Okan Çelik',
      yetkiliTckn: '51829473612',
      yetkiliTelefon: '+90 505 883 41 12',
      yetkiliEposta: 'okan.celik.tasima@outlook.com',
      yasalAdres: 'Kazımdirik Mah. 296 Sok. No:19 Bornova / İzmir',
      iban: 'TR440001500158007289412365',
      bankaAdi: 'VakıfBank',
      provider: 'paytr',
      subMerchantKey: '',
      subMerchantId: '',
      kycOnayDurumu: 'Eksik Evrak',
      kycNotu: 'İkametgah ve IBAN hesap doğrulama belgesi eksik. Kredi kartı tahsilatı kilitli.',
      updatedAt: daysAgoIsoDate(4),
    },
  ];

  const makeEntry = (cfg: {
    id: string;
    daysAgo: number;
    saat: string;
    ihaleKodu: string;
    guzergah: string;
    musteriUnvan: string;
    musteriVkn: string;
    tasiyiciUid: string;
    tasiyiciUnvan: string;
    tasiyiciIban: string;
    subMerchantRef: string;
    odemeYontemi: PaymentMethodType;
    odemeSaglayici: 'iyzico' | 'paytr' | 'banka_havale';
    sistemTutariTry: number;
    bankaEkstreTutariTry: number | null;
    mutabakatDurumu: ReconciliationStatus;
    havaleAciklamaKodu?: string;
    musteriDekontAdi?: string;
    musteriDekontRef?: string;
    musteriOdemeDurumu: string;
    teslimatOnaylandi: boolean;
    tasiyiciOdemeDurumu: CarrierPayoutStatus;
    tasiyiciOdemeDekontRef?: string;
    tasiyiciOdemeTarihi?: string;
    mutabakatOnaylayan?: string;
    komisyonFaturaId?: string;
    notlar?: string;
  }): ReconciliationLedgerEntry => {
    const islemTarihi = daysAgoIsoDate(cfg.daysAgo);
    const split = calculateMarketplaceSplit(cfg.sistemTutariTry);
    const disc = computeLedgerDiscrepancy(cfg.sistemTutariTry, cfg.bankaEkstreTutariTry);
    return {
      id: cfg.id,
      islemTarihi,
      islemSaati: cfg.saat,
      ihaleKodu: cfg.ihaleKodu,
      guzergah: cfg.guzergah,
      musteriUnvan: cfg.musteriUnvan,
      musteriVkn: cfg.musteriVkn,
      tasiyiciUid: cfg.tasiyiciUid,
      tasiyiciUnvan: cfg.tasiyiciUnvan,
      tasiyiciIban: cfg.tasiyiciIban,
      subMerchantRef: cfg.subMerchantRef,
      odemeYontemi: cfg.odemeYontemi,
      odemeSaglayici: cfg.odemeSaglayici,
      posValorTarihi:
        cfg.odemeYontemi === 'kredi_karti' ? addDaysToIsoDate(islemTarihi, 2) : undefined,
      sistemTutariTry: split.grossAmountTry,
      bankaEkstreTutariTry: cfg.bankaEkstreTutariTry,
      farkTutariTry: disc.farkTutariTry,
      tasiyiciHakEdisTry: split.carrierPayoutTry,
      platformKomisyonTry: split.platformCommissionTry,
      mutabakatDurumu: disc.hasDiscrepancy ? 'mutabakat_farki' : cfg.mutabakatDurumu,
      havaleAciklamaKodu: cfg.havaleAciklamaKodu,
      musteriDekontAdi: cfg.musteriDekontAdi,
      musteriDekontRef: cfg.musteriDekontRef,
      musteriOdemeDurumu: cfg.musteriOdemeDurumu,
      teslimatOnaylandi: cfg.teslimatOnaylandi,
      tasiyiciOdemeDurumu: cfg.tasiyiciOdemeDurumu,
      tasiyiciOdemeDekontRef: cfg.tasiyiciOdemeDekontRef,
      tasiyiciOdemeTarihi: cfg.tasiyiciOdemeTarihi,
      mutabakatOnaylayan: cfg.mutabakatOnaylayan,
      mutabakatOnayTarihi: cfg.mutabakatOnaylayan ? addDaysToIsoDate(islemTarihi, 1) : undefined,
      komisyonFaturaId: cfg.komisyonFaturaId,
      notlar: cfg.notlar,
    };
  };

  const ledgerEntries: ReconciliationLedgerEntry[] = [
    makeEntry({
      id: 'MUT-2026-001',
      daysAgo: 0,
      saat: '10:42',
      ihaleKodu: 'IHL-2026-1089',
      guzergah: 'İstanbul (Tuzla) → Ankara (Sincan)',
      musteriUnvan: 'Ege Demir Çelik Sanayi A.Ş.',
      musteriVkn: '3240198472',
      tasiyiciUid: 'carrier-anadolu-lojistik',
      tasiyiciUnvan: 'Anadolu Ekspres Lojistik A.Ş.',
      tasiyiciIban: 'TR330006100519786457841326',
      subMerchantRef: 'IYZ-SM-884291-TR',
      odemeYontemi: 'kredi_karti',
      odemeSaglayici: 'iyzico',
      sistemTutariTry: 48500,
      bankaEkstreTutariTry: null,
      mutabakatDurumu: 'mutabakat_bekliyor',
      musteriOdemeDurumu: 'POS Valör Bekleniyor (T+2)',
      teslimatOnaylandi: false,
      tasiyiciOdemeDurumu: 'emanette_bekliyor',
      notlar: 'iyzico Pazaryeri %95/%5 otomatik bölünmüş tahsilat; POS valörü bekleniyor.',
    }),
    makeEntry({
      id: 'MUT-2026-002',
      daysAgo: 1,
      saat: '14:15',
      ihaleKodu: 'IHL-2026-1084',
      guzergah: 'Bursa (Nilüfer) → İzmir (Aliağa)',
      musteriUnvan: 'Otomotiv Yan Sanayi Tedarik Ltd. Şti.',
      musteriVkn: '6490221840',
      tasiyiciUid: 'driver-kemal-arslan',
      tasiyiciUnvan: 'Kemal Arslan Nakliyat',
      tasiyiciIban: 'TR320010009999901234567890',
      subMerchantRef: 'HAVALE-MANUEL',
      odemeYontemi: 'havale_eft',
      odemeSaglayici: 'banka_havale',
      sistemTutariTry: 32400,
      bankaEkstreTutariTry: null,
      mutabakatDurumu: 'mutabakat_bekliyor',
      havaleAciklamaKodu: 'IHL-2026-1084',
      musteriDekontAdi: 'dekont_IHL-2026-1084_isbank.pdf',
      musteriDekontRef: 'EFT-904812773',
      musteriOdemeDurumu: 'Muhasebe Havale Onayı Bekliyor',
      teslimatOnaylandi: false,
      tasiyiciOdemeDurumu: 'emanette_bekliyor',
      notlar: 'Müşteri havale dekontu yüklendi; İş Bankası hesap hareketi ile eşleştirme bekliyor.',
    }),
    makeEntry({
      id: 'MUT-2026-003',
      daysAgo: 3,
      saat: '09:28',
      ihaleKodu: 'IHL-2026-1076',
      guzergah: 'Kocaeli (Gebze) → Gaziantep (Başpınar)',
      musteriUnvan: 'Anadolu Gıda Dağıtım A.Ş.',
      musteriVkn: '0680114930',
      tasiyiciUid: 'carrier-marmara-filo',
      tasiyiciUnvan: 'Marmara Filo Taşımacılık Ltd. Şti.',
      tasiyiciIban: 'TR560006200011200006297128',
      subMerchantRef: 'PTR-SUB-440192',
      odemeYontemi: 'havale_eft',
      odemeSaglayici: 'banka_havale',
      sistemTutariTry: 64250,
      bankaEkstreTutariTry: 64124.6,
      mutabakatDurumu: 'mutabakat_farki',
      havaleAciklamaKodu: 'IHL-2026-1076',
      musteriDekontAdi: 'dekont_IHL-2026-1076_garanti.pdf',
      musteriDekontRef: 'EFT-883719044',
      musteriOdemeDurumu: 'Mutabakat Farkı Tespit Edildi (-125,40 ₺)',
      teslimatOnaylandi: true,
      tasiyiciOdemeDurumu: 'odeme_bekliyor',
      notlar: 'Müşteri EFT masrafını tutardan düşmüş. 125,40 ₺ eksik tahsilat uyuşmazlığı!',
    }),
    makeEntry({
      id: 'MUT-2026-004',
      daysAgo: 5,
      saat: '16:50',
      ihaleKodu: 'IHL-2026-1068',
      guzergah: 'Tekirdağ (Çerkezköy) → Konya (OSB)',
      musteriUnvan: 'Trakya Tekstil İhracat A.Ş.',
      musteriVkn: '8590441289',
      tasiyiciUid: 'carrier-anadolu-lojistik',
      tasiyiciUnvan: 'Anadolu Ekspres Lojistik A.Ş.',
      tasiyiciIban: 'TR330006100519786457841326',
      subMerchantRef: 'IYZ-SM-884291-TR',
      odemeYontemi: 'kredi_karti',
      odemeSaglayici: 'iyzico',
      sistemTutariTry: 54000,
      bankaEkstreTutariTry: 54000,
      mutabakatDurumu: 'mutabik',
      musteriOdemeDurumu: 'Tahsilat Mutabık (iyzico Split)',
      teslimatOnaylandi: true,
      tasiyiciOdemeDurumu: 'odendi',
      tasiyiciOdemeDekontRef: 'IYZ-PAYOUT-773920',
      tasiyiciOdemeTarihi: daysAgoIsoDate(3),
      mutabakatOnaylayan: 'Selin Kaya',
      komisyonFaturaId: 'KMF-2026-001',
    }),
    makeEntry({
      id: 'MUT-2026-005',
      daysAgo: 8,
      saat: '11:05',
      ihaleKodu: 'IHL-2026-1055',
      guzergah: 'Mersin (Liman) → Kayseri (OSB)',
      musteriUnvan: 'Akdeniz Kimya ve Plastik San. A.Ş.',
      musteriVkn: '0210993412',
      tasiyiciUid: 'carrier-marmara-filo',
      tasiyiciUnvan: 'Marmara Filo Taşımacılık Ltd. Şti.',
      tasiyiciIban: 'TR560006200011200006297128',
      subMerchantRef: 'PTR-SUB-440192',
      odemeYontemi: 'havale_eft',
      odemeSaglayici: 'banka_havale',
      sistemTutariTry: 38600,
      bankaEkstreTutariTry: 38600,
      mutabakatDurumu: 'mutabik',
      havaleAciklamaKodu: 'IHL-2026-1055',
      musteriDekontAdi: 'dekont_IHL-2026-1055_akbank.pdf',
      musteriDekontRef: 'EFT-771294801',
      musteriOdemeDurumu: 'Havale Mutabık',
      teslimatOnaylandi: true,
      tasiyiciOdemeDurumu: 'odeme_bekliyor',
      mutabakatOnaylayan: 'Selin Kaya',
      komisyonFaturaId: 'KMF-2026-002',
      notlar: 'Teslimat alıcı tarafından onaylandı. %95 net hak ediş (36.670,00 ₺) taşıyıcı EFT bekliyor.',
    }),
    makeEntry({
      id: 'MUT-2026-006',
      daysAgo: 14,
      saat: '13:30',
      ihaleKodu: 'IHL-2026-1041',
      guzergah: 'İzmir (Kemalpaşa) → İstanbul (Hadımköy)',
      musteriUnvan: 'Ege Seramik ve Yapı Malzemeleri A.Ş.',
      musteriVkn: '3250678123',
      tasiyiciUid: 'carrier-marmara-filo',
      tasiyiciUnvan: 'Marmara Filo Taşımacılık Ltd. Şti.',
      tasiyiciIban: 'TR560006200011200006297128',
      subMerchantRef: 'PTR-SUB-440192',
      odemeYontemi: 'kredi_karti',
      odemeSaglayici: 'paytr',
      sistemTutariTry: 41800.5,
      bankaEkstreTutariTry: 41799.65,
      mutabakatDurumu: 'mutabakat_farki',
      musteriOdemeDurumu: 'Mutabakat Farkı Tespit Edildi (-0,85 ₺)',
      teslimatOnaylandi: true,
      tasiyiciOdemeDurumu: 'odeme_bekliyor',
      notlar: 'PayTR valör ekstresinde 0,85 ₺ kuruş yuvarlama farkı mevcut. Kontrol gerekli.',
    }),
    makeEntry({
      id: 'MUT-2026-007',
      daysAgo: 21,
      saat: '15:18',
      ihaleKodu: 'IHL-2026-1029',
      guzergah: 'Adana (Hacı Sabancı OSB) → Eskişehir',
      musteriUnvan: 'Çukurova Tarım Makineleri Ltd. Şti.',
      musteriVkn: '2630519402',
      tasiyiciUid: 'carrier-anadolu-lojistik',
      tasiyiciUnvan: 'Anadolu Ekspres Lojistik A.Ş.',
      tasiyiciIban: 'TR330006100519786457841326',
      subMerchantRef: 'IYZ-SM-884291-TR',
      odemeYontemi: 'kredi_karti',
      odemeSaglayici: 'iyzico',
      sistemTutariTry: 72000,
      bankaEkstreTutariTry: 72000,
      mutabakatDurumu: 'mutabik',
      musteriOdemeDurumu: 'Tahsilat Mutabık (iyzico Split)',
      teslimatOnaylandi: true,
      tasiyiciOdemeDurumu: 'odendi',
      tasiyiciOdemeDekontRef: 'IYZ-PAYOUT-691204',
      tasiyiciOdemeTarihi: daysAgoIsoDate(19),
      mutabakatOnaylayan: 'Selin Kaya',
      komisyonFaturaId: 'KMF-2026-003',
    }),
    makeEntry({
      id: 'MUT-2026-008',
      daysAgo: 31,
      saat: '10:05',
      ihaleKodu: 'IHL-2026-1012',
      guzergah: 'Samsun (Tekkeköy) → Ankara (Ostim)',
      musteriUnvan: 'Karadeniz Orman Ürünleri A.Ş.',
      musteriVkn: '5090837124',
      tasiyiciUid: 'carrier-anadolu-lojistik',
      tasiyiciUnvan: 'Anadolu Ekspres Lojistik A.Ş.',
      tasiyiciIban: 'TR330006100519786457841326',
      subMerchantRef: 'IYZ-SM-884291-TR',
      odemeYontemi: 'havale_eft',
      odemeSaglayici: 'banka_havale',
      sistemTutariTry: 29500,
      bankaEkstreTutariTry: 29500,
      mutabakatDurumu: 'mutabik',
      havaleAciklamaKodu: 'IHL-2026-1012',
      musteriDekontAdi: 'dekont_IHL-2026-1012_ziraat.pdf',
      musteriDekontRef: 'EFT-640192831',
      musteriOdemeDurumu: 'Havale Mutabık',
      teslimatOnaylandi: true,
      tasiyiciOdemeDurumu: 'odendi',
      tasiyiciOdemeDekontRef: 'EFT-OUT-552819',
      tasiyiciOdemeTarihi: daysAgoIsoDate(29),
      mutabakatOnaylayan: 'Selin Kaya',
      komisyonFaturaId: 'KMF-2026-004',
    }),
  ];

  const buildInvoiceFromEntry = (
    id: string,
    entry: ReconciliationLedgerEntry,
    vkn: string,
    durum: CommissionInvoiceStatus,
    faturaNo?: string
  ): CommissionInvoiceRecord => {
    const split = calculateMarketplaceSplit(entry.sistemTutariTry);
    return {
      id,
      ledgerEntryId: entry.id,
      ihaleKodu: entry.ihaleKodu,
      islemTarihi: entry.islemTarihi,
      musteriUnvan: entry.musteriUnvan,
      tasiyiciUnvan: entry.tasiyiciUnvan,
      tasiyiciVkn: vkn,
      toplamIhaleTutariTry: split.grossAmountTry,
      komisyonOraniYuzde: 5,
      matrahTry: split.commissionVatExclTry,
      kdvOraniYuzde: 20,
      kdvTutariTry: split.commissionVatTry,
      toplamKomisyonTry: split.platformCommissionTry,
      durum,
      faturaNo,
      ettn: faturaNo ? `ETTN-${entry.ihaleKodu}-TR2026` : undefined,
      kesimTarihi: faturaNo ? entry.islemTarihi : undefined,
      kesenPersonel: faturaNo ? 'Selin Kaya (Muhasebe & Finans)' : undefined,
    };
  };

  const commissionInvoices: CommissionInvoiceRecord[] = [
    buildInvoiceFromEntry('KMF-2026-001', ledgerEntries[3], '0690482315', 'kesilecek'),
    buildInvoiceFromEntry('KMF-2026-002', ledgerEntries[4], '6120394811', 'kesilecek'),
    buildInvoiceFromEntry('KMF-2026-003', ledgerEntries[6], '0690482315', 'kesildi', 'YDP2026000001029'),
    buildInvoiceFromEntry('KMF-2026-004', ledgerEntries[7], '0690482315', 'kesildi', 'YDP2026000001012'),
  ];

  const auditLogs: FinancialAuditEntry[] = [
    {
      id: 'FIN-LOG-INIT-002',
      createdAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
      actorName: 'Selin Kaya',
      actorDepartment: 'Muhasebe ve Finans Departmanı',
      actionType: 'MUTABAKAT_ONAY',
      summary: 'IHL-2026-1055 banka havalesi (38.600,00 ₺) İş Bankası ekstresiyle eşleştirildi.',
      targetRef: 'IHL-2026-1055',
      amountTry: 38600,
      ipAddress: '192.168.10.24',
      previousHash: 'a91f48e03c22b6d1785900e1432c8b02',
      integrityHash: 'e48d21b90f773a159c8042ab716e3c91',
    },
    {
      id: 'FIN-LOG-INIT-001',
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
      actorName: 'Selin Kaya',
      actorDepartment: 'Muhasebe ve Finans Departmanı',
      actionType: 'KYC_KARAR',
      summary: 'Anadolu Ekspres Lojistik A.Ş. için BDDK Alt Üye İşyeri (IYZ-SM-884291-TR) onaylandı.',
      targetRef: 'SM-1001',
      ipAddress: '192.168.10.24',
      previousHash: 'GENESIS-FINANCE-6493',
      integrityHash: 'a91f48e03c22b6d1785900e1432c8b02',
    },
  ];

  return {
    subMerchants,
    ledgerEntries,
    commissionInvoices,
    auditLogs,
    reconciliationWindowDays: 40,
  };
}

export function loadBddkFinanceState(): BddkFinanceState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = createInitialBddkFinanceState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw) as Partial<BddkFinanceState>;
    const fallback = createInitialBddkFinanceState();
    return {
      subMerchants: Array.isArray(parsed.subMerchants) ? parsed.subMerchants : fallback.subMerchants,
      ledgerEntries: Array.isArray(parsed.ledgerEntries)
        ? parsed.ledgerEntries
        : fallback.ledgerEntries,
      commissionInvoices: Array.isArray(parsed.commissionInvoices)
        ? parsed.commissionInvoices
        : fallback.commissionInvoices,
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : fallback.auditLogs,
      reconciliationWindowDays:
        typeof parsed.reconciliationWindowDays === 'number' ? parsed.reconciliationWindowDays : 40,
    };
  } catch {
    return createInitialBddkFinanceState();
  }
}

export function saveBddkFinanceState(state: BddkFinanceState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bddk-finance-updated'));
    }
  } catch {
    // storage quota ignored
  }
}

export function upsertCarrierSubMerchantProfile(profile: SubMerchantProfile): BddkFinanceState {
  const state = loadBddkFinanceState();
  const idx = state.subMerchants.findIndex(
    (s) => s.id === profile.id || (profile.carrierUid && s.carrierUid === profile.carrierUid)
  );
  const nextList = [...state.subMerchants];
  if (idx >= 0) {
    nextList[idx] = { ...nextList[idx], ...profile, updatedAt: new Date().toISOString().slice(0, 10) };
  } else {
    nextList.unshift({ ...profile, updatedAt: new Date().toISOString().slice(0, 10) });
  }
  const nextState: BddkFinanceState = { ...state, subMerchants: nextList };
  saveBddkFinanceState(nextState);
  return nextState;
}

export function findCarrierSubMerchantProfile(
  state: BddkFinanceState,
  carrierUid?: string | null,
  carrierName?: string | null
): SubMerchantProfile | null {
  if (carrierUid) {
    const byUid = state.subMerchants.find((s) => s.carrierUid === carrierUid);
    if (byUid) return byUid;
  }
  if (carrierName) {
    const norm = carrierName.trim().toLowerCase();
    const byName = state.subMerchants.find(
      (s) =>
        s.carrierName.toLowerCase().includes(norm) ||
        norm.includes(s.carrierName.toLowerCase()) ||
        s.yasalUnvan.toLowerCase().includes(norm)
    );
    if (byName) return byName;
  }
  return null;
}

export function appendHybridPaymentToLedger(params: {
  loadId: string;
  ihaleKodu: string;
  guzergah: string;
  musteriUnvan: string;
  musteriVkn: string;
  tasiyiciUid: string;
  tasiyiciUnvan: string;
  tasiyiciIban: string;
  subMerchantRef: string;
  odemeYontemi: PaymentMethodType;
  odemeSaglayici: 'iyzico' | 'paytr' | 'banka_havale';
  sistemTutariTry: number;
  havaleAciklamaKodu?: string;
  musteriDekontAdi?: string;
  musteriDekontRef?: string;
}): { state: BddkFinanceState; entry: ReconciliationLedgerEntry } {
  const state = loadBddkFinanceState();
  const split = calculateMarketplaceSplit(params.sistemTutariTry);
  const now = new Date();
  const islemTarihi = now.toISOString().slice(0, 10);
  const islemSaati = now.toTimeString().slice(0, 5);
  const entry: ReconciliationLedgerEntry = {
    id: `MUT-${now.getFullYear()}-${String(state.ledgerEntries.length + 1).padStart(3, '0')}`,
    islemTarihi,
    islemSaati,
    ihaleKodu: params.ihaleKodu,
    loadId: params.loadId,
    guzergah: params.guzergah,
    musteriUnvan: params.musteriUnvan,
    musteriVkn: params.musteriVkn || 'Belirtilmedi',
    tasiyiciUid: params.tasiyiciUid,
    tasiyiciUnvan: params.tasiyiciUnvan,
    tasiyiciIban: params.tasiyiciIban || 'Tanımlanmadı',
    subMerchantRef: params.subMerchantRef || 'HAVALE-MANUEL',
    odemeYontemi: params.odemeYontemi,
    odemeSaglayici: params.odemeSaglayici,
    posValorTarihi:
      params.odemeYontemi === 'kredi_karti' ? addDaysToIsoDate(islemTarihi, 2) : undefined,
    sistemTutariTry: split.grossAmountTry,
    bankaEkstreTutariTry: null,
    farkTutariTry: 0,
    tasiyiciHakEdisTry: split.carrierPayoutTry,
    platformKomisyonTry: split.platformCommissionTry,
    mutabakatDurumu: 'mutabakat_bekliyor',
    havaleAciklamaKodu: params.havaleAciklamaKodu,
    musteriDekontAdi: params.musteriDekontAdi,
    musteriDekontRef: params.musteriDekontRef,
    musteriOdemeDurumu:
      params.odemeYontemi === 'kredi_karti'
        ? `POS Valör Bekleniyor (${params.odemeSaglayici.toUpperCase()} %95/%5 Split)`
        : 'Muhasebe Havale Onayı Bekliyor',
    teslimatOnaylandi: false,
    tasiyiciOdemeDurumu: 'emanette_bekliyor',
    notlar:
      params.odemeYontemi === 'kredi_karti'
        ? 'Müşteri kredi kartı ödemesi Pazaryeri Split (%95 Taşıyıcı / %5 Komisyon) ile alındı.'
        : `Müşteri banka havalesi dekontu yüklendi (Açıklama Kodu: ${params.havaleAciklamaKodu}).`,
  };

  const nextState: BddkFinanceState = {
    ...state,
    ledgerEntries: [entry, ...state.ledgerEntries],
  };
  saveBddkFinanceState(nextState);
  return { state: nextState, entry };
}

/**
 * Onaylanmış finansal kayıtlar SİLİNEMEZ; yalnızca negatif Ters Kayıt (İade/Düzeltme Kaydı) üretilir.
 */
export function buildReversalEntry(
  original: ReconciliationLedgerEntry,
  reason: string,
  actorName: string
): ReconciliationLedgerEntry {
  const now = new Date();
  return {
    id: `TERS-${now.getFullYear()}-${String(Date.now()).slice(-4)}`,
    islemTarihi: now.toISOString().slice(0, 10),
    islemSaati: now.toTimeString().slice(0, 5),
    ihaleKodu: `${original.ihaleKodu}-TERS`,
    loadId: original.loadId,
    guzergah: `[TERS KAYIT] ${original.guzergah}`,
    musteriUnvan: original.musteriUnvan,
    musteriVkn: original.musteriVkn,
    tasiyiciUid: original.tasiyiciUid,
    tasiyiciUnvan: original.tasiyiciUnvan,
    tasiyiciIban: original.tasiyiciIban,
    subMerchantRef: original.subMerchantRef,
    odemeYontemi: original.odemeYontemi,
    odemeSaglayici: original.odemeSaglayici,
    sistemTutariTry: round2(-Math.abs(original.sistemTutariTry)),
    bankaEkstreTutariTry:
      original.bankaEkstreTutariTry !== null
        ? round2(-Math.abs(original.bankaEkstreTutariTry))
        : round2(-Math.abs(original.sistemTutariTry)),
    farkTutariTry: 0,
    tasiyiciHakEdisTry: round2(-Math.abs(original.tasiyiciHakEdisTry)),
    platformKomisyonTry: round2(-Math.abs(original.platformKomisyonTry)),
    mutabakatDurumu: 'ters_kayit',
    musteriOdemeDurumu: `Ters Kayıt (İade/Düzeltme) — ${actorName}`,
    teslimatOnaylandi: false,
    tasiyiciOdemeDurumu: 'ters_kayit',
    mutabakatOnaylayan: actorName,
    mutabakatOnayTarihi: now.toISOString().slice(0, 10),
    isReversal: true,
    reversedEntryId: original.id,
    reversalReason: reason,
    notlar: `Asıl Kayıt: ${original.id} | Gerekçe: ${reason}`,
  };
}
