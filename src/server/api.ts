import crypto from 'crypto';
import { and, asc, desc, eq, inArray, ne, or, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  adminLedger,
  assignments,
  contracts,
  customDepartments,
  drivers,
  invoices,
  jobMessages,
  leads,
  liveLocations,
  loadRequests,
  notifications,
  offers,
  roleAuditLog,
  settlements,
  trips,
  users,
  vehicles,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { requireAdmin, requireAuth } from '../middleware/auth.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import firebaseAppletConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { isNewLoadBroadcastNotification } from '../lib/notifications.ts';
import {
  buildCargoDetails,
  generateEntityCode,
  isDriverRole,
  normalizePhoneE164,
  resolveEntityCode,
  toAssignmentBridgeStatus,
  toVehicleStatus,
} from '../lib/identifiers.ts';
import { aiAssistantRouter } from './ai-assistant.ts';

async function pushNotification(
  userId: number | null | undefined,
  title: string,
  body: string,
  link = '/panel'
) {
  if (!userId) return;
  try {
    await db.insert(notifications).values({ userId, title, body, link });
  } catch (err) {
    console.error('Failed to push notification:', err);
  }
}

const PLATFORM_COMMISSION_RATE = 0.05; // %5 platform komisyonu
const ANTI_SNIPING_THRESHOLD_MS = 60_000; // Son 60 saniye
const ANTI_SNIPING_EXTENSION_MS = 60_000; // +60 saniye uzatma
const DELIVERY_PROXIMITY_RADIUS_M = 500; // 500 metre GPS yakınlık yarıçapı

function generateDistinctPinPair(): { pickupPin: string; deliveryPin: string } {
  const pickupPin = String(crypto.randomInt(100000, 1000000));
  let deliveryPin = String(crypto.randomInt(100000, 1000000));
  while (deliveryPin === pickupPin) {
    deliveryPin = String(crypto.randomInt(100000, 1000000));
  }
  return { pickupPin, deliveryPin };
}

function extractSixDigitPinFromInput(
  rawInput: string,
  expectedStage: 'PICKUP' | 'DELIVERY',
  expectedLoadId: string
): string | null {
  const trimmed = rawInput.trim();
  if (/^\d{6}$/.test(trimmed)) return trimmed;
  // QR payload format: YUKDEPOSU:PICKUP:<loadId>:<6-digit-pin>
  const qrMatch = /^YUKDEPOSU:(PICKUP|DELIVERY):([0-9a-fA-F-]+):(\d{6})$/.exec(trimmed);
  if (qrMatch) {
    if (qrMatch[1] !== expectedStage || qrMatch[2].toLowerCase() !== expectedLoadId.toLowerCase()) {
      return null;
    }
    return qrMatch[3];
  }
  return null;
}

function timingSafePinMatch(expected: string | null | undefined, candidate: string | null): boolean {
  if (!expected || !candidate) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(candidate, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizeVehicleCategory(v?: string | null): string {
  const raw = (v ?? '').trim().toLowerCase();
  if (!raw) return '';
  if (raw === 'kapali_van' || raw === 'panelvan') return 'panelvan';
  if (raw === 'kamyon_kucuk' || raw === 'kamyon_orta' || raw === 'kamyon_buyuk' || raw === 'kamyon') {
    return 'kamyon';
  }
  if (raw === 'kamyonet' || raw === 'pickup') return 'kamyonet';
  return raw;
}

function vehicleMatchesLoadCriteria(
  veh: {
    vehicleType?: string | null;
    brandModel?: string | null;
    loadCapacityKg?: number | null;
    loadLengthCm?: number | null;
    loadWidthCm?: number | null;
    loadHeightCm?: number | null;
  },
  load: {
    vehicleType: string;
    weightKg?: number | null;
    lengthCm?: number | null;
    widthCm?: number | null;
    heightCm?: number | null;
  }
): { ok: boolean; reason?: string } {
  const reqType = (load.vehicleType || '').trim().toLowerCase();
  if (reqType && reqType !== 'hepsi') {
    const vehType = (veh.vehicleType || '').trim().toLowerCase();
    const vehText = `${vehType} ${(veh.brandModel || '').toLowerCase()}`;
    const exactOrFamilyMatch =
      vehType === reqType ||
      normalizeVehicleCategory(vehType) === normalizeVehicleCategory(reqType) ||
      (vehType === '' && vehText.includes(normalizeVehicleCategory(reqType)));

    if (!exactOrFamilyMatch) {
      return {
        ok: false,
        reason: `Araç tipi uyuşmuyor (İstenen: ${load.vehicleType}, kayıtlı araç tipi: ${veh.vehicleType || 'belirtilmemiş'}).`,
      };
    }
  }

  if (
    typeof load.weightKg === 'number' &&
    load.weightKg > 0 &&
    typeof veh.loadCapacityKg === 'number' &&
    veh.loadCapacityKg > 0 &&
    veh.loadCapacityKg < load.weightKg
  ) {
    return {
      ok: false,
      reason: `Araç tonaj kapasitesi (${veh.loadCapacityKg} kg) yük ağırlığından (${load.weightKg} kg) düşük.`,
    };
  }

  if (
    typeof load.lengthCm === 'number' &&
    load.lengthCm > 0 &&
    typeof veh.loadLengthCm === 'number' &&
    veh.loadLengthCm > 0 &&
    veh.loadLengthCm < load.lengthCm
  ) {
    return {
      ok: false,
      reason: `Araç kasa uzunluğu (${veh.loadLengthCm} cm) yük uzunluğundan (${load.lengthCm} cm) kısa.`,
    };
  }

  if (
    typeof load.widthCm === 'number' &&
    load.widthCm > 0 &&
    typeof veh.loadWidthCm === 'number' &&
    veh.loadWidthCm > 0 &&
    veh.loadWidthCm < load.widthCm
  ) {
    return {
      ok: false,
      reason: `Araç kasa genişliği (${veh.loadWidthCm} cm) yük genişliğinden (${load.widthCm} cm) dar.`,
    };
  }

  if (
    typeof load.heightCm === 'number' &&
    load.heightCm > 0 &&
    typeof veh.loadHeightCm === 'number' &&
    veh.loadHeightCm > 0 &&
    veh.loadHeightCm < load.heightCm
  ) {
    return {
      ok: false,
      reason: `Araç kasa yüksekliği (${veh.loadHeightCm} cm) yük yüksekliğinden (${load.heightCm} cm) alçak.`,
    };
  }

  return { ok: true };
}

function getMinimumNextBid(currentLowest: number): { minStep: number; maxAllowedBid: number } {
  const minStep = Math.max(50, Math.ceil(currentLowest * 0.02));
  return {
    minStep,
    maxAllowedBid: Math.max(1, currentLowest - minStep),
  };
}

async function checkCarrierBidEligibility(
  user: typeof users.$inferSelect,
  load: typeof loadRequests.$inferSelect,
  selectedVehicleId?: string | null
): Promise<{
  eligible: boolean;
  reason?: string;
  missingDocs: string[];
  matchedVehicle: (typeof vehicles.$inferSelect) | null;
}> {
  if (user.role === 'admin') {
    return { eligible: true, missingDocs: [], matchedVehicle: null };
  }

  const missingDocs: string[] = [];
  const allDocsApproved =
    user.documentsVerified === 1 ||
    (user.srcApproved === 1 && user.psikoteknikApproved === 1 && user.ruhsatK1K2Approved === 1);

  if (!allDocsApproved) {
    if (user.srcApproved !== 1) missingDocs.push('SRC');
    if (user.psikoteknikApproved !== 1) missingDocs.push('Psikoteknik');
    if (user.ruhsatK1K2Approved !== 1) missingDocs.push('Ruhsat / K1-K2');
    return {
      eligible: false,
      missingDocs,
      matchedVehicle: null,
      reason: `Teklif verebilmek için evraklarınızın (${missingDocs.join(', ')}) Admin tarafından onaylanmış olması gerekir.`,
    };
  }

  const myVehicles = await db
    .select()
    .from(vehicles)
    .where(eq(vehicles.carrierId, user.id));

  if (myVehicles.length === 0) {
    return {
      eligible: false,
      missingDocs: [],
      matchedVehicle: null,
      reason:
        'Teklif verebilmek için Filom sayfasından yükün araç tipi ve tonaj/hacim kriterine uygun en az bir araç tanımlamanız gerekir.',
    };
  }

  const pool = selectedVehicleId
    ? myVehicles.filter((v) => v.id === selectedVehicleId)
    : myVehicles;

  if (selectedVehicleId && pool.length === 0) {
    return {
      eligible: false,
      missingDocs: [],
      matchedVehicle: null,
      reason: 'Seçilen araç filonuzda bulunamadı.',
    };
  }

  let firstFailureReason = 'Filonuzdaki araçlar bu yükün araç tipi veya tonaj/hacim kriterine uymuyor.';
  for (const v of pool) {
    const check = vehicleMatchesLoadCriteria(v, load);
    if (check.ok) {
      return { eligible: true, missingDocs: [], matchedVehicle: v };
    }
    if (check.reason) firstFailureReason = check.reason;
  }

  return {
    eligible: false,
    missingDocs: [],
    matchedVehicle: null,
    reason: firstFailureReason,
  };
}

async function triggerDeliverySettlementInTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  load: typeof loadRequests.$inferSelect,
  deliveredAt: Date
): Promise<{
  created: boolean;
  settlement: (typeof settlements.$inferSelect) | null;
}> {
  const existingSettlement = await tx
    .select()
    .from(settlements)
    .where(eq(settlements.requestId, load.id))
    .limit(1);

  if (existingSettlement[0]) {
    return { created: false, settlement: existingSettlement[0] };
  }

  const contractRows = await tx
    .select()
    .from(contracts)
    .where(eq(contracts.requestId, load.id))
    .limit(1);

  const acceptedOfferRows = !contractRows[0]
    ? await tx
        .select()
        .from(offers)
        .where(and(eq(offers.requestId, load.id), eq(offers.status, 'accepted')))
        .limit(1)
    : [];

  const finalPrice =
    load.finalPrice ?? contractRows[0]?.price ?? acceptedOfferRows[0]?.price ?? 0;

  if (finalPrice <= 0) {
    return { created: false, settlement: null };
  }

  const commissionAmount = Math.round(finalPrice * PLATFORM_COMMISSION_RATE * 100) / 100;
  const netPayoutAmount = Math.round((finalPrice - commissionAmount) * 100) / 100;
  const settlementCode = generateEntityCode('STL', load.id);
  const requestCode = resolveEntityCode(load.requestCode, 'TLP', load.id);

  const insertedSettlement = await tx
    .insert(settlements)
    .values({
      settlementCode,
      requestId: load.id,
      requestCode,
      customerId: load.customerId,
      carrierId: load.assignedCarrierId ?? null,
      finalPrice,
      commissionRate: PLATFORM_COMMISSION_RATE,
      commissionAmount,
      netPayoutAmount,
      status: 'pending_payout',
      deliveredAt,
      notes: `Teslimat doğrulaması ile otomatik %5 komisyon ve %95 net hakediş oluşturuldu (${load.title}).`,
    })
    .returning();

  const existingInv = await tx
    .select({ id: invoices.id })
    .from(invoices)
    .where(eq(invoices.requestId, load.id))
    .limit(1);

  if (!existingInv[0]) {
    const inv = await tx
      .insert(invoices)
      .values({
        requestId: load.id,
        carrierId: load.assignedCarrierId ?? null,
        customerId: load.customerId,
        amount: finalPrice,
        source: 'auto_delivery',
        notes: `Teslimat tamamlama otomatik faturası (${settlementCode}): ${load.title}`,
      })
      .returning();

    await tx.insert(adminLedger).values({
      requestId: load.id,
      invoiceId: inv[0].id,
      carrierId: load.assignedCarrierId ?? null,
      amount: commissionAmount,
      description: `%5 platform komisyonu · Mutabakat ${settlementCode} (${load.title})`,
    });
  }

  return { created: true, settlement: insertedSettlement[0] ?? null };
}

export const apiRouter = Router();

// ==================== PUBLIC ROUTES ====================

apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'yuk-deposu-cloud-backend' });
});

apiRouter.use('/ai-assistant', aiAssistantRouter);

apiRouter.get('/public/firebase-config', (_req, res) => {
  const apiKey = firebaseAppletConfig.apiKey?.trim() || '';
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    apiKey,
    authDomain: firebaseAppletConfig.authDomain,
    projectId: firebaseAppletConfig.projectId,
    storageBucket: firebaseAppletConfig.storageBucket,
    messagingSenderId: firebaseAppletConfig.messagingSenderId,
    appId: firebaseAppletConfig.appId,
    firestoreDatabaseId: firebaseAppletConfig.firestoreDatabaseId,
    configured: Boolean(apiKey),
  });
});

function resolveServerMapsApiKey(): string {
  return (
    process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    ''
  );
}

apiRouter.get('/public/maps-config', (_req, res) => {
  const apiKey = resolveServerMapsApiKey();
  res.setHeader('Cache-Control', 'no-store');
  res.json({ apiKey, configured: Boolean(apiKey) });
});

// ==================== TCMB GÜNLÜK DÖVİZ KURU SERVİSİ ====================

const TCMB_TODAY_XML_URL = 'https://www.tcmb.gov.tr/kurlar/today.xml';
const TCMB_CACHE_TTL_MS = 15 * 60 * 1000;

interface TcmbRateSnapshot {
  eurToTry: number;
  usdToTry: number | null;
  tcmbBulletinDate: string;
  fetchedAt: string;
}

let cachedTcmbRate: { snapshot: TcmbRateSnapshot; expiresAt: number } | null = null;

function parseTcmbCurrencySelling(xml: string, code: 'EUR' | 'USD'): number | null {
  const blockRegex = new RegExp(
    `<Currency[^>]*CurrencyCode="${code}"[^>]*>([\\s\\S]*?)<\\/Currency>`,
    'i'
  );
  const blockMatch = blockRegex.exec(xml);
  if (!blockMatch) return null;
  const block = blockMatch[1];

  const forexMatch = /<ForexSelling>\s*([0-9]+(?:\.[0-9]+)?)\s*<\/ForexSelling>/i.exec(block);
  const banknoteMatch = /<BanknoteSelling>\s*([0-9]+(?:\.[0-9]+)?)\s*<\/BanknoteSelling>/i.exec(block);
  const raw = forexMatch?.[1] || banknoteMatch?.[1];
  if (!raw) return null;

  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed <= 1 || parsed >= 10000) return null;
  return Math.round(parsed * 10000) / 10000;
}

function parseTcmbBulletinDate(xml: string): string {
  const tarihMatch = /<Tarih_Date[^>]*Tarih="([0-9./-]{8,16})"/i.exec(xml);
  if (tarihMatch?.[1]) return tarihMatch[1];
  const dateMatch = /<Tarih_Date[^>]*Date="([0-9./-]{8,16})"/i.exec(xml);
  if (dateMatch?.[1]) return dateMatch[1];
  return new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul' }).format(new Date());
}

apiRouter.get('/exchange-rates/tcmb', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const force = req.query.force === '1' || req.query.force === 'true';

  if (!force && cachedTcmbRate && Date.now() < cachedTcmbRate.expiresAt) {
    return res.json({
      ok: true,
      cached: true,
      ...cachedTcmbRate.snapshot,
    });
  }

  try {
    const tcmbRes = await fetchWithTimeout(
      TCMB_TODAY_XML_URL,
      {
        method: 'GET',
        headers: {
          Accept: 'application/xml, text/xml;q=0.9, */*;q=0.8',
          'User-Agent': 'YukDeposu-Web/1.0 (https://yukdeposu.com)',
        },
      },
      6000
    );

    if (!tcmbRes.ok) {
      return res.json({
        ok: false,
        unavailable: true,
        error: `TCMB servisi HTTP ${tcmbRes.status} döndürdü.`,
        ...(cachedTcmbRate ? cachedTcmbRate.snapshot : {}),
      });
    }

    const xml = await tcmbRes.text();
    const eurToTry = parseTcmbCurrencySelling(xml, 'EUR');
    if (!eurToTry) {
      return res.json({
        ok: false,
        unavailable: true,
        error: 'TCMB bülteninde geçerli EUR kuru bulunamadı.',
        ...(cachedTcmbRate ? cachedTcmbRate.snapshot : {}),
      });
    }

    const usdToTry = parseTcmbCurrencySelling(xml, 'USD');
    const tcmbBulletinDate = parseTcmbBulletinDate(xml);
    const snapshot: TcmbRateSnapshot = {
      eurToTry,
      usdToTry,
      tcmbBulletinDate,
      fetchedAt: new Date().toISOString(),
    };
    cachedTcmbRate = {
      snapshot,
      expiresAt: Date.now() + TCMB_CACHE_TTL_MS,
    };

    return res.json({
      ok: true,
      cached: false,
      ...snapshot,
    });
  } catch {
    return res.json({
      ok: false,
      unavailable: true,
      error: 'TCMB günlük kur servisine şu an erişilemiyor (hafta sonu / resmi tatil veya ağ zaman aşımı).',
      ...(cachedTcmbRate ? cachedTcmbRate.snapshot : {}),
    });
  }
});

// ==================== BDDK PAZARYERİ ÖDEME ALTYAPISI (SUNUCU TARAFI) ====================

interface ServerGatewaySecrets {
  activeProvider: 'iyzico' | 'paytr';
  iyzicoMode: 'sandbox' | 'production';
  iyzicoApiKey: string;
  iyzicoSecretKey: string;
  paytrMode: 'sandbox' | 'production';
  paytrMerchantId: string;
  paytrMerchantKey: string;
  paytrMerchantSalt: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

const runtimeGatewaySecrets: ServerGatewaySecrets = {
  activeProvider: 'iyzico',
  iyzicoMode: process.env.IYZICO_MODE === 'production' ? 'production' : 'sandbox',
  iyzicoApiKey: process.env.IYZICO_API_KEY?.trim() || '',
  iyzicoSecretKey: process.env.IYZICO_SECRET_KEY?.trim() || '',
  paytrMode: process.env.PAYTR_MODE === 'production' ? 'production' : 'sandbox',
  paytrMerchantId: process.env.PAYTR_MERCHANT_ID?.trim() || '',
  paytrMerchantKey: process.env.PAYTR_MERCHANT_KEY?.trim() || '',
  paytrMerchantSalt: process.env.PAYTR_MERCHANT_SALT?.trim() || '',
  updatedAt: null,
  updatedBy: null,
};

const FINANCE_ADMIN_EMAIL = 'pedroalenzinho@gmail.com';

function maskSecretValue(val: string): string {
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 6) return '••••••';
  return `${trimmed.slice(0, 3)}••••••${trimmed.slice(-4)}`;
}

function getSafeGatewayConfigResponse() {
  return {
    activeProvider: runtimeGatewaySecrets.activeProvider,
    iyzico: {
      mode: runtimeGatewaySecrets.iyzicoMode,
      apiKeyConfigured: Boolean(runtimeGatewaySecrets.iyzicoApiKey),
      apiKeyMasked: maskSecretValue(runtimeGatewaySecrets.iyzicoApiKey),
      secretKeyConfigured: Boolean(runtimeGatewaySecrets.iyzicoSecretKey),
      secretKeyMasked: runtimeGatewaySecrets.iyzicoSecretKey ? '••••••••••••' : '',
      ready: Boolean(runtimeGatewaySecrets.iyzicoApiKey && runtimeGatewaySecrets.iyzicoSecretKey),
    },
    paytr: {
      mode: runtimeGatewaySecrets.paytrMode,
      merchantIdConfigured: Boolean(runtimeGatewaySecrets.paytrMerchantId),
      merchantIdMasked: maskSecretValue(runtimeGatewaySecrets.paytrMerchantId),
      merchantKeyConfigured: Boolean(runtimeGatewaySecrets.paytrMerchantKey),
      merchantSaltConfigured: Boolean(runtimeGatewaySecrets.paytrMerchantSalt),
      ready: Boolean(
        runtimeGatewaySecrets.paytrMerchantId &&
          runtimeGatewaySecrets.paytrMerchantKey &&
          runtimeGatewaySecrets.paytrMerchantSalt
      ),
    },
    commissionRatePercent: 5,
    carrierSharePercent: 95,
    updatedAt: runtimeGatewaySecrets.updatedAt,
    updatedBy: runtimeGatewaySecrets.updatedBy,
  };
}

async function verifyFinanceAdminBearer(authHeader?: string): Promise<{ email: string; uid: string } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = String(decoded.email || '').toLowerCase();
    const isAdminClaim = decoded.role === 'admin' || decoded.admin === true;
    if (email === FINANCE_ADMIN_EMAIL || isAdminClaim) {
      return { email: email || decoded.uid, uid: decoded.uid };
    }
    return null;
  } catch {
    return null;
  }
}

const gatewayConfigUpdateSchema = z.object({
  activeProvider: z.enum(['iyzico', 'paytr']).optional(),
  iyzicoMode: z.enum(['sandbox', 'production']).optional(),
  iyzicoApiKey: z.string().trim().max(180).optional(),
  iyzicoSecretKey: z.string().trim().max(180).optional(),
  paytrMode: z.enum(['sandbox', 'production']).optional(),
  paytrMerchantId: z.string().trim().max(80).optional(),
  paytrMerchantKey: z.string().trim().max(180).optional(),
  paytrMerchantSalt: z.string().trim().max(180).optional(),
});

apiRouter.get('/finance/gateway-config', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const admin = await verifyFinanceAdminBearer(req.headers.authorization);
  if (!admin) {
    return res.status(403).json({ error: 'Bu finansal altyapı ayarlarına yalnızca yetkili yöneticiler erişebilir.' });
  }
  return res.json(getSafeGatewayConfigResponse());
});

apiRouter.post('/finance/gateway-config', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const admin = await verifyFinanceAdminBearer(req.headers.authorization);
  if (!admin) {
    return res.status(403).json({ error: 'Ödeme altyapısı anahtarlarını güncelleme yetkiniz yok.' });
  }
  const parsed = gatewayConfigUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz ödeme altyapısı parametreleri.' });
  }

  const d = parsed.data;
  if (d.activeProvider) runtimeGatewaySecrets.activeProvider = d.activeProvider;
  if (d.iyzicoMode) runtimeGatewaySecrets.iyzicoMode = d.iyzicoMode;
  if (d.iyzicoApiKey) runtimeGatewaySecrets.iyzicoApiKey = d.iyzicoApiKey;
  if (d.iyzicoSecretKey) runtimeGatewaySecrets.iyzicoSecretKey = d.iyzicoSecretKey;
  if (d.paytrMode) runtimeGatewaySecrets.paytrMode = d.paytrMode;
  if (d.paytrMerchantId) runtimeGatewaySecrets.paytrMerchantId = d.paytrMerchantId;
  if (d.paytrMerchantKey) runtimeGatewaySecrets.paytrMerchantKey = d.paytrMerchantKey;
  if (d.paytrMerchantSalt) runtimeGatewaySecrets.paytrMerchantSalt = d.paytrMerchantSalt;
  runtimeGatewaySecrets.updatedAt = new Date().toISOString();
  runtimeGatewaySecrets.updatedBy = admin.email;

  return res.json(getSafeGatewayConfigResponse());
});

interface NominatimResultItem {
  place_id?: number;
  lat?: string;
  lon?: string;
  display_name?: string;
  name?: string;
  address?: Record<string, string | undefined>;
}

async function searchNominatimTurkey(
  query: string,
  lang: 'tr' | 'en',
  limit = 5
): Promise<
  Array<{
    id: string;
    mainText: string;
    secondaryText: string;
    fullText: string;
    lat: number;
    lng: number;
  }>
> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=tr&limit=${limit}&accept-language=${lang}&q=${encodeURIComponent(
    query
  )}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'YukDeposu/1.0 (https://yukdeposu.com; destek@yukdeposu.com)',
      Accept: 'application/json',
    },
  });
  if (!res.ok) return [];
  const items = (await res.json()) as NominatimResultItem[];
  if (!Array.isArray(items)) return [];

  return items
    .map((item, idx) => {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const fullText = (item.display_name || '').trim();
      if (!fullText) return null;
      const parts = fullText.split(',').map((p) => p.trim()).filter(Boolean);
      const mainText = (item.name || parts[0] || fullText).trim();
      const secondaryText = parts.slice(1, 4).join(', ');
      return {
        id: `osm-${item.place_id ?? idx}`,
        mainText,
        secondaryText,
        fullText,
        lat,
        lng,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
}

apiRouter.get('/public/geocode', async (req, res) => {
  const rawAddress = typeof req.query.address === 'string' ? req.query.address.trim() : '';
  const lang = req.query.lang === 'en' ? 'en' : 'tr';
  if (rawAddress.length < 3 || rawAddress.length > 300) {
    return res.status(400).json({ error: 'Geçerli bir teslimat adresi girin.' });
  }

  const apiKey = resolveServerMapsApiKey();
  const clientReferer = req.get('referer') || req.get('origin') || '';

  try {
    if (apiKey) {
      const headers: Record<string, string> = {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
      };
      if (clientReferer) {
        headers.Referer = clientReferer;
      }

      // 1. Primary: Modern Geocoding API v4 with Field Mask
      try {
        const v4Url = `https://geocode.googleapis.com/v4/geocode/address/${encodeURIComponent(
          rawAddress
        )}?regionCode=TR&languageCode=${lang}`;
        const v4Res = await fetch(v4Url, {
          method: 'GET',
          headers: {
            ...headers,
            'X-Goog-FieldMask': 'results.placeId,results.location,results.formattedAddress',
          },
        });

        if (v4Res.ok) {
          const data = (await v4Res.json()) as {
            results?: Array<{
              placeId?: string;
              formattedAddress?: string;
              location?: { latitude?: number; longitude?: number };
            }>;
          };
          const first = data.results?.[0];
          if (
            first?.location &&
            typeof first.location.latitude === 'number' &&
            typeof first.location.longitude === 'number'
          ) {
            return res.json({
              lat: first.location.latitude,
              lng: first.location.longitude,
              formattedAddress: first.formattedAddress || rawAddress,
              placeId: first.placeId || null,
              provider: 'google',
            });
          }
        }
      } catch {
        // Continue to Places API (New) / Nominatim fallback
      }

      // 2. Secondary: Places API (New) Text Search with Field Mask
      try {
        const placesRes = await fetch('https://places.googleapis.com/v1/places:searchText', {
          method: 'POST',
          headers: {
            ...headers,
            'Content-Type': 'application/json',
            'X-Goog-FieldMask':
              'places.id,places.location,places.formattedAddress,places.displayName',
          },
          body: JSON.stringify({
            textQuery: rawAddress,
            regionCode: 'TR',
            languageCode: lang,
            maxResultCount: 1,
          }),
        });

        if (placesRes.ok) {
          const pData = (await placesRes.json()) as {
            places?: Array<{
              id?: string;
              formattedAddress?: string;
              displayName?: { text?: string };
              location?: { latitude?: number; longitude?: number };
            }>;
          };
          const firstPlace = pData.places?.[0];
          if (
            firstPlace?.location &&
            typeof firstPlace.location.latitude === 'number' &&
            typeof firstPlace.location.longitude === 'number'
          ) {
            return res.json({
              lat: firstPlace.location.latitude,
              lng: firstPlace.location.longitude,
              formattedAddress:
                firstPlace.formattedAddress || firstPlace.displayName?.text || rawAddress,
              placeId: firstPlace.id || null,
              provider: 'google',
            });
          }
        }
      } catch {
        // Continue to OpenStreetMap Nominatim Türkiye fallback
      }
    }

    // 3. Resilient Fallback: OpenStreetMap Nominatim Türkiye
    const osmMatches = await searchNominatimTurkey(rawAddress, lang, 1);
    const firstOsm = osmMatches[0];
    if (firstOsm) {
      return res.json({
        lat: firstOsm.lat,
        lng: firstOsm.lng,
        formattedAddress: firstOsm.fullText,
        placeId: firstOsm.id,
        provider: 'nominatim',
      });
    }

    return res.status(404).json({ error: 'Adres haritada bulunamadı.' });
  } catch (err) {
    console.error('Geocode proxy failed:', err);
    return res.status(502).json({ error: 'Adres sorgulanırken bir hata oluştu.' });
  }
});

apiRouter.get('/public/autocomplete', async (req, res) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const lang = req.query.lang === 'en' ? 'en' : 'tr';
  if (rawQuery.length < 3 || rawQuery.length > 200) {
    return res.json({ suggestions: [], provider: 'none' });
  }

  const apiKey = resolveServerMapsApiKey();
  const clientReferer = req.get('referer') || req.get('origin') || '';

  if (apiKey) {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
      };
      if (clientReferer) {
        headers.Referer = clientReferer;
      }

      const gRes = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          input: rawQuery,
          includedRegionCodes: ['tr'],
          languageCode: lang,
        }),
      });

      if (gRes.ok) {
        const gData = (await gRes.json()) as {
          suggestions?: Array<{
            placePrediction?: {
              placeId?: string;
              text?: { text?: string };
              structuredFormat?: {
                mainText?: { text?: string };
                secondaryText?: { text?: string };
              };
            };
          }>;
        };
        const googleSuggestions = (gData.suggestions ?? [])
          .filter((s) => Boolean(s.placePrediction))
          .slice(0, 6)
          .map((s, idx) => {
            const p = s.placePrediction!;
            const fullText = p.text?.text || p.structuredFormat?.mainText?.text || '';
            return {
              id: p.placeId || `g-${idx}`,
              placeId: p.placeId || undefined,
              mainText: p.structuredFormat?.mainText?.text || fullText,
              secondaryText: p.structuredFormat?.secondaryText?.text || '',
              fullText,
            };
          })
          .filter((item) => item.fullText.length > 0);

        if (googleSuggestions.length > 0) {
          return res.json({ suggestions: googleSuggestions, provider: 'google' });
        }
      }
    } catch {
      // Fall through to OpenStreetMap Nominatim Türkiye
    }
  }

  try {
    const osmSuggestions = await searchNominatimTurkey(rawQuery, lang, 6);
    return res.json({ suggestions: osmSuggestions, provider: 'nominatim' });
  } catch {
    return res.json({ suggestions: [], provider: 'none' });
  }
});

apiRouter.get('/public/place-details', async (req, res) => {
  const placeId = typeof req.query.placeId === 'string' ? req.query.placeId.trim() : '';
  const lang = req.query.lang === 'en' ? 'en' : 'tr';
  if (!placeId || placeId.length > 200 || !/^[A-Za-z0-9_-]+$/.test(placeId)) {
    return res.status(400).json({ error: 'Geçersiz placeId.' });
  }

  const apiKey = resolveServerMapsApiKey();
  if (!apiKey) {
    return res.status(503).json({ error: 'Google Maps API anahtarı yapılandırılmamış.' });
  }

  const clientReferer = req.get('referer') || req.get('origin') || '';
  const headers: Record<string, string> = {
    'X-Goog-Api-Key': apiKey,
    'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
    'X-Goog-FieldMask': 'id,location,formattedAddress,displayName',
  };
  if (clientReferer) {
    headers.Referer = clientReferer;
  }

  try {
    const detailRes = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=${lang}`,
      { method: 'GET', headers }
    );
    if (!detailRes.ok) {
      return res.status(detailRes.status).json({ error: 'Yer detayı alınamadı.' });
    }
    const data = (await detailRes.json()) as {
      id?: string;
      formattedAddress?: string;
      displayName?: { text?: string };
      location?: { latitude?: number; longitude?: number };
    };
    if (
      typeof data.location?.latitude === 'number' &&
      typeof data.location?.longitude === 'number'
    ) {
      return res.json({
        lat: data.location.latitude,
        lng: data.location.longitude,
        formattedAddress: data.formattedAddress || data.displayName?.text || '',
        placeId: data.id || placeId,
        provider: 'google',
      });
    }
    return res.status(404).json({ error: 'Konum bilgisi bulunamadı.' });
  } catch {
    return res.status(502).json({ error: 'Yer detayı servisi yanıt vermiyor.' });
  }
});

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function downsamplePath(
  coords: Array<{ lat: number; lng: number }>,
  maxPoints = 600
): Array<{ lat: number; lng: number }> {
  if (coords.length <= maxPoints) return coords;
  const step = (coords.length - 1) / (maxPoints - 1);
  const out: Array<{ lat: number; lng: number }> = [];
  for (let i = 0; i < maxPoints - 1; i++) {
    out.push(coords[Math.round(i * step)]);
  }
  out.push(coords[coords.length - 1]);
  return out;
}

apiRouter.post('/public/route', async (req, res) => {
  const { origin, destination } = (req.body ?? {}) as {
    origin?: { lat?: number; lng?: number };
    destination?: { lat?: number; lng?: number };
  };
  if (
    typeof origin?.lat !== 'number' ||
    typeof origin?.lng !== 'number' ||
    typeof destination?.lat !== 'number' ||
    typeof destination?.lng !== 'number' ||
    !Number.isFinite(origin.lat) ||
    !Number.isFinite(origin.lng) ||
    !Number.isFinite(destination.lat) ||
    !Number.isFinite(destination.lng)
  ) {
    return res.status(400).json({ error: 'Geçerli başlangıç ve varış koordinatları gereklidir.' });
  }

  const apiKey = resolveServerMapsApiKey();
  const clientReferer = req.get('referer') || req.get('origin') || '';

  // 1. Primary: Google Routes API (computeRoutes) with strict 3-second timeout
  if (apiKey) {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline',
      };
      if (clientReferer) {
        headers.Referer = clientReferer;
      }

      const routeRes = await fetchWithTimeout(
        'https://routes.googleapis.com/directions/v2:computeRoutes',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            origin: {
              location: { latLng: { latitude: origin.lat, longitude: origin.lng } },
            },
            destination: {
              location: { latLng: { latitude: destination.lat, longitude: destination.lng } },
            },
            travelMode: 'DRIVE',
            routingPreference: 'TRAFFIC_AWARE',
          }),
        },
        3000
      );

      if (routeRes.ok) {
        const data = (await routeRes.json()) as {
          routes?: Array<{
            distanceMeters?: number;
            duration?: string;
            polyline?: { encodedPolyline?: string };
          }>;
        };
        const firstRoute = data.routes?.[0];
        if (typeof firstRoute?.distanceMeters === 'number') {
          return res.json({
            distanceMeters: firstRoute.distanceMeters,
            duration: firstRoute.duration ?? null,
            encodedPolyline: firstRoute.polyline?.encodedPolyline ?? null,
            path: null,
            provider: 'google',
          });
        }
      }
    } catch {
      // Timed out (>3s) or errored — immediately continue to OSRM fallback
    }
  }

  // 2. Fallback: Free OSRM Highway Routing API (GeoJSON road geometry + km + duration)
  try {
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson`;
    const osrmRes = await fetchWithTimeout(
      osrmUrl,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'YukDeposu-Web/1.0 (https://yukdeposu.com)',
        },
      },
      4000
    );

    if (osrmRes.ok) {
      const osrmData = (await osrmRes.json()) as {
        code?: string;
        routes?: Array<{
          distance?: number;
          duration?: number;
          geometry?: {
            type?: string;
            coordinates?: Array<[number, number]>;
          };
        }>;
      };
      const firstOsrm = osrmData.routes?.[0];
      if (typeof firstOsrm?.distance === 'number' && Number.isFinite(firstOsrm.distance)) {
        const rawCoords = Array.isArray(firstOsrm.geometry?.coordinates)
          ? firstOsrm.geometry.coordinates
              .filter(
                (pt): pt is [number, number] =>
                  Array.isArray(pt) &&
                  pt.length >= 2 &&
                  typeof pt[0] === 'number' &&
                  typeof pt[1] === 'number'
              )
              .map(([lng, lat]) => ({ lat, lng }))
          : [];
        const path = rawCoords.length >= 2 ? downsamplePath(rawCoords) : [origin, destination];
        const durationSecs =
          typeof firstOsrm.duration === 'number' && Number.isFinite(firstOsrm.duration)
            ? Math.max(60, Math.round(firstOsrm.duration))
            : Math.max(60, Math.round((firstOsrm.distance / 1000 / 70) * 3600));

        return res.json({
          distanceMeters: Math.round(firstOsrm.distance),
          duration: `${durationSecs}s`,
          encodedPolyline: null,
          path,
          provider: 'osrm',
        });
      }
    }
  } catch {
    // OSRM unavailable or timed out — fall through to instant Haversine x 1.25 estimate
  }

  // 3. Final Instant Fallback: Haversine great-circle distance × 1.25
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(destination.lat - origin.lat);
  const dLng = toRad(destination.lng - origin.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(origin.lat)) * Math.cos(toRad(destination.lat)) * Math.sin(dLng / 2) ** 2;
  const straightMeters = 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const roadMeters = Math.round(straightMeters * 1.25);
  const estSeconds = Math.max(60, Math.round((roadMeters / 1000 / 70) * 3600));
  return res.json({
    distanceMeters: roadMeters,
    duration: `${estSeconds}s`,
    encodedPolyline: null,
    path: [origin, destination],
    provider: 'estimate',
  });
});

apiRouter.get('/public/loads', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: loadRequests.id,
        title: loadRequests.title,
        vehicleType: loadRequests.vehicleType,
        pickupAddress: loadRequests.pickupAddress,
        deliveryAddress: loadRequests.deliveryAddress,
        weightKg: loadRequests.weightKg,
        status: loadRequests.status,
        createdAt: loadRequests.createdAt,
      })
      .from(loadRequests)
      .where(eq(loadRequests.status, 'open'))
      .orderBy(desc(loadRequests.createdAt))
      .limit(50);
    res.json(rows);
  } catch (err) {
    console.error('Failed to fetch public loads:', err);
    res.status(500).json({ error: 'Açık yük ilanları alınamadı.' });
  }
});

const leadSchema = z
  .object({
    full_name: z.string().trim().min(2).max(100),
    email: z.string().trim().max(255).email().optional().or(z.literal('')),
    phone: z.string().trim().max(30).optional().or(z.literal('')),
    message: z.string().trim().max(1000).optional().or(z.literal('')),
    website: z.string().max(200).optional(),
    source: z.string().max(50).optional(),
  })
  .refine(
    (d) => (d.email && d.email.length > 0) || (d.phone && d.phone.length > 0),
    { message: 'E-posta veya telefon zorunludur.' }
  );

apiRouter.post('/public/leads', async (req, res) => {
  const parsed = leadSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: parsed.error.issues[0]?.message || 'Geçersiz form verisi.' });
  }

  // Honeypot check
  if (parsed.data.website && parsed.data.website.trim().length > 0) {
    return res.json({ ok: true });
  }

  try {
    const inserted = await db
      .insert(leads)
      .values({
        fullName: parsed.data.full_name,
        email: parsed.data.email || null,
        phone: parsed.data.phone || null,
        message: parsed.data.message || null,
        source: parsed.data.source || 'landing',
        status: 'new',
      })
      .returning();
    res.status(201).json(inserted[0]);
  } catch (err) {
    console.error('Failed to save lead:', err);
    res.status(500).json({ error: 'İletişim talebi kaydedilemedi.' });
  }
});

// ==================== AUTH & PROFILE ====================

apiRouter.get('/auth/me', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  try {
    const phoneNorm = normalizePhoneE164(me.phone ?? null);
    const deviceId =
      typeof req.headers['x-device-id'] === 'string' && req.headers['x-device-id'].trim().length >= 4
        ? req.headers['x-device-id'].trim().slice(0, 128)
        : me.pairedDeviceId ?? null;

    if (phoneNorm || me.email) {
      const matched = await db
        .select()
        .from(drivers)
        .where(
          or(
            eq(drivers.driverUserId, me.id),
            ...(phoneNorm ? [eq(drivers.phoneNormalized, phoneNorm)] : []),
            sql`lower(${drivers.driverEmail}) = ${me.email.toLowerCase()}`
          )
        )
        .limit(1);

      if (matched[0]) {
        const drv = matched[0];
        const drvCode = resolveEntityCode(drv.driverCode, 'DRV', drv.id);
        if (drv.driverUserId !== me.id || (deviceId && drv.pairedDeviceId !== deviceId)) {
          await db
            .update(drivers)
            .set({
              driverUserId: me.id,
              driverCode: drvCode,
              pairedDeviceId: deviceId ?? drv.pairedDeviceId,
              pairedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(drivers.id, drv.id));
        }
        return res.json({
          ...me,
          driverCode: drvCode,
          linkedDriverId: drv.id,
          pairedDeviceId: deviceId ?? drv.pairedDeviceId ?? null,
        });
      }
    }

    return res.json({
      ...me,
      driverCode:
        me.driverCode ?? (me.role === 'surucu' ? resolveEntityCode(null, 'DRV', String(me.id)) : null),
    });
  } catch {
    return res.json(me);
  }
});

const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  fcmToken: z.string().trim().max(512).nullable().optional(),
  companyName: z.string().trim().max(200).nullable().optional(),
  taxNo: z.string().trim().max(50).nullable().optional(),
  taxOffice: z.string().trim().max(200).nullable().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  role: z.enum(['musteri', 'tasiyici', 'surucu']).optional(),
});

apiRouter.patch('/auth/profile', requireAuth, async (req: AuthRequest, res) => {
  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz profil verisi.' });
  }
  const current = req.dbUser!;

  // Admins keep admin role via self-service; role switches between musteri/tasiyici/surucu for non-admins
  const nextRole =
    current.role === 'admin'
      ? 'admin'
      : parsed.data.role ?? current.role;

  try {
    const nextPhoneNormalized =
      parsed.data.phone !== undefined ? normalizePhoneE164(parsed.data.phone) : undefined;
    const updated = await db
      .update(users)
      .set({
        ...(parsed.data.fullName !== undefined ? { fullName: parsed.data.fullName } : {}),
        ...(parsed.data.phone !== undefined
          ? { phone: parsed.data.phone, phoneNormalized: nextPhoneNormalized ?? null }
          : {}),
        ...(parsed.data.fcmToken !== undefined ? { fcmToken: parsed.data.fcmToken } : {}),
        ...(parsed.data.companyName !== undefined
          ? { companyName: parsed.data.companyName }
          : {}),
        ...(parsed.data.taxNo !== undefined ? { taxNo: parsed.data.taxNo } : {}),
        ...(parsed.data.taxOffice !== undefined ? { taxOffice: parsed.data.taxOffice } : {}),
        ...(parsed.data.address !== undefined ? { address: parsed.data.address } : {}),
        ...(nextRole === 'surucu' && !current.driverCode
          ? { driverCode: generateEntityCode('DRV', String(current.id)) }
          : {}),
        role: nextRole,
        updatedAt: new Date(),
      })
      .where(eq(users.id, current.id))
      .returning();

    if (nextRole !== current.role) {
      await db.insert(roleAuditLog).values({
        userId: current.id,
        action: 'self_role_switch',
        role: nextRole,
        changedBy: current.id,
      });
    }

    res.json(updated[0]);
  } catch (err) {
    console.error('Profile update failed:', err);
    res.status(500).json({ error: 'Profil güncellenemedi.' });
  }
});

// ==================== DASHBOARD & NOTIFICATIONS ====================

apiRouter.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, me.id))
      .orderBy(desc(notifications.createdAt))
      .limit(25);
    const filteredRows =
      me.role === 'musteri'
        ? rows.filter(
            (r) => !isNewLoadBroadcastNotification({ title: r.title, link: r.link })
          )
        : rows;
    res.json({
      items: filteredRows,
      unreadCount: filteredRows.filter((r) => r.isRead === 0).length,
    });
  } catch (err) {
    console.error('Failed to fetch notifications:', err);
    res.status(500).json({ error: 'Bildirimler alınamadı.' });
  }
});

apiRouter.post('/notifications/read', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  const id = typeof req.body?.id === 'string' ? req.body.id : null;
  try {
    if (id) {
      await db
        .update(notifications)
        .set({ isRead: 1 })
        .where(and(eq(notifications.id, id), eq(notifications.userId, me.id)));
    } else {
      await db
        .update(notifications)
        .set({ isRead: 1 })
        .where(eq(notifications.userId, me.id));
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Failed to mark notifications read:', err);
    res.status(500).json({ error: 'Bildirim durumu güncellenemedi.' });
  }
});

apiRouter.get('/dashboard/summary', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  try {
    const [allLoads, myOffers, myContracts, myVehicles, myDrivers, myInvoices, locs] =
      await Promise.all([
        db
          .select()
          .from(loadRequests)
          .where(
            me.role === 'admin'
              ? undefined
              : or(
                  eq(loadRequests.status, 'open'),
                  eq(loadRequests.customerId, me.id),
                  eq(loadRequests.assignedCarrierId, me.id),
                  eq(loadRequests.assignedDriverUserId, me.id),
                  sql`lower(${loadRequests.assignedDriverEmail}) = ${me.email.toLowerCase()}`
                )
          )
          .orderBy(desc(loadRequests.createdAt)),
        db.select().from(offers).where(eq(offers.carrierId, me.id)),
        db
          .select()
          .from(contracts)
          .where(
            me.role === 'admin'
              ? undefined
              : or(eq(contracts.customerId, me.id), eq(contracts.carrierId, me.id))
          ),
        db.select().from(vehicles).where(eq(vehicles.carrierId, me.id)),
        db.select().from(drivers).where(eq(drivers.carrierId, me.id)),
        db
          .select()
          .from(invoices)
          .where(
            me.role === 'admin'
              ? undefined
              : or(eq(invoices.customerId, me.id), eq(invoices.carrierId, me.id))
          ),
        db.select().from(liveLocations),
      ]);

    const myLoadIds = new Set(
      allLoads.filter((l) => l.customerId === me.id).map((l) => l.id)
    );
    const incomingPendingOffers =
      myLoadIds.size > 0
        ? await db
            .select()
            .from(offers)
            .where(
              and(
                inArray(offers.requestId, Array.from(myLoadIds)),
                eq(offers.status, 'pending')
              )
            )
        : [];

    const activeShipments = allLoads.filter(
      (l) =>
        (l.status === 'assigned' || l.status === 'in_transit') &&
        (me.role === 'admin' ||
          l.customerId === me.id ||
          l.assignedCarrierId === me.id ||
          l.assignedDriverUserId === me.id ||
          (l.assignedDriverEmail?.toLowerCase() === me.email.toLowerCase()))
    );

    const locMap = new Map(locs.map((loc) => [loc.carrierId, loc]));

    const isDriver = me.role === 'surucu';

    res.json({
      kpis: {
        openLoads: allLoads.filter((l) => l.status === 'open').length,
        myLoads: isDriver
          ? allLoads.filter(
              (l) =>
                l.assignedDriverUserId === me.id ||
                l.assignedDriverEmail?.toLowerCase() === me.email.toLowerCase()
            ).length
          : allLoads.filter((l) => l.customerId === me.id).length,
        activeShipments: activeShipments.length,
        completedJobs: allLoads.filter(
          (l) =>
            (l.status === 'delivered' || l.status === 'completed') &&
            (me.role === 'admin' ||
              l.customerId === me.id ||
              l.assignedCarrierId === me.id ||
              l.assignedDriverUserId === me.id ||
              (l.assignedDriverEmail?.toLowerCase() === me.email.toLowerCase()))
        ).length,
        pendingOffers: isDriver
          ? 0
          : me.role === 'tasiyici'
          ? myOffers.filter((o) => o.status === 'pending').length
          : incomingPendingOffers.length,
        unsignedContracts: isDriver
          ? 0
          : myContracts.filter((c) => !c.fullySignedAt).length,
        vehicleCount: isDriver ? 0 : myVehicles.length,
        driverCount: isDriver ? 0 : myDrivers.length,
        totalVolume: isDriver
          ? 0
          : myInvoices.reduce((s, inv) => s + Number(inv.amount), 0),
      },
      activeShipments: activeShipments.slice(0, 10).map((s) => ({
        ...s,
        liveLocation: s.assignedCarrierId
          ? locMap.get(s.assignedCarrierId) ?? null
          : null,
      })),
    });
  } catch (err) {
    console.error('Failed to build dashboard summary:', err);
    res.status(500).json({ error: 'Panel özeti alınamadı.' });
  }
});

// ==================== LOADS & OFFERS ====================

apiRouter.get('/loads', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  const scope = typeof req.query.scope === 'string' ? req.query.scope : 'all';
  const vehicleFilter =
    typeof req.query.vehicleType === 'string' ? req.query.vehicleType.trim() : '';
  const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

  try {
    let rows;
    if (scope === 'mine') {
      rows = await db
        .select()
        .from(loadRequests)
        .where(
          or(
            eq(loadRequests.customerId, me.id),
            eq(loadRequests.assignedCarrierId, me.id),
            eq(loadRequests.assignedDriverUserId, me.id),
            sql`lower(${loadRequests.assignedDriverEmail}) = ${me.email.toLowerCase()}`
          )
        )
        .orderBy(desc(loadRequests.createdAt));
    } else if (me.role === 'musteri') {
      rows = await db
        .select()
        .from(loadRequests)
        .where(eq(loadRequests.customerId, me.id))
        .orderBy(desc(loadRequests.createdAt))
        .limit(100);
      if (scope === 'open') {
        rows = rows.filter(
          (r) => r.status === 'open' || r.status === 'assigned' || r.status === 'in_transit'
        );
      }
    } else if (scope === 'open') {
      rows = await db
        .select()
        .from(loadRequests)
        .where(inArray(loadRequests.status, ['open', 'assigned', 'in_transit']))
        .orderBy(desc(loadRequests.createdAt))
        .limit(100);
    } else {
      rows = await db
        .select()
        .from(loadRequests)
        .where(
          me.role === 'admin'
            ? undefined
            : or(
                inArray(loadRequests.status, ['open', 'assigned', 'in_transit']),
                eq(loadRequests.customerId, me.id),
                eq(loadRequests.assignedCarrierId, me.id),
                eq(loadRequests.assignedDriverUserId, me.id),
                sql`lower(${loadRequests.assignedDriverEmail}) = ${me.email.toLowerCase()}`
              )
        )
        .orderBy(desc(loadRequests.createdAt))
        .limit(100);
    }

    if (scope === 'active') {
      rows = rows.filter((r) => r.status === 'assigned' || r.status === 'in_transit');
    } else if (scope === 'completed') {
      rows = rows.filter((r) => r.status === 'delivered' || r.status === 'completed');
    }

    if (vehicleFilter) {
      rows = rows.filter((r) => r.vehicleType === vehicleFilter);
    }

    if (search) {
      rows = rows.filter(
        (r) =>
          r.title.toLowerCase().includes(search) ||
          r.pickupAddress.toLowerCase().includes(search) ||
          r.deliveryAddress.toLowerCase().includes(search) ||
          (r.description && r.description.toLowerCase().includes(search))
      );
    }

    const userIds = Array.from(
      new Set(
        rows
          .flatMap((r) => [r.customerId, r.assignedCarrierId])
          .filter((x): x is number => typeof x === 'number')
      )
    );
    const userRows = userIds.length
      ? await db
          .select({ id: users.id, fullName: users.fullName, phone: users.phone })
          .from(users)
          .where(inArray(users.id, userIds))
      : [];
    const userMap = new Map(userRows.map((u) => [u.id, u]));

    const reqIds = rows.map((r) => r.id);
    const offerRows = reqIds.length
      ? await db
          .select()
          .from(offers)
          .where(inArray(offers.requestId, reqIds))
      : [];

    res.json(
      rows.map((r) => {
        const loadOffers = offerRows.filter((o) => o.requestId === r.id);
        const pendingPrices = loadOffers
          .filter((o) => o.status === 'pending' || o.status === 'accepted')
          .map((o) => o.counterPrice ?? o.price);
        const { pickupPin: _p, deliveryPin: _d, ...safeLoad } = r;
        return {
          ...safeLoad,
          customerName: userMap.get(r.customerId)?.fullName ?? 'Müşteri',
          carrierName: r.assignedCarrierId
            ? userMap.get(r.assignedCarrierId)?.fullName ?? 'Taşıyıcı'
            : null,
          offerCount: loadOffers.length,
          lowestOffer: pendingPrices.length > 0 ? Math.min(...pendingPrices) : null,
        };
      })
    );
  } catch (err) {
    console.error('Failed to list loads:', err);
    res.status(500).json({ error: 'Yük talepleri alınamadı.' });
  }
});

const createLoadSchema = z.object({
  title: z.string().trim().min(3).max(150),
  cargoType: z.string().trim().max(100).nullable().optional(),
  targetDate: z.string().trim().max(40).nullable().optional(),
  description: z.string().trim().max(1000).optional(),
  vehicleType: z.string().trim().min(1).max(60),
  pickupAddress: z.string().trim().min(3).max(300),
  deliveryAddress: z.string().trim().min(3).max(300),
  pickupLat: z.number().nullable().optional(),
  pickupLng: z.number().nullable().optional(),
  deliveryLat: z.number().nullable().optional(),
  deliveryLng: z.number().nullable().optional(),
  weightKg: z.number().nonnegative().nullable().optional(),
  lengthCm: z.number().nonnegative().nullable().optional(),
  widthCm: z.number().nonnegative().nullable().optional(),
  heightCm: z.number().nonnegative().nullable().optional(),
  auctionDurationMinutes: z.number().int().min(5).max(10080).optional().default(30),
});

apiRouter.post('/loads', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createLoadSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: parsed.error.issues[0]?.message || 'Geçersiz ilan bilgileri.' });
  }

  try {
    const requestCode = generateEntityCode('TLP');
    const durationMinutes = parsed.data.auctionDurationMinutes ?? 30;
    const auctionEndsAt = new Date(Date.now() + durationMinutes * 60_000);
    const created = await db
      .insert(loadRequests)
      .values({
        requestCode,
        customerId: req.dbUser!.id,
        title: parsed.data.title,
        cargoType: parsed.data.cargoType ?? null,
        targetDate: parsed.data.targetDate ?? null,
        description: parsed.data.description || null,
        vehicleType: parsed.data.vehicleType,
        pickupAddress: parsed.data.pickupAddress,
        deliveryAddress: parsed.data.deliveryAddress,
        pickupLat: parsed.data.pickupLat ?? null,
        pickupLng: parsed.data.pickupLng ?? null,
        deliveryLat: parsed.data.deliveryLat ?? null,
        deliveryLng: parsed.data.deliveryLng ?? null,
        weightKg: parsed.data.weightKg ?? null,
        lengthCm: parsed.data.lengthCm ?? null,
        widthCm: parsed.data.widthCm ?? null,
        heightCm: parsed.data.heightCm ?? null,
        auctionDurationMinutes: durationMinutes,
        auctionEndsAt,
        auctionExtendedCount: 0,
        status: 'open',
      })
      .returning();

    // Notify ONLY carriers (tasiyici) and drivers (surucu) — never customers (musteri)
    try {
      const recipients = await db
        .select({ id: users.id })
        .from(users)
        .where(inArray(users.role, ['tasiyici', 'surucu']));
      const bodyText = `[${requestCode}] ${parsed.data.title} (${parsed.data.pickupAddress} → ${parsed.data.deliveryAddress})`;
      await Promise.all(
        recipients
          .filter((u) => u.id !== req.dbUser!.id)
          .map((u) =>
            pushNotification(u.id, 'Yeni Yük İlanı', bodyText, '/talepler')
          )
      );
    } catch (notifyErr) {
      console.warn('New load carrier/driver notification skipped:', notifyErr);
    }

    res.status(201).json(created[0]);
  } catch (err) {
    console.error('Failed to create load:', err);
    res.status(500).json({ error: 'Yük ilanı oluşturulamadı.' });
  }
});

apiRouter.get('/loads/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const me = req.dbUser!;

  try {
    const rows = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, id))
      .limit(1);
    const load = rows[0];
    if (!load) {
      return res.status(404).json({ error: 'İlan bulunamadı.' });
    }

    const offerRows = await db
      .select()
      .from(offers)
      .where(eq(offers.requestId, id))
      .orderBy(asc(offers.price), desc(offers.createdAt));

    const isAssignedDriver =
      load.assignedDriverUserId === me.id ||
      (!!load.assignedDriverEmail &&
        load.assignedDriverEmail.toLowerCase() === me.email.toLowerCase());

    const isParticipant =
      me.role === 'admin' ||
      load.customerId === me.id ||
      load.assignedCarrierId === me.id ||
      isAssignedDriver ||
      offerRows.some((o) => o.carrierId === me.id);

    if (load.status !== 'open' && !isParticipant) {
      return res.status(403).json({ error: 'Bu ilanın detaylarını görüntüleme yetkiniz yok.' });
    }

    const visibleOffers =
      me.role === 'admin' || load.customerId === me.id
        ? offerRows
        : offerRows.filter((o) => o.carrierId === me.id);

    const userIds = Array.from(
      new Set([
        load.customerId,
        ...(load.assignedCarrierId ? [load.assignedCarrierId] : []),
        ...visibleOffers.map((o) => o.carrierId),
      ])
    );
    const userRows = userIds.length
      ? await db
          .select({
            id: users.id,
            fullName: users.fullName,
            phone: users.phone,
            companyName: users.companyName,
          })
          .from(users)
          .where(inArray(users.id, userIds))
      : [];
    const userMap = new Map(userRows.map((u) => [u.id, u]));

    const contractRows = isParticipant
      ? await db
          .select()
          .from(contracts)
          .where(eq(contracts.requestId, id))
          .limit(1)
      : [];

    const messageRows = isParticipant
      ? await db
          .select()
          .from(jobMessages)
          .where(eq(jobMessages.requestId, id))
          .orderBy(jobMessages.createdAt)
      : [];

    const locationRows =
      load.assignedCarrierId && isParticipant
        ? await db
            .select()
            .from(liveLocations)
            .where(eq(liveLocations.carrierId, load.assignedCarrierId))
            .limit(1)
        : [];

    const assignmentRows =
      load.assignedCarrierId && isParticipant
        ? await db
            .select()
            .from(assignments)
            .where(eq(assignments.requestId, id))
            .limit(1)
        : [];

    let assignmentDetail: {
      vehiclePlate: string | null;
      vehicleModel: string | null;
      driverName: string | null;
      driverPhone: string | null;
      notes: string | null;
    } | null = null;

    if (assignmentRows[0]) {
      const a = assignmentRows[0];
      const [vehRows, drvRows] = await Promise.all([
        a.vehicleId
          ? db.select().from(vehicles).where(eq(vehicles.id, a.vehicleId)).limit(1)
          : Promise.resolve([]),
        a.driverId
          ? db.select().from(drivers).where(eq(drivers.id, a.driverId)).limit(1)
          : Promise.resolve([]),
      ]);
      assignmentDetail = {
        vehiclePlate: vehRows[0]?.plate ?? null,
        vehicleModel: vehRows[0]?.brandModel ?? null,
        driverName: drvRows[0]?.fullName ?? null,
        driverPhone: drvRows[0]?.phone ?? null,
        notes: a.notes ?? null,
      };
    }

    const settlementRows = isParticipant
      ? await db
          .select()
          .from(settlements)
          .where(eq(settlements.requestId, id))
          .limit(1)
      : [];

    // Rank active bids lowest-first for live auction standings
    const rankedActiveOffers = offerRows
      .filter((o) => o.status === 'pending' || o.status === 'accepted')
      .map((o) => ({
        ...o,
        effectivePrice: o.counterPrice ?? o.price,
      }))
      .sort((a, b) => {
        if (a.effectivePrice !== b.effectivePrice) return a.effectivePrice - b.effectivePrice;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });

    const lowestActiveOffer = rankedActiveOffers[0]?.effectivePrice ?? null;
    const minBidRule =
      lowestActiveOffer !== null ? getMinimumNextBid(lowestActiveOffer) : null;

    const myRankIdx = rankedActiveOffers.findIndex((o) => o.carrierId === me.id);
    const myStanding =
      myRankIdx >= 0
        ? {
            rank: myRankIdx + 1,
            totalBids: rankedActiveOffers.length,
            myOfferId: rankedActiveOffers[myRankIdx].id,
            myPrice: rankedActiveOffers[myRankIdx].effectivePrice,
            leaderAmount: lowestActiveOffer,
          }
        : null;

    const carrierEligibility =
      me.role === 'tasiyici' || me.role === 'driver'
        ? await checkCarrierBidEligibility(me, load)
        : null;

    // PIN visibility boundary: ONLY shipper (customer) or admin sees PINs, and deliveryPin unlocks when in_transit
    const isCustomerOrAdmin = me.role === 'admin' || load.customerId === me.id;
    const canViewPickupPin =
      isCustomerOrAdmin &&
      (load.status === 'assigned' ||
        load.status === 'in_transit' ||
        load.status === 'delivered' ||
        load.status === 'completed');
    const canViewDeliveryPin =
      isCustomerOrAdmin &&
      (load.status === 'in_transit' ||
        load.status === 'delivered' ||
        load.status === 'completed');

    const { pickupPin, deliveryPin, ...loadWithoutPins } = load;

    res.json({
      load: {
        ...loadWithoutPins,
        pickupPin: canViewPickupPin ? pickupPin : null,
        deliveryPin: canViewDeliveryPin ? deliveryPin : null,
        lowestOffer: lowestActiveOffer,
        minNextAllowedBid: minBidRule?.maxAllowedBid ?? null,
        minDecrementStep: minBidRule?.minStep ?? null,
        customerName: userMap.get(load.customerId)?.fullName ?? 'Müşteri',
        carrierName: load.assignedCarrierId
          ? userMap.get(load.assignedCarrierId)?.fullName ?? 'Taşıyıcı'
          : null,
        carrierCompany: load.assignedCarrierId
          ? userMap.get(load.assignedCarrierId)?.companyName ?? null
          : null,
        carrierPhone:
          load.assignedCarrierId && isParticipant
            ? userMap.get(load.assignedCarrierId)?.phone ?? null
            : null,
      },
      offers: visibleOffers.map((o, idx) => {
        const effectivePrice = o.counterPrice ?? o.price;
        return {
          ...o,
          rank: idx + 1,
          isBestPrice:
            lowestActiveOffer !== null &&
            effectivePrice === lowestActiveOffer &&
            (o.status === 'pending' || o.status === 'accepted'),
          carrierName: userMap.get(o.carrierId)?.fullName ?? 'Taşıyıcı',
          carrierCompany: userMap.get(o.carrierId)?.companyName ?? null,
        };
      }),
      myStanding,
      carrierEligibility: carrierEligibility
        ? {
            eligible: carrierEligibility.eligible,
            reason: carrierEligibility.reason ?? null,
            missingDocs: carrierEligibility.missingDocs,
          }
        : null,
      contract: contractRows[0] ?? null,
      settlement: settlementRows[0] ?? null,
      messages: messageRows.map((m) => ({
        ...m,
        senderName: m.senderId ? userMap.get(m.senderId)?.fullName ?? 'Kullanıcı' : 'Sistem',
      })),
      liveLocation: locationRows[0] ?? null,
      assignment: assignmentDetail,
    });
  } catch (err) {
    console.error('Failed to get load details:', err);
    res.status(500).json({ error: 'İlan detayları alınamadı.' });
  }
});

const statusUpdateSchema = z.object({
  status: z.enum(['open', 'assigned', 'in_transit', 'delivered', 'completed', 'cancelled']),
  recipientName: z.string().trim().max(120).optional(),
  recipientPhone: z.string().trim().max(40).optional(),
  recipientRole: z.string().trim().max(60).optional(),
});

apiRouter.patch('/loads/:id/status', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const me = req.dbUser!;
  const parsed = statusUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz durum bilgisi.' });
  }

  try {
    const existing = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, id))
      .limit(1);
    const load = existing[0];
    if (!load) return res.status(404).json({ error: 'İlan bulunamadı.' });

    const isAssignedDriver =
      load.assignedDriverUserId === me.id ||
      (!!load.assignedDriverEmail &&
        load.assignedDriverEmail.toLowerCase() === me.email.toLowerCase());

    const allowed =
      me.role === 'admin' ||
      load.customerId === me.id ||
      load.assignedCarrierId === me.id ||
      isAssignedDriver;
    if (!allowed) {
      return res.status(403).json({ error: 'Bu ilanı güncelleme yetkiniz yok.' });
    }

    const isFinalDelivery =
      parsed.data.status === 'delivered' || parsed.data.status === 'completed';
    const wasAlreadyDelivered =
      load.status === 'delivered' || load.status === 'completed';

    const updatedLoad = await db.transaction(async (tx) => {
      const now = new Date();
      const updated = await tx
        .update(loadRequests)
        .set({
          status: parsed.data.status,
          ...(isFinalDelivery
            ? {
                deliveredAt: load.deliveredAt ?? now,
                recipientName: parsed.data.recipientName || load.recipientName || null,
                recipientPhone: parsed.data.recipientPhone || load.recipientPhone || null,
                recipientRole: parsed.data.recipientRole || load.recipientRole || null,
              }
            : {}),
          updatedAt: now,
        })
        .where(eq(loadRequests.id, id))
        .returning();

      if (isFinalDelivery || parsed.data.status === 'in_transit') {
        const bridgeStatus = isFinalDelivery ? 'tamamlandı' : 'aktif';
        await tx
          .update(assignments)
          .set({
            status: bridgeStatus,
            updatedAt: now,
          })
          .where(eq(assignments.requestId, id));

        await tx
          .update(trips)
          .set({
            status: bridgeStatus,
            updatedAt: now,
          })
          .where(eq(trips.requestId, id));
      } else if (parsed.data.status === 'cancelled') {
        await tx
          .update(trips)
          .set({ status: 'iptal', updatedAt: now })
          .where(eq(trips.requestId, id));
      }

      if (
        load.assignedVehicleId &&
        (parsed.data.status === 'in_transit' ||
          isFinalDelivery ||
          parsed.data.status === 'cancelled')
      ) {
        await tx
          .update(vehicles)
          .set({
            status: parsed.data.status === 'in_transit' ? 'seferde' : 'boşta',
            updatedAt: now,
          })
          .where(eq(vehicles.id, load.assignedVehicleId));
      }

      let settlementNote = '';
      if (isFinalDelivery && !wasAlreadyDelivered) {
        const stlResult = await triggerDeliverySettlementInTx(tx, updated[0], now);
        if (stlResult.settlement) {
          settlementNote = ` · %5 Komisyon: ₺${stlResult.settlement.commissionAmount.toLocaleString('tr-TR')}, Net Hakediş: ₺${stlResult.settlement.netPayoutAmount.toLocaleString('tr-TR')}`;
        }
      }

      await tx.insert(jobMessages).values({
        requestId: load.id,
        senderId: me.id,
        kind: 'status_card',
        content: isFinalDelivery
          ? `Teslimat tamamlandı${parsed.data.recipientName ? ` · Teslim Alan: ${parsed.data.recipientName}` : ''}${settlementNote}.`
          : parsed.data.status === 'in_transit'
          ? 'Yük teslim alındı ve sevkiyat yola çıktı.'
          : `Sevkiyat durumu güncellendi: ${parsed.data.status}`,
      });

      return updated[0];
    });

    const targetNotifyUser =
      me.id === load.customerId ? load.assignedCarrierId : load.customerId;
    await pushNotification(
      targetNotifyUser,
      'Sevkiyat Durumu Güncellendi',
      `${load.title} ilanı durumu güncellendi: ${parsed.data.status}`,
      '/talepler'
    );

    res.json(updatedLoad);
  } catch (err) {
    console.error('Failed to update load status:', err);
    res.status(500).json({ error: 'İlan durumu güncellenemedi.' });
  }
});

// Stage 1: Pickup Verification (QR or 6-digit pickupPin -> status: in_transit)
const verifyPickupSchema = z.object({
  pin: z.string().trim().min(6).max(160),
  lat: z.number().finite().nullable().optional(),
  lng: z.number().finite().nullable().optional(),
});

apiRouter.post('/loads/:id/verify-pickup', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const me = req.dbUser!;
  const parsed = verifyPickupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçerli bir 6 haneli Yükleme PIN kodu veya QR kod girin.' });
  }

  try {
    const existing = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, id))
      .limit(1);
    const load = existing[0];
    if (!load) return res.status(404).json({ error: 'İlan bulunamadı.' });

    const isAssignedDriver =
      load.assignedDriverUserId === me.id ||
      (!!load.assignedDriverEmail &&
        load.assignedDriverEmail.toLowerCase() === me.email.toLowerCase());

    const canVerify =
      me.role === 'admin' || load.assignedCarrierId === me.id || isAssignedDriver;
    if (!canVerify) {
      return res
        .status(403)
        .json({ error: 'Yükleme doğrulamasını yalnızca atanan taşıyıcı/sürücü veya admin yapabilir.' });
    }

    if (load.status !== 'assigned') {
      return res
        .status(400)
        .json({ error: 'Yükleme doğrulaması yalnızca "Atandı" durumundaki yükler için yapılabilir.' });
    }

    const extractedPin = extractSixDigitPinFromInput(parsed.data.pin, 'PICKUP', load.id);
    if (!timingSafePinMatch(load.pickupPin, extractedPin)) {
      return res.status(400).json({ error: 'Hatalı Yükleme PIN / QR kodu. Göndericiden kodu teyit edin.' });
    }

    const now = new Date();
    const updated = await db.transaction(async (tx) => {
      const saved = await tx
        .update(loadRequests)
        .set({
          status: 'in_transit',
          pickupVerifiedAt: now,
          pickupVerifiedLat: parsed.data.lat ?? null,
          pickupVerifiedLng: parsed.data.lng ?? null,
          updatedAt: now,
        })
        .where(eq(loadRequests.id, id))
        .returning();

      await tx
        .update(assignments)
        .set({ status: 'aktif', updatedAt: now })
        .where(eq(assignments.requestId, id));

      await tx
        .update(trips)
        .set({ status: 'aktif', updatedAt: now })
        .where(eq(trips.requestId, id));

      if (load.assignedVehicleId) {
        await tx
          .update(vehicles)
          .set({ status: 'seferde', updatedAt: now })
          .where(eq(vehicles.id, load.assignedVehicleId));
      }

      await tx.insert(jobMessages).values({
        requestId: load.id,
        senderId: me.id,
        kind: 'status_card',
        content:
          '1. Aşama Yükleme QR/PIN doğrulandı. Sevkiyat "Yolda (in_transit)" konumuna geçti; alıcı için Teslimat PIN kodu ve canlı takip aktif edildi.',
      });

      return saved[0];
    });

    await pushNotification(
      load.customerId,
      'Yük Teslim Alındı · Sevkiyat Yolda',
      `"${load.title}" yükleme PIN kodu doğrulandı. Canlı takip ve 6 haneli Teslimat PIN kodunuz ekranınızda aktif.`,
      '/talepler'
    );

    const { pickupPin: _p, deliveryPin: _d, ...safeUpdated } = updated;
    res.json({ ok: true, load: safeUpdated });
  } catch (err) {
    console.error('Pickup verification failed:', err);
    res.status(500).json({ error: 'Yükleme doğrulaması tamamlanamadı.' });
  }
});

// Stage 2: Delivery Verification (QR or 6-digit deliveryPin + 500m GPS proximity + POD photo -> status: delivered + 5% settlement)
const verifyDeliverySchema = z.object({
  pin: z.string().trim().min(6).max(160),
  lat: z.number().finite().nullable().optional(),
  lng: z.number().finite().nullable().optional(),
  podPhotoUrl: z.string().max(1_800_000).nullable().optional(),
  recipientName: z.string().trim().max(120).optional(),
  recipientPhone: z.string().trim().max(40).optional(),
  recipientRole: z.string().trim().max(60).optional(),
});

apiRouter.post('/loads/:id/verify-delivery', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const me = req.dbUser!;
  const parsed = verifyDeliverySchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: 'Geçerli bir 6 haneli Teslimat PIN kodu/QR kod veya POD verisi girin.' });
  }

  // Validate POD data URL scheme strictly to prevent unsafe URL injection
  const podPhoto = parsed.data.podPhotoUrl?.trim() || null;
  if (
    podPhoto &&
    !/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(podPhoto)
  ) {
    return res
      .status(400)
      .json({ error: 'Teslimat fotoğrafı (POD) yalnızca JPEG, PNG veya WebP formatında olmalıdır.' });
  }

  try {
    const existing = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, id))
      .limit(1);
    const load = existing[0];
    if (!load) return res.status(404).json({ error: 'İlan bulunamadı.' });

    const isAssignedDriver =
      load.assignedDriverUserId === me.id ||
      (!!load.assignedDriverEmail &&
        load.assignedDriverEmail.toLowerCase() === me.email.toLowerCase());

    const canVerify =
      me.role === 'admin' || load.assignedCarrierId === me.id || isAssignedDriver;
    if (!canVerify) {
      return res
        .status(403)
        .json({ error: 'Teslimat doğrulamasını yalnızca atanan taşıyıcı/sürücü veya admin yapabilir.' });
    }

    if (load.status !== 'in_transit') {
      return res
        .status(400)
        .json({ error: 'Teslimat doğrulaması yalnızca "Yolda (in_transit)" durumundaki yükler için yapılabilir.' });
    }

    const extractedPin = extractSixDigitPinFromInput(parsed.data.pin, 'DELIVERY', load.id);
    if (!timingSafePinMatch(load.deliveryPin, extractedPin)) {
      return res.status(400).json({ error: 'Hatalı Teslimat PIN / QR kodu. Alıcıdan kodu teyit edin.' });
    }

    let deliveryDistanceMeters: number | null = null;
    let deliveryProximityWarning = 0;
    if (
      typeof parsed.data.lat === 'number' &&
      typeof parsed.data.lng === 'number' &&
      typeof load.deliveryLat === 'number' &&
      typeof load.deliveryLng === 'number'
    ) {
      deliveryDistanceMeters = Math.round(
        haversineDistanceMeters(
          parsed.data.lat,
          parsed.data.lng,
          load.deliveryLat,
          load.deliveryLng
        )
      );
      deliveryProximityWarning = deliveryDistanceMeters > DELIVERY_PROXIMITY_RADIUS_M ? 1 : 0;
    }

    const now = new Date();
    const result = await db.transaction(async (tx) => {
      const saved = await tx
        .update(loadRequests)
        .set({
          status: 'delivered',
          deliveredAt: now,
          deliveredLat: parsed.data.lat ?? null,
          deliveredLng: parsed.data.lng ?? null,
          deliveryDistanceMeters,
          deliveryProximityWarning,
          podPhotoUrl: podPhoto,
          recipientName: parsed.data.recipientName || load.recipientName || null,
          recipientPhone: parsed.data.recipientPhone || load.recipientPhone || null,
          recipientRole: parsed.data.recipientRole || load.recipientRole || null,
          updatedAt: now,
        })
        .where(eq(loadRequests.id, id))
        .returning();

      await tx
        .update(assignments)
        .set({ status: 'tamamlandı', updatedAt: now })
        .where(eq(assignments.requestId, id));

      await tx
        .update(trips)
        .set({ status: 'tamamlandı', updatedAt: now })
        .where(eq(trips.requestId, id));

      if (load.assignedVehicleId) {
        await tx
          .update(vehicles)
          .set({ status: 'boşta', updatedAt: now })
          .where(eq(vehicles.id, load.assignedVehicleId));
      }

      const stlResult = await triggerDeliverySettlementInTx(tx, saved[0], now);

      const proximityText =
        deliveryDistanceMeters !== null
          ? deliveryProximityWarning === 1
            ? ` · GPS Uyarısı: Teslimat noktasına ${deliveryDistanceMeters} m (500 m sınırının dışında)`
            : ` · GPS Doğrulandı (${deliveryDistanceMeters} m)`
          : '';
      const settlementText = stlResult.settlement
        ? ` · Mutabakat (${stlResult.settlement.settlementCode}): %5 Komisyon ₺${stlResult.settlement.commissionAmount.toLocaleString('tr-TR')}, Net Hakediş ₺${stlResult.settlement.netPayoutAmount.toLocaleString('tr-TR')}`
        : '';

      await tx.insert(jobMessages).values({
        requestId: load.id,
        senderId: me.id,
        kind: 'status_card',
        content: `2. Aşama Teslimat QR/PIN doğrulandı (delivered)${parsed.data.recipientName ? ` · Teslim Alan: ${parsed.data.recipientName}` : ''}${podPhoto ? ' · POD Fotoğrafı eklendi' : ''}${proximityText}${settlementText}.`,
      });

      return { load: saved[0], settlement: stlResult.settlement };
    });

    await Promise.all([
      pushNotification(
        load.customerId,
        'Teslimat Mühürlendi (Teslim Edildi)',
        `"${load.title}" 6 haneli Teslimat PIN kodu ile teslim edildi.`,
        '/talepler'
      ),
      pushNotification(
        load.assignedCarrierId,
        'Hakediş Kaydı Oluşturuldu',
        result.settlement
          ? `"${load.title}" teslim edildi. Net hakedişiniz ₺${result.settlement.netPayoutAmount.toLocaleString('tr-TR')} (%5 komisyon sonrası) mutabakat kayıtlarına aktarıldı.`
          : `"${load.title}" teslim edildi olarak işlendi.`,
        '/talepler'
      ),
    ]);

    const { pickupPin: _p, deliveryPin: _d, ...safeLoad } = result.load;
    res.json({
      ok: true,
      load: safeLoad,
      settlement: result.settlement,
      deliveryDistanceMeters,
      deliveryProximityWarning: deliveryProximityWarning === 1,
    });
  } catch (err) {
    console.error('Delivery verification failed:', err);
    res.status(500).json({ error: 'Teslimat doğrulaması tamamlanamadı.' });
  }
});

apiRouter.get('/settlements', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  try {
    const rows =
      me.role === 'admin'
        ? await db.select().from(settlements).orderBy(desc(settlements.createdAt))
        : await db
            .select()
            .from(settlements)
            .where(or(eq(settlements.customerId, me.id), eq(settlements.carrierId, me.id)))
            .orderBy(desc(settlements.createdAt));

    res.json(rows);
  } catch (err) {
    console.error('Failed to fetch settlements:', err);
    res.status(500).json({ error: 'Mutabakat kayıtları alınamadı.' });
  }
});

const createOfferSchema = z.object({
  price: z.number().positive(),
  estimatedDelivery: z.string().trim().max(80).nullable().optional(),
  message: z.string().trim().max(500).optional(),
  vehicleId: z.string().uuid().nullable().optional(),
  vehiclePlate: z.string().trim().max(30).nullable().optional(),
  vehicleBrandModel: z.string().trim().max(100).nullable().optional(),
});

apiRouter.post('/loads/:id/offers', requireAuth, async (req: AuthRequest, res) => {
  const requestId = String(req.params.id);
  const me = req.dbUser!;
  const parsed = createOfferSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçerli bir teklif tutarı girin.' });
  }

  try {
    const loadRows = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, requestId))
      .limit(1);
    const load = loadRows[0];
    if (!load) return res.status(404).json({ error: 'İlan bulunamadı.' });
    if (me.role === 'musteri') {
      return res.status(403).json({ error: 'Müşteri hesapları yük ilanlarına teklif veremez.' });
    }
    if (me.role === 'surucu') {
      return res
        .status(403)
        .json({ error: 'Taşıyıcı firmaya bağlı sürücüler yük ilanlarına teklif veremez.' });
    }
    if (load.status !== 'open') {
      return res.status(400).json({ error: 'Bu ilan artık tekliflere kapalı.' });
    }
    if (load.customerId === me.id) {
      return res.status(400).json({ error: 'Kendi ilanınıza teklif veremezsiniz.' });
    }

    // 1. Auction Countdown Lock Check
    const nowMs = Date.now();
    const endsAtMs = load.auctionEndsAt ? new Date(load.auctionEndsAt).getTime() : null;
    if (endsAtMs !== null && endsAtMs <= nowMs) {
      return res
        .status(400)
        .json({ error: 'İhale süresi dolduğu için yeni teklif girişi otomatik olarak kilitlendi.' });
    }

    // 2. Carrier Document Approval (SRC, Psikoteknik, Ruhsat/K1-K2) & Vehicle Type/Capacity Filter
    const eligibility = await checkCarrierBidEligibility(me, load, parsed.data.vehicleId);
    if (!eligibility.eligible) {
      return res.status(403).json({
        error: eligibility.reason || 'Bu ilana teklif verme yetkiniz bulunmuyor.',
        missingDocs: eligibility.missingDocs,
      });
    }

    // 3. Minimum Decrement Step Check (%2 or ₺50 below current lowest bid)
    const existingOffers = await db
      .select()
      .from(offers)
      .where(and(eq(offers.requestId, requestId), eq(offers.status, 'pending')));

    const activePrices = existingOffers.map((o) => o.counterPrice ?? o.price);
    const currentLowest = activePrices.length > 0 ? Math.min(...activePrices) : null;

    if (currentLowest !== null) {
      const { minStep, maxAllowedBid } = getMinimumNextBid(currentLowest);
      if (parsed.data.price > maxAllowedBid) {
        return res.status(400).json({
          error: `Yeni teklif mevcut en düşük tekliften (₺${currentLowest.toLocaleString('tr-TR')}) en az %2 veya ₺50 (min ₺${minStep.toLocaleString('tr-TR')}) daha düşük olmalıdır. Verilebilecek en yüksek tutar: ₺${maxAllowedBid.toLocaleString('tr-TR')}.`,
          maxAllowedBid,
          minStep,
        });
      }
    }

    const matchedVeh = eligibility.matchedVehicle;
    const resolvedVehicleId = parsed.data.vehicleId ?? matchedVeh?.id ?? null;
    const resolvedVehiclePlate = parsed.data.vehiclePlate ?? matchedVeh?.plate ?? null;
    const resolvedVehicleBrandModel =
      parsed.data.vehicleBrandModel ?? matchedVeh?.brandModel ?? null;

    const isNewLowestBid = currentLowest === null || parsed.data.price < currentLowest;
    let auctionExtended = false;
    let newAuctionEndsAt: Date | null = load.auctionEndsAt ?? null;

    const created = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(offers)
        .values({
          requestId,
          carrierId: me.id,
          vehicleId: resolvedVehicleId,
          vehiclePlate: resolvedVehiclePlate,
          vehicleBrandModel: resolvedVehicleBrandModel,
          bidderRole: me.role === 'driver' ? 'driver' : 'company',
          bidderRating: me.rating ?? 4.8,
          estimatedDelivery: parsed.data.estimatedDelivery ?? null,
          price: parsed.data.price,
          message: parsed.data.message || null,
          status: 'pending',
        })
        .returning();

      // 4. Anti-Sniping Rule: <60s remaining + new lowest bid => auto extend +60s
      if (
        endsAtMs !== null &&
        isNewLowestBid &&
        endsAtMs - nowMs > 0 &&
        endsAtMs - nowMs < ANTI_SNIPING_THRESHOLD_MS
      ) {
        auctionExtended = true;
        newAuctionEndsAt = new Date(endsAtMs + ANTI_SNIPING_EXTENSION_MS);
        await tx
          .update(loadRequests)
          .set({
            auctionEndsAt: newAuctionEndsAt,
            auctionExtendedCount: (load.auctionExtendedCount ?? 0) + 1,
            lastExtensionAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(loadRequests.id, requestId));

        await tx.insert(jobMessages).values({
          requestId,
          senderId: null,
          kind: 'status_card',
          content:
            'Yeni teklif geldi, süre 1 dakika uzatıldı (Anti-Sniping kuralı: son 60 saniyede en düşük teklif).',
        });
      }

      return inserted[0];
    });

    await pushNotification(
      load.customerId,
      auctionExtended ? 'Son Dakika Teklifi · Süre +1 Dk Uzatıldı' : 'Yeni Taşıma Teklifi',
      `"${load.title}" ilanınıza ₺${parsed.data.price.toLocaleString('tr-TR')} teklif geldi.${auctionExtended ? ' İhale süresi 1 dakika uzatıldı.' : ''}`,
      '/gelen-teklifler'
    );

    res.status(201).json({
      ...created,
      auctionExtended,
      newAuctionEndsAt,
      extensionMessage: auctionExtended ? 'Yeni teklif geldi, süre 1 dakika uzatıldı' : null,
    });
  } catch (err) {
    console.error('Failed to submit offer:', err);
    res.status(500).json({ error: 'Teklif gönderilemedi.' });
  }
});

apiRouter.get('/offers/mine', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  if (me.role === 'surucu') {
    return res.json([]);
  }
  try {
    const myOffers = await db
      .select()
      .from(offers)
      .where(eq(offers.carrierId, me.id))
      .orderBy(desc(offers.createdAt));

    const reqIds = Array.from(new Set(myOffers.map((o) => o.requestId)));
    const reqRows = reqIds.length
      ? await db
          .select()
          .from(loadRequests)
          .where(inArray(loadRequests.id, reqIds))
      : [];
    const reqMap = new Map(reqRows.map((r) => [r.id, r]));

    res.json(
      myOffers.map((o) => ({
        ...o,
        loadTitle: reqMap.get(o.requestId)?.title ?? 'Yük Talebi',
        loadStatus: reqMap.get(o.requestId)?.status ?? 'open',
        pickupAddress: reqMap.get(o.requestId)?.pickupAddress ?? '',
        deliveryAddress: reqMap.get(o.requestId)?.deliveryAddress ?? '',
      }))
    );
  } catch (err) {
    console.error('Failed to fetch my offers:', err);
    res.status(500).json({ error: 'Teklifler alınamadı.' });
  }
});

apiRouter.get('/offers/incoming', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  try {
    const myLoads = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.customerId, me.id));
    if (myLoads.length === 0) return res.json([]);

    const loadIds = myLoads.map((l) => l.id);
    const loadMap = new Map(myLoads.map((l) => [l.id, l]));

    const incoming = await db
      .select()
      .from(offers)
      .where(inArray(offers.requestId, loadIds))
      .orderBy(desc(offers.createdAt));

    const carrierIds = Array.from(new Set(incoming.map((o) => o.carrierId)));
    const carrierRows = carrierIds.length
      ? await db
          .select({ id: users.id, fullName: users.fullName, companyName: users.companyName })
          .from(users)
          .where(inArray(users.id, carrierIds))
      : [];
    const carrierMap = new Map(carrierRows.map((c) => [c.id, c]));

    res.json(
      incoming.map((o) => ({
        ...o,
        loadTitle: loadMap.get(o.requestId)?.title ?? 'Yük Talebi',
        carrierName: carrierMap.get(o.carrierId)?.fullName ?? 'Taşıyıcı',
        carrierCompany: carrierMap.get(o.carrierId)?.companyName ?? null,
      }))
    );
  } catch (err) {
    console.error('Failed to fetch incoming offers:', err);
    res.status(500).json({ error: 'Gelen teklifler alınamadı.' });
  }
});

const offerActionSchema = z.object({
  status: z.enum(['accepted', 'rejected', 'withdrawn']),
});

apiRouter.patch('/offers/:id', requireAuth, async (req: AuthRequest, res) => {
  const offerId = String(req.params.id);
  const me = req.dbUser!;
  if (me.role === 'surucu') {
    return res
      .status(403)
      .json({ error: 'Taşıyıcı firmaya bağlı sürücüler teklif işlemi yapamaz.' });
  }
  const parsed = offerActionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz teklif işlemi.' });
  }

  try {
    const offerRows = await db
      .select()
      .from(offers)
      .where(eq(offers.id, offerId))
      .limit(1);
    const offer = offerRows[0];
    if (!offer) return res.status(404).json({ error: 'Teklif bulunamadı.' });

    const loadRows = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, offer.requestId))
      .limit(1);
    const load = loadRows[0];
    if (!load) return res.status(404).json({ error: 'İlan bulunamadı.' });

    if (offer.status !== 'pending') {
      return res.status(400).json({ error: 'Bu teklif üzerinde daha önce işlem yapılmış.' });
    }

    if (parsed.data.status === 'withdrawn') {
      if (offer.carrierId !== me.id && me.role !== 'admin') {
        return res.status(403).json({ error: 'Bu teklifi geri çekemezsiniz.' });
      }
      const updated = await db
        .update(offers)
        .set({ status: 'withdrawn', updatedAt: new Date() })
        .where(eq(offers.id, offerId))
        .returning();
      return res.json(updated[0]);
    }

    if (parsed.data.status === 'rejected') {
      if (load.customerId !== me.id && offer.carrierId !== me.id && me.role !== 'admin') {
        return res.status(403).json({ error: 'Bu işlem için yetkiniz yok.' });
      }
      const updated = await db
        .update(offers)
        .set({ status: 'rejected', updatedAt: new Date() })
        .where(eq(offers.id, offerId))
        .returning();
      return res.json(updated[0]);
    }

    // Acceptance authorization:
    // If customer placed a counter-offer, carrier (or admin) can accept it.
    // Otherwise customer (or admin) accepts carrier's latest price.
    const customerCountered =
      offer.counterPrice !== null && offer.counterBy === load.customerId;
    const canAccept =
      me.role === 'admin' ||
      (customerCountered ? offer.carrierId === me.id : load.customerId === me.id);

    if (!canAccept) {
      return res.status(403).json({
        error: customerCountered
          ? 'Karşı teklifinizi taşıyıcının onaylaması bekleniyor.'
          : 'Bu teklifi kabul etme yetkiniz yok.',
      });
    }

    if (load.status !== 'open') {
      return res.status(400).json({ error: 'Bu ilan artık teklif kabulüne kapalı.' });
    }

    const finalPrice = offer.counterPrice ?? offer.price;
    const requestCode = resolveEntityCode(load.requestCode, 'TLP', load.id);
    const tripCode = resolveEntityCode(load.tripCode, 'TRP', load.id);
    const { pickupPin, deliveryPin } = generateDistinctPinPair();

    // Accepting offer atomically: assign carrier, generate dual 6-digit PINs (pickupPin & deliveryPin),
    // generate Trip_ID work order, reject others, and create contract
    await db.transaction(async (tx) => {
      await tx
        .update(offers)
        .set({ status: 'accepted', price: finalPrice, updatedAt: new Date() })
        .where(eq(offers.id, offerId));

      await tx
        .update(offers)
        .set({ status: 'rejected', updatedAt: new Date() })
        .where(and(eq(offers.requestId, load.id), ne(offers.id, offerId)));

      await tx
        .update(loadRequests)
        .set({
          requestCode,
          tripCode,
          acceptedBidId: offer.id,
          finalPrice,
          pickupPin,
          deliveryPin,
          assignedCarrierId: offer.carrierId,
          ...(offer.vehicleId ? { assignedVehicleId: offer.vehicleId } : {}),
          ...(offer.vehiclePlate ? { assignedVehiclePlate: offer.vehiclePlate } : {}),
          ...(offer.vehicleBrandModel
            ? { assignedVehicleBrandModel: offer.vehicleBrandModel }
            : {}),
          status: 'assigned',
          updatedAt: new Date(),
        })
        .where(eq(loadRequests.id, load.id));

      const assignmentCode = generateEntityCode('ASN', load.id);
      const savedAssignments = await tx
        .insert(assignments)
        .values({
          assignmentCode,
          tripCode,
          requestCode,
          requestId: load.id,
          carrierId: offer.carrierId,
          vehicleId: offer.vehicleId ?? null,
          vehicleCode: offer.vehicleId ? resolveEntityCode(null, 'VEH', offer.vehicleId) : null,
          status: 'bekliyor',
          assignedAt: new Date(),
          autoAssigned: 1,
        })
        .onConflictDoUpdate({
          target: assignments.requestId,
          set: {
            assignmentCode,
            tripCode,
            requestCode,
            vehicleId: offer.vehicleId ?? null,
            vehicleCode: offer.vehicleId ? resolveEntityCode(null, 'VEH', offer.vehicleId) : null,
            status: 'bekliyor',
            assignedAt: new Date(),
            autoAssigned: 1,
            updatedAt: new Date(),
          },
        })
        .returning();

      const cargoDetails = buildCargoDetails({
        requestCode,
        title: load.title,
        vehicleType: load.vehicleType,
        weightKg: load.weightKg,
        description: load.description,
      });

      await tx
        .insert(trips)
        .values({
          tripId: tripCode,
          assignmentId: savedAssignments[0]?.id ?? null,
          requestId: load.id,
          requestCode,
          carrierId: offer.carrierId,
          origin: load.pickupAddress,
          destination: load.deliveryAddress,
          cargoDetails,
          status: 'bekliyor',
        })
        .onConflictDoUpdate({
          target: trips.requestId,
          set: {
            tripId: tripCode,
            assignmentId: savedAssignments[0]?.id ?? null,
            origin: load.pickupAddress,
            destination: load.deliveryAddress,
            cargoDetails,
            status: 'bekliyor',
            updatedAt: new Date(),
          },
        });

      const existingContract = await tx
        .select()
        .from(contracts)
        .where(eq(contracts.requestId, load.id))
        .limit(1);

      if (!existingContract[0]) {
        const contractText = [
          `TAŞIMA HİZMET SÖZLEŞMESİ`,
          `Talep ID: ${requestCode}`,
          `Sefer Kimliği (Trip_ID): ${tripCode}`,
          `İlan Başlığı: ${load.title}`,
          `Alım Adresi: ${load.pickupAddress}`,
          `Teslimat Adresi: ${load.deliveryAddress}`,
          `Anlaşılan Tutar: ${finalPrice.toLocaleString('tr-TR')} TL`,
          `Taraflar: Yük Sahibi (#${load.customerId}) ve Taşıyıcı (#${offer.carrierId}) işbu taşıma koşullarını elektronik ortamda onaylar.`,
        ].join('\n');

        await tx.insert(contracts).values({
          requestId: load.id,
          offerId: offer.id,
          customerId: load.customerId,
          carrierId: offer.carrierId,
          price: finalPrice,
          content: contractText,
        });
      }

      await tx.insert(jobMessages).values({
        requestId: load.id,
        senderId: me.id,
        kind: 'status_card',
        content: `[${tripCode} / ${requestCode}] ${finalPrice.toLocaleString('tr-TR')} TL tutarındaki teklif kabul edildi. Sefer kaydı ve sözleşme oluşturuldu.`,
      });
    });

    await Promise.all([
      pushNotification(
        offer.carrierId,
        'Teklifiniz Kabul Edildi',
        `"${load.title}" işi size atandı. Sözleşmeyi onaylayabilirsiniz.`,
        '/sozlesmeler'
      ),
      pushNotification(
        load.customerId,
        'Taşıma Sözleşmesi Hazır',
        `"${load.title}" için sözleşme oluşturuldu.`,
        '/sozlesmeler'
      ),
    ]);

    res.json({ ok: true, status: 'accepted', finalPrice });
  } catch (err) {
    console.error('Failed to process offer action:', err);
    res.status(500).json({ error: 'Teklif işlemi tamamlanamadı.' });
  }
});

const counterOfferSchema = z.object({
  counterPrice: z.number().positive(),
  note: z.string().trim().max(400).optional(),
});

apiRouter.patch('/offers/:id/counter', requireAuth, async (req: AuthRequest, res) => {
  const offerId = String(req.params.id);
  const me = req.dbUser!;
  if (me.role === 'surucu') {
    return res
      .status(403)
      .json({ error: 'Taşıyıcı firmaya bağlı sürücüler teklif veya pazarlık işlemi yapamaz.' });
  }
  const parsed = counterOfferSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçerli bir karşı teklif tutarı girin.' });
  }

  try {
    const offerRows = await db
      .select()
      .from(offers)
      .where(eq(offers.id, offerId))
      .limit(1);
    const offer = offerRows[0];
    if (!offer || offer.status !== 'pending') {
      return res.status(400).json({ error: 'Yalnızca bekleyen tekliflerde pazarlık yapılabilir.' });
    }

    const loadRows = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, offer.requestId))
      .limit(1);
    const load = loadRows[0];
    if (!load || load.status !== 'open') {
      return res.status(400).json({ error: 'Bu ilan pazarlığa kapalı.' });
    }

    if (load.customerId !== me.id && offer.carrierId !== me.id && me.role !== 'admin') {
      return res.status(403).json({ error: 'Bu teklif için pazarlık yetkiniz yok.' });
    }

    const isCarrierRenewing = offer.carrierId === me.id && load.customerId !== me.id;
    const nowMs = Date.now();
    const endsAtMs = load.auctionEndsAt ? new Date(load.auctionEndsAt).getTime() : null;

    if (isCarrierRenewing) {
      if (endsAtMs !== null && endsAtMs <= nowMs) {
        return res
          .status(400)
          .json({ error: 'İhale süresi dolduğu için teklif yenileme otomatik olarak kilitlendi.' });
      }

      const activeOffers = await db
        .select()
        .from(offers)
        .where(and(eq(offers.requestId, load.id), eq(offers.status, 'pending')));

      const currentLowest = Math.min(...activeOffers.map((o) => o.counterPrice ?? o.price));
      const { minStep, maxAllowedBid } = getMinimumNextBid(currentLowest);

      if (parsed.data.counterPrice > maxAllowedBid) {
        return res.status(400).json({
          error: `Yenilenen teklif mevcut en düşük tekliften (₺${currentLowest.toLocaleString('tr-TR')}) en az %2 veya ₺50 (min ₺${minStep.toLocaleString('tr-TR')}) daha düşük olmalıdır. Verilebilecek en yüksek tutar: ₺${maxAllowedBid.toLocaleString('tr-TR')}.`,
          maxAllowedBid,
          minStep,
        });
      }
    }

    let auctionExtended = false;
    let newAuctionEndsAt: Date | null = load.auctionEndsAt ?? null;

    const updated = await db.transaction(async (tx) => {
      const savedOffer = await tx
        .update(offers)
        .set({
          counterPrice: parsed.data.counterPrice,
          counterBy: me.id,
          updatedAt: new Date(),
        })
        .where(eq(offers.id, offerId))
        .returning();

      await tx.insert(jobMessages).values({
        requestId: load.id,
        senderId: me.id,
        kind: 'counter_offer',
        content: `Karşı teklif iletildi: ${parsed.data.counterPrice.toLocaleString('tr-TR')} TL${parsed.data.note ? ` (${parsed.data.note})` : ''}`,
      });

      // Anti-Sniping on carrier renewal within final 60s
      if (
        isCarrierRenewing &&
        endsAtMs !== null &&
        endsAtMs - nowMs > 0 &&
        endsAtMs - nowMs < ANTI_SNIPING_THRESHOLD_MS
      ) {
        auctionExtended = true;
        newAuctionEndsAt = new Date(endsAtMs + ANTI_SNIPING_EXTENSION_MS);
        await tx
          .update(loadRequests)
          .set({
            auctionEndsAt: newAuctionEndsAt,
            auctionExtendedCount: (load.auctionExtendedCount ?? 0) + 1,
            lastExtensionAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(loadRequests.id, load.id));

        await tx.insert(jobMessages).values({
          requestId: load.id,
          senderId: null,
          kind: 'status_card',
          content:
            'Yeni teklif geldi, süre 1 dakika uzatıldı (Anti-Sniping kuralı: son 60 saniyede en düşük teklif).',
        });
      }

      return savedOffer[0];
    });

    const recipient = me.id === load.customerId ? offer.carrierId : load.customerId;
    await pushNotification(
      recipient,
      auctionExtended ? 'Son Dakika Teklifi · Süre +1 Dk Uzatıldı' : 'Yeni Karşı Teklif',
      `"${load.title}" için ₺${parsed.data.counterPrice.toLocaleString('tr-TR')} karşı teklif var.${auctionExtended ? ' İhale süresi 1 dakika uzatıldı.' : ''}`,
      me.id === load.customerId ? '/tekliflerim' : '/gelen-teklifler'
    );

    res.json({
      ...updated,
      auctionExtended,
      newAuctionEndsAt,
      extensionMessage: auctionExtended ? 'Yeni teklif geldi, süre 1 dakika uzatıldı' : null,
    });
  } catch (err) {
    console.error('Failed to send counter offer:', err);
    res.status(500).json({ error: 'Karşı teklif gönderilemedi.' });
  }
});

// ==================== JOB MESSAGES ====================

const messageSchema = z.object({
  content: z.string().trim().min(1).max(1500),
  kind: z.enum(['message', 'approval_request', 'status_card']).optional().default('message'),
});

apiRouter.post('/loads/:id/messages', requireAuth, async (req: AuthRequest, res) => {
  const requestId = String(req.params.id);
  const me = req.dbUser!;
  const parsed = messageSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Mesaj boş olamaz.' });
  }

  try {
    const loadRows = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, requestId))
      .limit(1);
    const load = loadRows[0];
    if (!load) return res.status(404).json({ error: 'İlan bulunamadı.' });

    const myOffer = await db
      .select({ id: offers.id })
      .from(offers)
      .where(and(eq(offers.requestId, requestId), eq(offers.carrierId, me.id)))
      .limit(1);

    const canMessage =
      me.role === 'admin' ||
      load.customerId === me.id ||
      load.assignedCarrierId === me.id ||
      myOffer.length > 0;

    if (!canMessage) {
      return res.status(403).json({
        error: 'Mesaj göndermek için ilanın sahibi, atanan taşıyıcısı veya teklif vereni olmalısınız.',
      });
    }

    const created = await db
      .insert(jobMessages)
      .values({
        requestId,
        senderId: me.id,
        kind: parsed.data.kind,
        content: parsed.data.content,
      })
      .returning();

    res.status(201).json({
      ...created[0],
      senderName: me.fullName || me.email,
    });
  } catch (err) {
    console.error('Failed to post message:', err);
    res.status(500).json({ error: 'Mesaj gönderilemedi.' });
  }
});

// ==================== CONTRACTS ====================

apiRouter.get('/contracts', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  if (me.role === 'surucu') {
    return res
      .status(403)
      .json({ error: 'Taşıyıcı firmaya bağlı sürücüler onay bekleyen sözleşmeleri görüntüleyemez.' });
  }
  try {
    const rows = await db
      .select()
      .from(contracts)
      .where(
        me.role === 'admin'
          ? undefined
          : or(eq(contracts.customerId, me.id), eq(contracts.carrierId, me.id))
      )
      .orderBy(desc(contracts.createdAt));

    const reqIds = rows.map((c) => c.requestId);
    const [reqRows, assignRows] = reqIds.length
      ? await Promise.all([
          db
            .select({
              id: loadRequests.id,
              title: loadRequests.title,
              assignedDriverName: loadRequests.assignedDriverName,
              assignedVehiclePlate: loadRequests.assignedVehiclePlate,
            })
            .from(loadRequests)
            .where(inArray(loadRequests.id, reqIds)),
          db
            .select({
              requestId: assignments.requestId,
              driverId: assignments.driverId,
              vehicleId: assignments.vehicleId,
            })
            .from(assignments)
            .where(inArray(assignments.requestId, reqIds)),
        ])
      : [[], []];

    const driverIds = assignRows.map((a) => a.driverId).filter((id): id is string => Boolean(id));
    const vehicleIds = assignRows.map((a) => a.vehicleId).filter((id): id is string => Boolean(id));
    const [drvRows, vehRows] = await Promise.all([
      driverIds.length
        ? db
            .select({ id: drivers.id, fullName: drivers.fullName })
            .from(drivers)
            .where(inArray(drivers.id, driverIds))
        : Promise.resolve([]),
      vehicleIds.length
        ? db
            .select({ id: vehicles.id, plate: vehicles.plate })
            .from(vehicles)
            .where(inArray(vehicles.id, vehicleIds))
        : Promise.resolve([]),
    ]);

    const reqMap = new Map(reqRows.map((r) => [r.id, r]));
    const assignMap = new Map(assignRows.map((a) => [a.requestId, a]));
    const drvMap = new Map(drvRows.map((d) => [d.id, d.fullName]));
    const vehMap = new Map(vehRows.map((v) => [v.id, v.plate]));

    res.json(
      rows.map((c) => {
        const reqInfo = reqMap.get(c.requestId);
        const assignInfo = assignMap.get(c.requestId);
        return {
          ...c,
          loadTitle: reqInfo?.title ?? 'Taşıma Sözleşmesi',
          driverName:
            (assignInfo?.driverId ? drvMap.get(assignInfo.driverId) : null) ??
            reqInfo?.assignedDriverName ??
            null,
          vehiclePlate:
            (assignInfo?.vehicleId ? vehMap.get(assignInfo.vehicleId) : null) ??
            reqInfo?.assignedVehiclePlate ??
            null,
        };
      })
    );
  } catch (err) {
    console.error('Failed to list contracts:', err);
    res.status(500).json({ error: 'Sözleşmeler alınamadı.' });
  }
});

apiRouter.post('/contracts/:id/sign', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const me = req.dbUser!;
  if (me.role === 'surucu') {
    return res
      .status(403)
      .json({ error: 'Taşıyıcı firmaya bağlı sürücüler sözleşme onaylayamaz.' });
  }

  try {
    const rows = await db
      .select()
      .from(contracts)
      .where(eq(contracts.id, id))
      .limit(1);
    const contract = rows[0];
    if (!contract) return res.status(404).json({ error: 'Sözleşme bulunamadı.' });

    const isCustomer = contract.customerId === me.id;
    const isCarrier = contract.carrierId === me.id;
    if (!isCustomer && !isCarrier) {
      return res.status(403).json({ error: 'Bu sözleşmeyi imzalama yetkiniz yok.' });
    }

    const now = new Date();
    const customerApprovedAt = isCustomer
      ? contract.customerApprovedAt ?? now
      : contract.customerApprovedAt;
    const carrierApprovedAt = isCarrier
      ? contract.carrierApprovedAt ?? now
      : contract.carrierApprovedAt;
    const fullySignedAt =
      customerApprovedAt && carrierApprovedAt ? contract.fullySignedAt ?? now : null;

    const updated = await db
      .update(contracts)
      .set({
        customerApprovedAt,
        carrierApprovedAt,
        fullySignedAt,
        updatedAt: now,
      })
      .where(eq(contracts.id, id))
      .returning();

    res.json(updated[0]);
  } catch (err) {
    console.error('Failed to sign contract:', err);
    res.status(500).json({ error: 'Sözleşme onaylanamadı.' });
  }
});

// ==================== CARRIER FLEET & TRACKING ====================

apiRouter.get('/carrier/fleet', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  try {
    const [myVehicles, myDrivers, myJobs, myAssignments, myTrips, myLiveLocs, myContracts, myInvoices] =
      await Promise.all([
        db
          .select()
          .from(vehicles)
          .where(eq(vehicles.carrierId, me.id))
          .orderBy(desc(vehicles.createdAt)),
        db
          .select()
          .from(drivers)
          .where(eq(drivers.carrierId, me.id))
          .orderBy(desc(drivers.createdAt)),
        db
          .select()
          .from(loadRequests)
          .where(eq(loadRequests.assignedCarrierId, me.id))
          .orderBy(desc(loadRequests.createdAt)),
        db.select().from(assignments).where(eq(assignments.carrierId, me.id)),
        db
          .select()
          .from(trips)
          .where(eq(trips.carrierId, me.id))
          .orderBy(desc(trips.createdAt)),
        db.select().from(liveLocations).where(eq(liveLocations.carrierId, me.id)),
        db
          .select()
          .from(contracts)
          .where(eq(contracts.carrierId, me.id))
          .orderBy(desc(contracts.createdAt)),
        db
          .select()
          .from(invoices)
          .where(eq(invoices.carrierId, me.id))
          .orderBy(desc(invoices.issuedAt)),
      ]);

    const jobTitleMap = new Map(myJobs.map((j) => [j.id, j.title]));

    res.json({
      vehicles: myVehicles.map((v) => ({
        ...v,
        status: toVehicleStatus(v.status),
      })),
      drivers: myDrivers,
      jobs: myJobs,
      assignments: myAssignments.map((a) => ({
        ...a,
        assignmentCode: resolveEntityCode(a.assignmentCode, 'ASN', a.id),
        bridgeStatus: toAssignmentBridgeStatus(a.status),
      })),
      trips: myTrips,
      liveLocations: myLiveLocs,
      contracts: myContracts.map((c) => ({
        id: c.id,
        requestId: c.requestId,
        loadTitle: jobTitleMap.get(c.requestId) ?? 'Taşıma Sözleşmesi',
        price: Number(c.price),
        customerApprovedAt: c.customerApprovedAt,
        carrierApprovedAt: c.carrierApprovedAt,
        fullySignedAt: c.fullySignedAt,
        createdAt: c.createdAt,
      })),
      invoices: myInvoices.map((inv) => ({
        id: inv.id,
        requestId: inv.requestId,
        amount: Number(inv.amount),
        issuedAt: inv.issuedAt,
      })),
    });
  } catch (err) {
    console.error('Failed to fetch fleet:', err);
    res.status(500).json({ error: 'Filo bilgileri alınamadı.' });
  }
});

const vehicleSchema = z.object({
  plate: z.string().trim().min(2).max(20),
  brandModel: z.string().trim().max(120).optional(),
  status: z.enum(['boşta', 'seferde']).optional(),
  chassisNo: z.string().trim().max(64).optional(),
  trackerDeviceNo: z.string().trim().max(64).optional(),
  loadCapacityKg: z.number().nonnegative().nullable().optional(),
  loadLengthCm: z.number().nonnegative().nullable().optional(),
  loadWidthCm: z.number().nonnegative().nullable().optional(),
  loadHeightCm: z.number().nonnegative().nullable().optional(),
});

apiRouter.post('/carrier/vehicles', requireAuth, async (req: AuthRequest, res) => {
  const parsed = vehicleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçerli bir plaka ve araç bilgisi girin.' });
  }
  try {
    const vehicleCode = generateEntityCode('VEH');
    const created = await db
      .insert(vehicles)
      .values({
        carrierId: req.dbUser!.id,
        vehicleCode,
        plate: parsed.data.plate.toUpperCase(),
        brandModel: parsed.data.brandModel || null,
        status: parsed.data.status ?? 'boşta',
        chassisNo: parsed.data.chassisNo ? parsed.data.chassisNo.toUpperCase() : null,
        trackerDeviceNo: parsed.data.trackerDeviceNo ? parsed.data.trackerDeviceNo.toUpperCase() : null,
        loadCapacityKg: parsed.data.loadCapacityKg ?? null,
        loadLengthCm: parsed.data.loadLengthCm ?? null,
        loadWidthCm: parsed.data.loadWidthCm ?? null,
        loadHeightCm: parsed.data.loadHeightCm ?? null,
      })
      .returning();
    res.status(201).json(created[0]);
  } catch (err) {
    console.error('Failed to add vehicle:', err);
    res.status(500).json({ error: 'Araç eklenemedi.' });
  }
});

apiRouter.patch('/carrier/vehicles/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const me = req.dbUser!;
  const parsed = vehicleSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz araç güncelleme bilgisi.' });
  }
  try {
    const updated = await db
      .update(vehicles)
      .set({
        ...(parsed.data.plate !== undefined ? { plate: parsed.data.plate.toUpperCase() } : {}),
        ...(parsed.data.brandModel !== undefined ? { brandModel: parsed.data.brandModel || null } : {}),
        ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
        ...(parsed.data.chassisNo !== undefined
          ? { chassisNo: parsed.data.chassisNo ? parsed.data.chassisNo.toUpperCase() : null }
          : {}),
        ...(parsed.data.trackerDeviceNo !== undefined
          ? {
              trackerDeviceNo: parsed.data.trackerDeviceNo
                ? parsed.data.trackerDeviceNo.toUpperCase()
                : null,
            }
          : {}),
        ...(parsed.data.loadCapacityKg !== undefined
          ? { loadCapacityKg: parsed.data.loadCapacityKg }
          : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(vehicles.id, id), eq(vehicles.carrierId, me.id)))
      .returning();
    res.json(updated[0] ?? { ok: true });
  } catch (err) {
    console.error('Failed to update vehicle:', err);
    res.status(500).json({ error: 'Araç güncellenemedi.' });
  }
});

apiRouter.delete('/carrier/vehicles/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const me = req.dbUser!;
  try {
    await db
      .delete(vehicles)
      .where(and(eq(vehicles.id, id), eq(vehicles.carrierId, me.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Failed to delete vehicle:', err);
    res.status(500).json({ error: 'Araç silinemedi.' });
  }
});

const driverSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(40).optional(),
  licenseNo: z.string().trim().max(60).optional(),
  driverEmail: z.string().trim().email().max(200).nullable().optional().or(z.literal('')),
  driverUserId: z.number().int().positive().nullable().optional(),
  vehicleId: z.string().uuid().nullable().optional(),
  licensePhotoUrl: z
    .string()
    .max(600000)
    .refine((v) => v.startsWith('data:image/') || v.startsWith('https://'), {
      message: 'Geçersiz ehliyet görseli formatı.',
    })
    .nullable()
    .optional(),
  licenseImageUri: z.string().max(600000).nullable().optional(),
});

apiRouter.post('/carrier/drivers', requireAuth, async (req: AuthRequest, res) => {
  const parsed = driverSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçerli sürücü bilgileri girin.' });
  }
  try {
    if (parsed.data.vehicleId) {
      const ownedVehicle = await db
        .select({ id: vehicles.id })
        .from(vehicles)
        .where(
          and(
            eq(vehicles.id, parsed.data.vehicleId),
            eq(vehicles.carrierId, req.dbUser!.id)
          )
        )
        .limit(1);
      if (!ownedVehicle[0]) {
        return res.status(403).json({ error: 'Seçilen araç filonuza ait değil.' });
      }
    }

    const cleanDriverEmail = parsed.data.driverEmail?.trim().toLowerCase() || null;
    const phoneNormalized = normalizePhoneE164(parsed.data.phone ?? null);
    let resolvedDriverUserId = parsed.data.driverUserId ?? null;
    if (!resolvedDriverUserId && (cleanDriverEmail || phoneNormalized)) {
      const matchedUsers = await db
        .select({ id: users.id })
        .from(users)
        .where(
          or(
            ...(cleanDriverEmail ? [sql`lower(${users.email}) = ${cleanDriverEmail}`] : []),
            ...(phoneNormalized ? [eq(users.phoneNormalized, phoneNormalized)] : [])
          )
        )
        .limit(1);
      resolvedDriverUserId = matchedUsers[0]?.id ?? null;
    }

    const rawImg = parsed.data.licensePhotoUrl ?? parsed.data.licenseImageUri ?? null;
    const safePhoto =
      rawImg && (rawImg.startsWith('data:image/') || rawImg.startsWith('https://'))
        ? rawImg
        : null;

    const driverCode = generateEntityCode('DRV');
    const created = await db
      .insert(drivers)
      .values({
        carrierId: req.dbUser!.id,
        driverCode,
        fullName: parsed.data.fullName,
        phone: parsed.data.phone || null,
        phoneNormalized,
        licenseNo: parsed.data.licenseNo || null,
        driverEmail: cleanDriverEmail,
        driverUserId: resolvedDriverUserId,
        vehicleId: parsed.data.vehicleId ?? null,
        licensePhotoUrl: safePhoto,
      })
      .returning();
    res.status(201).json(created[0]);
  } catch (err) {
    console.error('Failed to add driver:', err);
    res.status(500).json({ error: 'Sürücü eklenemedi.' });
  }
});

apiRouter.delete('/carrier/drivers/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const me = req.dbUser!;
  try {
    await db
      .delete(drivers)
      .where(and(eq(drivers.id, id), eq(drivers.carrierId, me.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Failed to delete driver:', err);
    res.status(500).json({ error: 'Sürücü silinemedi.' });
  }
});

const assignmentSchema = z.object({
  requestId: z.string().uuid(),
  vehicleId: z.string().uuid().nullable().optional(),
  driverId: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(400).optional(),
});

apiRouter.post('/carrier/assignments', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  const parsed = assignmentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz görev atama verisi.' });
  }

  try {
    const loadRows = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, parsed.data.requestId))
      .limit(1);
    const load = loadRows[0];
    if (!load) return res.status(404).json({ error: 'İlan bulunamadı.' });
    if (load.assignedCarrierId !== me.id && me.role !== 'admin') {
      return res.status(403).json({ error: 'Bu işe araç/sürücü atama yetkiniz yok.' });
    }

    let vehRecord: typeof vehicles.$inferSelect | null = null;
    if (parsed.data.vehicleId) {
      const ownVeh = await db
        .select()
        .from(vehicles)
        .where(
          and(
            eq(vehicles.id, parsed.data.vehicleId),
            eq(vehicles.carrierId, load.assignedCarrierId ?? me.id)
          )
        )
        .limit(1);
      if (!ownVeh[0]) {
        return res.status(403).json({ error: 'Seçilen araç filonuza ait değil.' });
      }
      vehRecord = ownVeh[0];
    }

    let drvRecord: typeof drivers.$inferSelect | null = null;
    if (parsed.data.driverId) {
      const ownDrv = await db
        .select()
        .from(drivers)
        .where(
          and(
            eq(drivers.id, parsed.data.driverId),
            eq(drivers.carrierId, load.assignedCarrierId ?? me.id)
          )
        )
        .limit(1);
      if (!ownDrv[0]) {
        return res.status(403).json({ error: 'Seçilen sürücü filonuza ait değil.' });
      }
      drvRecord = ownDrv[0];
    }

    let resolvedDrvUid = drvRecord?.driverUserId ?? null;
    if (!resolvedDrvUid && drvRecord?.driverEmail) {
      const matched = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.email}) = ${drvRecord.driverEmail.toLowerCase()}`)
        .limit(1);
      resolvedDrvUid = matched[0]?.id ?? null;
    }

    const assignStatus =
      load.status === 'completed'
        ? 'tamamlandı'
        : load.status === 'in_transit'
        ? 'aktif'
        : 'bekliyor';
    const autoAssignedVal = drvRecord ? 0 : 1;
    const assignmentCode = generateEntityCode('ASN', load.id);
    const requestCode = resolveEntityCode(load.requestCode, 'TLP', load.id);
    const tripCode = resolveEntityCode(load.tripCode, 'TRP', load.id);
    const now = new Date();

    const saved = await db
      .insert(assignments)
      .values({
        assignmentCode,
        tripCode,
        requestCode,
        requestId: load.id,
        carrierId: load.assignedCarrierId ?? me.id,
        vehicleId: parsed.data.vehicleId ?? null,
        vehicleCode: vehRecord ? resolveEntityCode(vehRecord.vehicleCode, 'VEH', vehRecord.id) : null,
        driverId: parsed.data.driverId ?? null,
        driverCode: drvRecord ? resolveEntityCode(drvRecord.driverCode, 'DRV', drvRecord.id) : null,
        driverUserId: resolvedDrvUid,
        driverEmail: drvRecord?.driverEmail ?? null,
        status: assignStatus,
        assignedAt: now,
        autoAssigned: autoAssignedVal,
        notes: parsed.data.notes || null,
      })
      .onConflictDoUpdate({
        target: assignments.requestId,
        set: {
          vehicleId: parsed.data.vehicleId ?? null,
          vehicleCode: vehRecord ? resolveEntityCode(vehRecord.vehicleCode, 'VEH', vehRecord.id) : null,
          driverId: parsed.data.driverId ?? null,
          driverCode: drvRecord ? resolveEntityCode(drvRecord.driverCode, 'DRV', drvRecord.id) : null,
          driverUserId: resolvedDrvUid,
          driverEmail: drvRecord?.driverEmail ?? null,
          status: assignStatus,
          assignedAt: now,
          autoAssigned: autoAssignedVal,
          notes: parsed.data.notes || null,
          updatedAt: now,
        },
      })
      .returning();

    const cargoDetails = buildCargoDetails({
      requestCode,
      title: load.title,
      vehicleType: load.vehicleType,
      weightKg: load.weightKg,
      description: load.description,
    });

    await db
      .insert(trips)
      .values({
        tripId: tripCode,
        assignmentId: saved[0]?.id ?? null,
        requestId: load.id,
        requestCode,
        carrierId: load.assignedCarrierId ?? me.id,
        origin: load.pickupAddress,
        destination: load.deliveryAddress,
        cargoDetails,
        status: assignStatus,
      })
      .onConflictDoUpdate({
        target: trips.requestId,
        set: {
          tripId: tripCode,
          assignmentId: saved[0]?.id ?? null,
          origin: load.pickupAddress,
          destination: load.deliveryAddress,
          cargoDetails,
          status: assignStatus,
          updatedAt: now,
        },
      });

    if (vehRecord) {
      await db
        .update(vehicles)
        .set({
          status: load.status === 'completed' || load.status === 'cancelled' ? 'boşta' : 'seferde',
          updatedAt: now,
        })
        .where(eq(vehicles.id, vehRecord.id));
    }

    await db
      .update(loadRequests)
      .set({
        tripCode,
        assignedVehicleId: vehRecord?.id ?? null,
        assignedVehiclePlate: vehRecord?.plate ?? null,
        assignedVehicleBrandModel: vehRecord?.brandModel ?? null,
        assignedDriverId: drvRecord?.id ?? null,
        assignedDriverUserId: resolvedDrvUid,
        assignedDriverEmail: drvRecord?.driverEmail ?? null,
        assignedDriverName: drvRecord?.fullName ?? null,
        updatedAt: now,
      })
      .where(eq(loadRequests.id, load.id));

    await pushNotification(
      load.customerId,
      'Araç ve Sürücü Atandı',
      `"${load.title}" sevkiyatınız için araç ve sürücü ataması güncellendi.`,
      '/talepler'
    );
    if (resolvedDrvUid) {
      await pushNotification(
        resolvedDrvUid,
        'Yeni Taşıma Görevi Atandı',
        `${load.title} (${load.pickupAddress} → ${load.deliveryAddress})`,
        '/tasiyici'
      );
    }

    res.json(saved[0]);
  } catch (err) {
    console.error('Failed to assign fleet:', err);
    res.status(500).json({ error: 'Görev ataması kaydedilemedi.' });
  }
});

// Role-based Dispatch Board & Direct Vehicle-to-Driver Assignment
apiRouter.get('/dispatch/board', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  if (me.role !== 'admin' && me.role !== 'tasiyici') {
    return res.status(403).json({ error: 'Sevk ekranı yalnızca yönetici ve taşıyıcılar içindir.' });
  }
  try {
    const isAdmin = me.role === 'admin';
    const [vehRows, drvRows, assignRows, userRows, locRows] = await Promise.all([
      isAdmin ? db.select().from(vehicles) : db.select().from(vehicles).where(eq(vehicles.carrierId, me.id)),
      isAdmin ? db.select().from(drivers) : db.select().from(drivers).where(eq(drivers.carrierId, me.id)),
      isAdmin
        ? db.select().from(assignments).orderBy(desc(assignments.updatedAt))
        : db.select().from(assignments).where(eq(assignments.carrierId, me.id)).orderBy(desc(assignments.updatedAt)),
      isAdmin ? db.select().from(users) : Promise.resolve([]),
      db.select().from(liveLocations),
    ]);

    const busyVehicleIds = new Set<string>();
    const busyDriverIds = new Set<string>();
    for (const a of assignRows) {
      const raw = String(a.status ?? 'bekliyor').toLowerCase();
      if (raw === 'rejected' || raw === 'tamamlandı' || raw === 'tamamlandi' || raw === 'completed') continue;
      if (a.vehicleId) busyVehicleIds.add(a.vehicleId);
      if (a.driverId) busyDriverIds.add(a.driverId);
      if (a.driverUserId) busyDriverIds.add(String(a.driverUserId));
    }

    const allVehicles = vehRows.map((v) => {
      const status = toVehicleStatus(v.status);
      const isIdle = status === 'boşta' && !busyVehicleIds.has(v.id);
      return {
        id: v.id,
        carrierId: String(v.carrierId),
        vehicleCode: resolveEntityCode(v.vehicleCode, 'VEH', v.id),
        plate: v.plate,
        brandModel: v.brandModel,
        status,
        isIdle,
        hasPendingAssignment: busyVehicleIds.has(v.id) && status === 'boşta',
        loadCapacityKg: v.loadCapacityKg,
        trackerDeviceNo: v.trackerDeviceNo,
      };
    });

    const seenUserIds = new Set<number>();
    const allDrivers: Array<{
      id: string;
      driverRecordId: string | null;
      driverUserId: string | null;
      driverCode: string;
      fullName: string;
      phone: string | null;
      email: string | null;
      carrierId: string | null;
      pairedDeviceId: string | null;
      source: 'fleet' | 'user_account';
      isBusy: boolean;
    }> = drvRows.map((d) => {
      if (d.driverUserId) seenUserIds.add(d.driverUserId);
      const isBusy =
        busyDriverIds.has(d.id) || (d.driverUserId ? busyDriverIds.has(String(d.driverUserId)) : false);
      return {
        id: d.driverUserId ? String(d.driverUserId) : d.id,
        driverRecordId: d.id,
        driverUserId: d.driverUserId ? String(d.driverUserId) : null,
        driverCode: resolveEntityCode(d.driverCode, 'DRV', d.id),
        fullName: d.fullName,
        phone: d.phone,
        email: d.driverEmail,
        carrierId: String(d.carrierId),
        pairedDeviceId: d.pairedDeviceId,
        source: 'fleet',
        isBusy,
      };
    });

    for (const u of userRows) {
      if (!isDriverRole(u.role) || seenUserIds.has(u.id)) continue;
      allDrivers.push({
        id: String(u.id),
        driverRecordId: null,
        driverUserId: String(u.id),
        driverCode: resolveEntityCode(u.driverCode, 'DRV', String(u.id)),
        fullName: u.fullName || u.email,
        phone: u.phone,
        email: u.email,
        carrierId: null,
        pairedDeviceId: u.pairedDeviceId,
        source: 'user_account' as const,
        isBusy: busyDriverIds.has(String(u.id)),
      });
    }

    const vehMap = new Map(vehRows.map((v) => [v.id, v]));
    const drvMap = new Map(drvRows.map((d) => [d.id, d]));

    res.json({
      idleVehicles: allVehicles.filter((v) => v.isIdle),
      allVehicles,
      availableDrivers: allDrivers.filter((d) => !d.isBusy),
      allDrivers,
      assignments: assignRows.map((a) => {
        const veh = a.vehicleId ? vehMap.get(a.vehicleId) : null;
        const drv = a.driverId ? drvMap.get(a.driverId) : null;
        const loc = locRows.find(
          (l) => (a.driverUserId && l.driverUserId === a.driverUserId) || (veh?.plate && l.vehiclePlate === veh.plate)
        );
        return {
          id: a.id,
          assignmentCode: resolveEntityCode(a.assignmentCode, 'ASN', a.id),
          requestId: a.requestId,
          vehicleId: a.vehicleId,
          vehicleCode: a.vehicleId ? resolveEntityCode(a.vehicleCode ?? veh?.vehicleCode, 'VEH', a.vehicleId) : null,
          vehiclePlate: veh?.plate ?? null,
          vehicleBrandModel: veh?.brandModel ?? null,
          driverId: a.driverId,
          driverUserId: a.driverUserId ? String(a.driverUserId) : null,
          driverCode: resolveEntityCode(a.driverCode ?? drv?.driverCode, 'DRV', a.driverId ?? a.id),
          driverName: drv?.fullName ?? null,
          driverPhone: drv?.phone ?? null,
          status: a.status,
          bridgeStatus: a.status === 'rejected' ? 'rejected' : toAssignmentBridgeStatus(a.status),
          assignedAt: a.assignedAt,
          acceptedAt: a.acceptedAt,
          notes: a.notes,
          liveLocation: loc
            ? { latitude: loc.latitude, longitude: loc.longitude, speedKmh: loc.speedKmh, updatedAt: loc.updatedAt }
            : null,
        };
      }),
    });
  } catch (err) {
    console.error('Failed to fetch dispatch board:', err);
    res.status(500).json({ error: 'Sevk ekranı yüklenemedi.' });
  }
});

const directDispatchSchema = z.object({
  vehicleId: z.string().uuid(),
  driverId: z.string().optional().nullable(),
  driverRecordId: z.string().uuid().optional().nullable(),
  driverUserId: z.union([z.string(), z.number()]).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

apiRouter.post('/dispatch/assign', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  if (me.role !== 'admin' && me.role !== 'tasiyici') {
    return res.status(403).json({ error: 'Araç ataması için yetkiniz yok.' });
  }
  const parsed = directDispatchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz araç veya sürücü bilgisi.' });
  }
  try {
    const vehRows = await db.select().from(vehicles).where(eq(vehicles.id, parsed.data.vehicleId)).limit(1);
    const veh = vehRows[0];
    if (!veh) return res.status(404).json({ error: 'Araç bulunamadı.' });
    if (me.role !== 'admin' && veh.carrierId !== me.id) {
      return res.status(403).json({ error: 'Bu araca atama yapamazsınız.' });
    }
    if (toVehicleStatus(veh.status) !== 'boşta') {
      return res.status(400).json({ error: 'Araç şu anda seferde.' });
    }

    let drvRow = null;
    if (parsed.data.driverRecordId) {
      const r = await db.select().from(drivers).where(eq(drivers.id, parsed.data.driverRecordId)).limit(1);
      drvRow = r[0] ?? null;
    }
    const parsedUserId = parsed.data.driverUserId ? Number(parsed.data.driverUserId) : drvRow?.driverUserId ?? null;
    const targetUserId = Number.isFinite(parsedUserId) ? parsedUserId : null;

    const [created] = await db
      .insert(assignments)
      .values({
        assignmentCode: generateEntityCode('ASN', veh.id),
        requestId: null,
        carrierId: veh.carrierId,
        vehicleId: veh.id,
        vehicleCode: resolveEntityCode(veh.vehicleCode, 'VEH', veh.id),
        driverId: drvRow?.id ?? null,
        driverCode: drvRow ? resolveEntityCode(drvRow.driverCode, 'DRV', drvRow.id) : null,
        driverUserId: targetUserId,
        driverEmail: drvRow?.driverEmail ?? null,
        driverPhoneNormalized: drvRow?.phoneNormalized ?? null,
        status: 'bekliyor',
        assignedAt: new Date(),
        autoAssigned: 0,
        notes: parsed.data.notes ?? null,
      })
      .returning();

    if (targetUserId) {
      await pushNotification(
        targetUserId,
        `${veh.plate} plakalı araca atandınız`,
        `Onayla / Başla diyerek görevi başlatabilirsiniz.`,
        '/panel'
      );
    }

    res.status(201).json({
      ok: true,
      id: created.id,
      assignmentCode: created.assignmentCode,
      vehiclePlate: veh.plate,
      status: 'bekliyor',
    });
  } catch (err) {
    console.error('Failed to create dispatch assignment:', err);
    res.status(500).json({ error: 'Araç-sürücü ataması oluşturulamadı.' });
  }
});

// Driver (surucu/driver) assignments & response endpoints
apiRouter.get('/driver/assignments', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  try {
    const myAssignments = await db
      .select()
      .from(assignments)
      .where(
        or(
          eq(assignments.driverUserId, me.id),
          sql`lower(${assignments.driverEmail}) = ${me.email.toLowerCase()}`
        )
      )
      .orderBy(desc(assignments.updatedAt));

    const reqIds = myAssignments.map((a) => a.requestId).filter((r): r is string => !!r);
    const vehIds = myAssignments
      .map((a) => a.vehicleId)
      .filter((v): v is string => !!v);

    const [loadRows, vehRows] = await Promise.all([
      reqIds.length
        ? db.select().from(loadRequests).where(inArray(loadRequests.id, reqIds))
        : Promise.resolve([]),
      vehIds.length
        ? db.select().from(vehicles).where(inArray(vehicles.id, vehIds))
        : Promise.resolve([]),
    ]);

    const loadMap = new Map(loadRows.map((l) => [l.id, l]));
    const vehMap = new Map(vehRows.map((v) => [v.id, v]));

    res.json(
      myAssignments.map((a) => {
        const load = a.requestId ? loadMap.get(a.requestId) ?? null : null;
        const veh = a.vehicleId ? vehMap.get(a.vehicleId) ?? null : null;
        return {
          ...a,
          assignmentCode: resolveEntityCode(a.assignmentCode, 'ASN', a.id),
          bridgeStatus: a.status === 'rejected' ? 'rejected' : toAssignmentBridgeStatus(a.status),
          loadTitle: load?.title ?? null,
          pickupAddress: load?.pickupAddress ?? null,
          deliveryAddress: load?.deliveryAddress ?? null,
          weightKg: load?.weightKg ?? null,
          vehicleType: load?.vehicleType ?? null,
          loadStatus: load?.status ?? null,
          vehicleCode: veh ? resolveEntityCode(veh.vehicleCode, 'VEH', veh.id) : a.vehicleCode,
          vehiclePlate: veh?.plate ?? load?.assignedVehiclePlate ?? null,
          vehicleBrandModel: veh?.brandModel ?? load?.assignedVehicleBrandModel ?? null,
        };
      })
    );
  } catch (err) {
    console.error('Failed to fetch driver assignments:', err);
    res.status(500).json({ error: 'Sürücü görevleri alınamadı.' });
  }
});

const driverRespondSchema = z.object({
  accept: z.boolean(),
  startTransit: z.boolean().optional().default(true),
});

apiRouter.post('/driver/assignments/:id/respond', requireAuth, async (req: AuthRequest, res) => {
  const assignId = String(req.params.id);
  const me = req.dbUser!;
  const parsed = driverRespondSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz yanıt verisi.' });
  }

  try {
    const rows = await db
      .select()
      .from(assignments)
      .where(eq(assignments.id, assignId))
      .limit(1);
    const assign = rows[0];
    if (!assign) return res.status(404).json({ error: 'Atama bulunamadı.' });

    const isOwner =
      me.role === 'admin' ||
      assign.driverUserId === me.id ||
      (!!assign.driverEmail &&
        assign.driverEmail.toLowerCase() === me.email.toLowerCase());
    if (!isOwner) {
      return res.status(403).json({ error: 'Bu görevi yanıtlama yetkiniz yok.' });
    }

    const load = assign.requestId
      ? (
          await db
            .select()
            .from(loadRequests)
            .where(eq(loadRequests.id, assign.requestId))
            .limit(1)
        )[0] ?? null
      : null;

    const now = new Date();
    const newAssignStatus = parsed.data.accept
      ? parsed.data.startTransit
        ? 'aktif'
        : 'bekliyor'
      : 'rejected';

    await db.transaction(async (tx) => {
      await tx
        .update(assignments)
        .set({
          driverUserId: me.id,
          status: newAssignStatus,
          ...(parsed.data.accept ? { acceptedAt: now } : {}),
          updatedAt: now,
        })
        .where(eq(assignments.id, assignId));

      if (assign.vehicleId && parsed.data.accept && parsed.data.startTransit) {
        await tx
          .update(vehicles)
          .set({ status: 'seferde', updatedAt: now })
          .where(eq(vehicles.id, assign.vehicleId));
      }

      if (load) {
        await tx
          .update(trips)
          .set({
            status: parsed.data.accept && parsed.data.startTransit ? 'aktif' : 'bekliyor',
            updatedAt: now,
          })
          .where(eq(trips.requestId, load.id));

        if (
          parsed.data.accept &&
          load.status !== 'completed' &&
          load.status !== 'cancelled'
        ) {
          await tx
            .update(loadRequests)
            .set({
              assignedDriverUserId: me.id,
              driverAcceptedAt: now,
              status: parsed.data.startTransit ? 'in_transit' : 'assigned',
              updatedAt: now,
            })
            .where(eq(loadRequests.id, load.id));
        }
      }
    });

    if (parsed.data.accept) {
      await Promise.all([
        pushNotification(
          assign.carrierId,
          'Sürücü Atamayı Onayladı',
          `${load ? load.title : 'Araç ataması'}: ${me.fullName || me.email} görevi başlattı.`,
          '/panel'
        ),
        load
          ? pushNotification(
              load.customerId,
              'Aracınız Yola Çıktı',
              `${load.title} için sürücü sevkiyata başladı.`,
              '/talepler'
            )
          : Promise.resolve(),
      ]);
    } else {
      await pushNotification(
        assign.carrierId,
        'Sürücü Atamayı Reddetti',
        `${load ? load.title : 'Araç ataması'} sürücü tarafından reddedildi.`,
        '/panel'
      );
    }

    res.json({ ok: true, status: newAssignStatus });
  } catch (err) {
    console.error('Failed to respond to driver assignment:', err);
    res.status(500).json({ error: 'Görev yanıtı kaydedilemedi.' });
  }
});

apiRouter.post('/driver/assignments/:id/complete', requireAuth, async (req: AuthRequest, res) => {
  const assignId = String(req.params.id);
  const me = req.dbUser!;
  try {
    const rows = await db.select().from(assignments).where(eq(assignments.id, assignId)).limit(1);
    const assign = rows[0];
    if (!assign) return res.status(404).json({ error: 'Atama bulunamadı.' });
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(assignments)
        .set({ status: 'tamamlandı', updatedAt: now })
        .where(eq(assignments.id, assignId));
      if (assign.vehicleId) {
        await tx
          .update(vehicles)
          .set({ status: 'boşta', updatedAt: now })
          .where(eq(vehicles.id, assign.vehicleId));
      }
      if (assign.requestId) {
        await tx
          .update(trips)
          .set({ status: 'tamamlandı', updatedAt: now })
          .where(eq(trips.requestId, assign.requestId));
      }
    });
    res.json({ ok: true, status: 'tamamlandı' });
  } catch (err) {
    console.error('Failed to complete driver assignment:', err);
    res.status(500).json({ error: 'Görev tamamlanamadı.' });
  }
});

const locationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  speedKmh: z.number().nonnegative().nullable().optional(),
  heading: z.number().nullable().optional(),
  activeRequestId: z.string().uuid().nullable().optional(),
  vehiclePlate: z.string().trim().max(30).nullable().optional(),
});

apiRouter.post('/carrier/location', requireAuth, async (req: AuthRequest, res) => {
  const parsed = locationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz konum koordinatı.' });
  }
  const me = req.dbUser!;
  try {
    let targetCarrierId = me.id;
    let resolvedPlate = parsed.data.vehiclePlate ?? null;
    if (parsed.data.activeRequestId) {
      const loadRows = await db
        .select()
        .from(loadRequests)
        .where(eq(loadRequests.id, parsed.data.activeRequestId))
        .limit(1);
      const l = loadRows[0];
      if (
        l &&
        (l.assignedCarrierId === me.id ||
          l.assignedDriverUserId === me.id ||
          l.assignedDriverEmail?.toLowerCase() === me.email.toLowerCase())
      ) {
        if (l.assignedCarrierId) targetCarrierId = l.assignedCarrierId;
        if (!resolvedPlate && l.assignedVehiclePlate) {
          resolvedPlate = l.assignedVehiclePlate;
        }
      }
    }

    const isDriver = isDriverRole(me.role) || targetCarrierId !== me.id;
    const saved = await db
      .insert(liveLocations)
      .values({
        carrierId: targetCarrierId,
        driverUserId: isDriver ? me.id : null,
        driverName: isDriver ? me.fullName || me.email : null,
        vehiclePlate: resolvedPlate,
        activeRequestId: parsed.data.activeRequestId ?? null,
        latitude: parsed.data.latitude,
        longitude: parsed.data.longitude,
        speedKmh: parsed.data.speedKmh ?? null,
        heading: parsed.data.heading ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: liveLocations.carrierId,
        set: {
          driverUserId: isDriver ? me.id : null,
          driverName: isDriver ? me.fullName || me.email : null,
          vehiclePlate: resolvedPlate,
          activeRequestId: parsed.data.activeRequestId ?? null,
          latitude: parsed.data.latitude,
          longitude: parsed.data.longitude,
          speedKmh: parsed.data.speedKmh ?? null,
          heading: parsed.data.heading ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();
    res.json(saved[0]);
  } catch (err) {
    console.error('Failed to update live location:', err);
    res.status(500).json({ error: 'Konum güncellenemedi.' });
  }
});

// ==================== ADMIN MANAGEMENT PANEL ====================

apiRouter.use('/admin', requireAuth, requireAdmin);

apiRouter.get('/admin/overview', async (_req, res) => {
  try {
    const [allUsers, allLoads, allInvoices, allLedger, allLeads] = await Promise.all([
      db.select({ id: users.id, role: users.role }).from(users),
      db.select({ id: loadRequests.id, status: loadRequests.status }).from(loadRequests),
      db.select({ amount: invoices.amount, issuedAt: invoices.issuedAt }).from(invoices),
      db.select({ amount: adminLedger.amount, createdAt: adminLedger.createdAt }).from(adminLedger),
      db.select({ id: leads.id, status: leads.status }).from(leads),
    ]);

    const now = new Date();
    const ym = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const yr = String(now.getUTCFullYear());

    const sumPeriod = (
      items: Array<{ amount: number; date: Date }>,
      key: string
    ) =>
      items.reduce((acc, item) => {
        const d = new Date(item.date);
        const val =
          key.length === 4
            ? String(d.getUTCFullYear())
            : `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        return val === key ? acc + Number(item.amount) : acc;
      }, 0);

    res.json({
      carriers: allUsers.filter((u) => u.role === 'tasiyici').length,
      drivers: allUsers.filter((u) => u.role === 'surucu').length,
      customers: allUsers.filter((u) => u.role === 'musteri').length,
      admins: allUsers.filter((u) => u.role === 'admin').length,
      open_requests: allLoads.filter((l) => l.status === 'open').length,
      active_requests: allLoads.filter(
        (l) => l.status === 'assigned' || l.status === 'in_transit'
      ).length,
      completed_requests: allLoads.filter((l) => l.status === 'completed').length,
      new_leads: allLeads.filter((l) => l.status === 'new' || l.status === 'yeni').length,
      revenue_month: sumPeriod(
        allInvoices.map((i) => ({ amount: i.amount, date: i.issuedAt })),
        ym
      ),
      revenue_year: sumPeriod(
        allInvoices.map((i) => ({ amount: i.amount, date: i.issuedAt })),
        yr
      ),
      cash_total: allLedger.reduce((s, r) => s + Number(r.amount), 0),
      cash_month: sumPeriod(
        allLedger.map((l) => ({ amount: l.amount, date: l.createdAt })),
        ym
      ),
    });
  } catch (err) {
    console.error('Admin overview failed:', err);
    res.status(500).json({ error: 'Yönetim özeti alınamadı.' });
  }
});

apiRouter.get('/admin/users', async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(users)
      .orderBy(desc(users.createdAt));
    res.json(rows);
  } catch (err) {
    console.error('Admin list users failed:', err);
    res.status(500).json({ error: 'Kullanıcı listesi alınamadı.' });
  }
});

const rolePatchSchema = z.object({
  role: z.enum(['musteri', 'tasiyici', 'surucu', 'admin']),
  department: z.string().trim().max(50).nullable().optional(),
});

apiRouter.patch('/admin/users/:id/role', async (req: AuthRequest, res) => {
  const userId = Number(req.params.id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Geçersiz kullanıcı ID.' });
  }
  const parsed = rolePatchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz rol veya departman.' });
  }

  try {
    const updated = await db
      .update(users)
      .set({
        role: parsed.data.role,
        department: parsed.data.role === 'admin' ? parsed.data.department ?? 'mudur' : null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();

    if (!updated[0]) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });

    await db.insert(roleAuditLog).values({
      userId,
      action: 'admin_role_updated',
      role: parsed.data.role,
      department: updated[0].department,
      changedBy: req.dbUser!.id,
    });

    res.json(updated[0]);
  } catch (err) {
    console.error('Admin update role failed:', err);
    res.status(500).json({ error: 'Kullanıcı rolü güncellenemedi.' });
  }
});

apiRouter.get('/admin/carriers', async (_req, res) => {
  try {
    const [carrierUsers, allInvoices, allRequests, allVehicles] = await Promise.all([
      db.select().from(users).where(eq(users.role, 'tasiyici')).orderBy(desc(users.createdAt)),
      db.select().from(invoices),
      db.select().from(loadRequests),
      db.select().from(vehicles),
    ]);

    res.json(
      carrierUsers.map((c) => {
        const inv = allInvoices.filter((i) => i.carrierId === c.id);
        const done = allRequests.filter(
          (r) =>
            r.assignedCarrierId === c.id &&
            (r.status === 'delivered' || r.status === 'completed')
        );
        const fleetCount = allVehicles.filter((v) => v.carrierId === c.id).length;
        return {
          ...c,
          shipments: done.length,
          vehicle_count: fleetCount,
          invoice_count: inv.length,
          total_amount: inv.reduce((s, i) => s + Number(i.amount), 0),
        };
      })
    );
  } catch (err) {
    console.error('Admin carriers failed:', err);
    res.status(500).json({ error: 'Taşıyıcı listesi alınamadı.' });
  }
});

apiRouter.get('/admin/carriers/:id', async (req, res) => {
  const carrierId = Number(req.params.id);
  if (!Number.isInteger(carrierId) || carrierId <= 0) {
    return res.status(400).json({ error: 'Geçersiz taşıyıcı ID.' });
  }
  try {
    const [profileRows, invRows, vehRows, drvRows] = await Promise.all([
      db.select().from(users).where(eq(users.id, carrierId)).limit(1),
      db
        .select()
        .from(invoices)
        .where(eq(invoices.carrierId, carrierId))
        .orderBy(desc(invoices.issuedAt)),
      db
        .select()
        .from(vehicles)
        .where(eq(vehicles.carrierId, carrierId))
        .orderBy(desc(vehicles.createdAt)),
      db
        .select()
        .from(drivers)
        .where(eq(drivers.carrierId, carrierId))
        .orderBy(desc(drivers.createdAt)),
    ]);

    if (!profileRows[0]) {
      return res.status(404).json({ error: 'Taşıyıcı bulunamadı.' });
    }

    res.json({
      profile: profileRows[0],
      invoices: invRows,
      vehicles: vehRows.map((v) => ({
        ...v,
        drivers: drvRows.filter((d) => d.vehicleId === v.id),
      })),
      drivers: drvRows,
      grand_total: invRows.reduce((s, i) => s + Number(i.amount), 0),
    });
  } catch (err) {
    console.error('Admin carrier detail failed:', err);
    res.status(500).json({ error: 'Taşıyıcı detayı alınamadı.' });
  }
});

apiRouter.get('/admin/customers', async (_req, res) => {
  try {
    const [customerUsers, allRequests, allInvoices] = await Promise.all([
      db.select().from(users).where(eq(users.role, 'musteri')).orderBy(desc(users.createdAt)),
      db.select().from(loadRequests),
      db.select().from(invoices),
    ]);

    res.json(
      customerUsers.map((c) => {
        const reqs = allRequests.filter((r) => r.customerId === c.id);
        const completed = reqs.filter((r) => r.status === 'completed').length;
        const spend = allInvoices
          .filter((i) => i.customerId === c.id)
          .reduce((s, i) => s + Number(i.amount), 0);
        return {
          ...c,
          requests: reqs.length,
          completed,
          total_spend: spend,
        };
      })
    );
  } catch (err) {
    console.error('Admin customers failed:', err);
    res.status(500).json({ error: 'Müşteri listesi alınamadı.' });
  }
});

apiRouter.get('/admin/loads', async (_req, res) => {
  try {
    const [rows, allUsers] = await Promise.all([
      db.select().from(loadRequests).orderBy(desc(loadRequests.createdAt)).limit(200),
      db.select({ id: users.id, fullName: users.fullName, email: users.email }).from(users),
    ]);
    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    res.json(
      rows.map((r) => ({
        ...r,
        customerName: userMap.get(r.customerId)?.fullName || userMap.get(r.customerId)?.email || '-',
        carrierName: r.assignedCarrierId
          ? userMap.get(r.assignedCarrierId)?.fullName || userMap.get(r.assignedCarrierId)?.email || '-'
          : null,
      }))
    );
  } catch (err) {
    console.error('Admin loads failed:', err);
    res.status(500).json({ error: 'Yük listesi alınamadı.' });
  }
});

apiRouter.get('/admin/invoices', async (_req, res) => {
  try {
    const [rows, allUsers] = await Promise.all([
      db.select().from(invoices).orderBy(desc(invoices.issuedAt)),
      db.select({ id: users.id, fullName: users.fullName, email: users.email }).from(users),
    ]);
    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    res.json(
      rows.map((inv) => ({
        ...inv,
        carrierName: inv.carrierId ? userMap.get(inv.carrierId)?.fullName ?? null : null,
        customerName: inv.customerId ? userMap.get(inv.customerId)?.fullName ?? null : null,
      }))
    );
  } catch (err) {
    console.error('Admin invoices failed:', err);
    res.status(500).json({ error: 'Faturalar alınamadı.' });
  }
});

const invoiceCreateSchema = z.object({
  amount: z.number().positive(),
  carrierId: z.number().int().positive().nullable().optional(),
  customerId: z.number().int().positive().nullable().optional(),
  requestId: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(500).optional(),
  addToLedger: z.boolean().optional(),
});

apiRouter.post('/admin/invoices', async (req, res) => {
  const parsed = invoiceCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçerli bir fatura tutarı girin.' });
  }
  try {
    const created = await db
      .insert(invoices)
      .values({
        amount: parsed.data.amount,
        carrierId: parsed.data.carrierId ?? null,
        customerId: parsed.data.customerId ?? null,
        requestId: parsed.data.requestId ?? null,
        notes: parsed.data.notes || null,
        source: 'manual',
      })
      .returning();

    if (parsed.data.addToLedger) {
      await db.insert(adminLedger).values({
        invoiceId: created[0].id,
        carrierId: parsed.data.carrierId ?? null,
        requestId: parsed.data.requestId ?? null,
        amount: parsed.data.amount,
        description: parsed.data.notes || 'Fatura tahsilatı',
      });
    }

    res.status(201).json(created[0]);
  } catch (err) {
    console.error('Admin create invoice failed:', err);
    res.status(500).json({ error: 'Fatura oluşturulamadı.' });
  }
});

apiRouter.get('/admin/ledger', async (_req, res) => {
  try {
    const [rows, allUsers] = await Promise.all([
      db.select().from(adminLedger).orderBy(desc(adminLedger.createdAt)),
      db.select({ id: users.id, fullName: users.fullName }).from(users),
    ]);
    const map = new Map(allUsers.map((u) => [u.id, u.fullName]));
    const total = rows.reduce((s, r) => s + Number(r.amount), 0);
    res.json({
      rows: rows.map((r) => ({
        ...r,
        carrierName: r.carrierId ? map.get(r.carrierId) ?? null : null,
      })),
      total,
    });
  } catch (err) {
    console.error('Admin ledger failed:', err);
    res.status(500).json({ error: 'Kasa kayıtları alınamadı.' });
  }
});

const ledgerCreateSchema = z.object({
  amount: z.number(),
  description: z.string().trim().min(1).max(400),
});

apiRouter.post('/admin/ledger', async (req, res) => {
  const parsed = ledgerCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçerli tutar ve açıklama girin.' });
  }
  try {
    const created = await db
      .insert(adminLedger)
      .values({
        amount: parsed.data.amount,
        description: parsed.data.description,
      })
      .returning();
    res.status(201).json(created[0]);
  } catch (err) {
    console.error('Admin ledger create failed:', err);
    res.status(500).json({ error: 'Kasa hareketi eklenemedi.' });
  }
});

apiRouter.get('/admin/audit', async (_req, res) => {
  try {
    const [logs, allUsers] = await Promise.all([
      db.select().from(roleAuditLog).orderBy(desc(roleAuditLog.changedAt)).limit(200),
      db.select({ id: users.id, fullName: users.fullName, email: users.email }).from(users),
    ]);
    const map = new Map(allUsers.map((u) => [u.id, u.fullName || u.email]));
    res.json(
      logs.map((l) => ({
        ...l,
        userName: map.get(l.userId) ?? `#${l.userId}`,
        changedByName: l.changedBy ? map.get(l.changedBy) ?? `#${l.changedBy}` : 'Sistem',
      }))
    );
  } catch (err) {
    console.error('Admin audit failed:', err);
    res.status(500).json({ error: 'Denetim logları alınamadı.' });
  }
});

apiRouter.get('/admin/live-map', async (_req, res) => {
  try {
    const [locs, allUsers, activeLoads] = await Promise.all([
      db.select().from(liveLocations),
      db.select({ id: users.id, fullName: users.fullName, phone: users.phone }).from(users),
      db
        .select()
        .from(loadRequests)
        .where(inArray(loadRequests.status, ['open', 'assigned', 'in_transit'])),
    ]);
    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    res.json({
      carriers: locs.map((l) => ({
        ...l,
        carrierName: userMap.get(l.carrierId)?.fullName ?? `Taşıyıcı #${l.carrierId}`,
        phone: userMap.get(l.carrierId)?.phone ?? null,
      })),
      loads: activeLoads,
    });
  } catch (err) {
    console.error('Admin live map failed:', err);
    res.status(500).json({ error: 'Canlı harita verisi alınamadı.' });
  }
});

apiRouter.get('/admin/leads', async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(leads)
      .orderBy(desc(leads.createdAt))
      .limit(200);
    res.json(rows);
  } catch (err) {
    console.error('Admin leads failed:', err);
    res.status(500).json({ error: 'İletişim talepleri alınamadı.' });
  }
});

const leadPatchSchema = z.object({
  status: z
    .enum([
      'new',
      'contacted',
      'qualified',
      'closed',
      'yeni',
      'arandi',
      'teklif_verildi',
      'kapandi',
    ])
    .optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

apiRouter.patch('/admin/leads/:id', async (req, res) => {
  const id = String(req.params.id);
  const parsed = leadPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz talep güncellemesi.' });
  }
  try {
    const updated = await db
      .update(leads)
      .set({
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
        ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
        updatedAt: new Date(),
      })
      .where(eq(leads.id, id))
      .returning();
    if (!updated[0]) return res.status(404).json({ error: 'Talep bulunamadı.' });
    res.json(updated[0]);
  } catch (err) {
    console.error('Admin update lead failed:', err);
    res.status(500).json({ error: 'Talep güncellenemedi.' });
  }
});

apiRouter.get('/admin/departments', async (_req, res) => {
  try {
    const rows = await db.select().from(customDepartments);
    res.json(rows);
  } catch (err) {
    console.error('Admin departments failed:', err);
    res.status(500).json({ error: 'Departmanlar alınamadı.' });
  }
});

const documentVerificationSchema = z.object({
  srcApproved: z.boolean().optional(),
  psikoteknikApproved: z.boolean().optional(),
  ruhsatK1K2Approved: z.boolean().optional(),
  documentsVerified: z.boolean().optional(),
});

apiRouter.patch('/admin/users/:id/documents', async (req: AuthRequest, res) => {
  const userId = Number(req.params.id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Geçersiz kullanıcı ID.' });
  }
  const parsed = documentVerificationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz evrak onay verisi.' });
  }

  try {
    const existingRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const current = existingRows[0];
    if (!current) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });

    const nextSrc =
      parsed.data.srcApproved !== undefined
        ? parsed.data.srcApproved
          ? 1
          : 0
        : parsed.data.documentsVerified !== undefined
          ? parsed.data.documentsVerified
            ? 1
            : 0
          : current.srcApproved;
    const nextPsiko =
      parsed.data.psikoteknikApproved !== undefined
        ? parsed.data.psikoteknikApproved
          ? 1
          : 0
        : parsed.data.documentsVerified !== undefined
          ? parsed.data.documentsVerified
            ? 1
            : 0
          : current.psikoteknikApproved;
    const nextRuhsat =
      parsed.data.ruhsatK1K2Approved !== undefined
        ? parsed.data.ruhsatK1K2Approved
          ? 1
          : 0
        : parsed.data.documentsVerified !== undefined
          ? parsed.data.documentsVerified
            ? 1
            : 0
          : current.ruhsatK1K2Approved;

    const nextVerified =
      parsed.data.documentsVerified !== undefined
        ? parsed.data.documentsVerified
          ? 1
          : 0
        : nextSrc === 1 && nextPsiko === 1 && nextRuhsat === 1
          ? 1
          : 0;

    const updated = await db
      .update(users)
      .set({
        srcApproved: nextSrc,
        psikoteknikApproved: nextPsiko,
        ruhsatK1K2Approved: nextRuhsat,
        documentsVerified: nextVerified,
        documentsVerifiedAt: nextVerified === 1 ? new Date() : null,
        documentsVerifiedBy: nextVerified === 1 ? req.dbUser!.id : null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();

    await db.insert(roleAuditLog).values({
      userId,
      action: nextVerified === 1 ? 'admin_documents_verified' : 'admin_documents_updated',
      role: current.role,
      department: `SRC:${nextSrc} PSIKO:${nextPsiko} RUHSAT_K1K2:${nextRuhsat}`,
      changedBy: req.dbUser!.id,
    });

    if (nextVerified === 1) {
      await pushNotification(
        userId,
        'Evraklarınız Onaylandı',
        'SRC, Psikoteknik ve Ruhsat/K1-K2 evraklarınız Admin tarafından onaylandı. Artık ters ihalelere teklif verebilirsiniz.',
        '/talepler'
      );
    }

    res.json(updated[0]);
  } catch (err) {
    console.error('Admin document verification failed:', err);
    res.status(500).json({ error: 'Evrak onay durumu güncellenemedi.' });
  }
});

apiRouter.get('/admin/settlements', async (_req, res) => {
  try {
    const [rows, allUsers, allLoads] = await Promise.all([
      db.select().from(settlements).orderBy(desc(settlements.createdAt)),
      db.select({ id: users.id, fullName: users.fullName, email: users.email, companyName: users.companyName }).from(users),
      db.select({ id: loadRequests.id, title: loadRequests.title, requestCode: loadRequests.requestCode }).from(loadRequests),
    ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const loadMap = new Map(allLoads.map((l) => [l.id, l]));

    const totalFinalPrice = rows.reduce((s, r) => s + Number(r.finalPrice), 0);
    const totalCommission = rows.reduce((s, r) => s + Number(r.commissionAmount), 0);
    const totalNetPayout = rows.reduce((s, r) => s + Number(r.netPayoutAmount), 0);

    res.json({
      summary: {
        count: rows.length,
        totalFinalPrice: Math.round(totalFinalPrice * 100) / 100,
        totalCommission: Math.round(totalCommission * 100) / 100,
        totalNetPayout: Math.round(totalNetPayout * 100) / 100,
      },
      items: rows.map((r) => ({
        ...r,
        loadTitle: loadMap.get(r.requestId)?.title ?? 'Yük Sevkiyatı',
        customerName: r.customerId ? userMap.get(r.customerId)?.fullName || userMap.get(r.customerId)?.email || 'Müşteri' : '-',
        carrierName: r.carrierId
          ? userMap.get(r.carrierId)?.companyName || userMap.get(r.carrierId)?.fullName || userMap.get(r.carrierId)?.email || 'Taşıyıcı'
          : '-',
      })),
    });
  } catch (err) {
    console.error('Admin settlements failed:', err);
    res.status(500).json({ error: 'Mutabakat kayıtları alınamadı.' });
  }
});

const settlementStatusSchema = z.object({
  status: z.enum(['pending_payout', 'paid', 'disputed']),
});

apiRouter.patch('/admin/settlements/:id/status', async (req, res) => {
  const id = String(req.params.id);
  const parsed = settlementStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz mutabakat durumu.' });
  }
  try {
    const updated = await db
      .update(settlements)
      .set({
        status: parsed.data.status,
        paidAt: parsed.data.status === 'paid' ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(settlements.id, id))
      .returning();
    if (!updated[0]) return res.status(404).json({ error: 'Mutabakat kaydı bulunamadı.' });
    res.json(updated[0]);
  } catch (err) {
    console.error('Admin settlement status update failed:', err);
    res.status(500).json({ error: 'Mutabakat durumu güncellenemedi.' });
  }
});
