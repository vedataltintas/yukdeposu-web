import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  ensureFirebaseReady,
  getFirebaseAuth,
  getFirebaseAuthOrNull,
  getFirestoreDb,
} from './firebase';
import { handleFirestoreError, OperationType } from './firestore-errors';
import {
  buildCargoDetails,
  canPlaceBidProfile,
  generateEntityCode,
  getOrCreateClientDeviceId,
  isCompanyDriverProfile,
  isCompanyRole,
  isCustomerRole,
  isDriverRole,
  normalizePhoneE164,
  resolveEntityCode,
  sortBidsReverseAuction,
  toAssignmentBridgeStatus,
  toVehicleStatus,
} from './identifiers';
import { evaluateFleetAssignmentCompliance } from './fleet-compliance';
import { isNewLoadBroadcastNotification } from './notifications';
import {
  DEFAULT_SERVICE_CONTRACT_HTML,
  computeContractSha256,
  formatTurkishDate,
  renderContractFromTemplate,
  sanitizeContractHtml,
  type ContractPartyDetails,
} from './service-contract';
import {
  calculateVatBreakdown,
  round2,
  type FinanceCard,
  type FinanceCardType,
  type FinanceDashboardResponse,
  type FinanceTransaction,
  type FinanceTransactionSource,
  type FinanceTransactionStatus,
  type FinanceTransactionType,
  type VatRate,
} from './finance-accounting';
import {
  convertCurrencyAmount,
  formatBidAmountWithConversion,
  getDailyExchangeRate,
} from './exchange-rates';
import {
  getPaymentBadgeLabel,
  getPaymentTermShortLabel,
  isDeferredPaymentTerm,
  normalizeLoadPaymentMethod,
  normalizeLoadPaymentTerm,
  validateCarrierBankProfile,
} from './payment-terms';
import {
  findCarrierSubMerchantProfile,
  loadBddkFinanceState,
} from './bddk-finance-store';
import { isDemoSessionActive } from './demo-session';
import { handleDemoApiFetch } from './demo-sandbox-api';
import {
  formatAmountInWords,
  formatCurrency,
  formatCurrencyWhole,
  getActiveCurrency,
  normalizeCurrency,
} from './currency';

const VERIFIED_ADMIN_EMAIL = 'pedroalenzinho@gmail.com';

type AppRole = 'musteri' | 'customer' | 'tasiyici' | 'company' | 'surucu' | 'driver' | 'admin';

export interface PendingSignupProfile {
  fullName?: string;
  phone?: string;
  role?: 'musteri' | 'tasiyici' | 'surucu' | 'driver';
}

let pendingSignupProfile: PendingSignupProfile | null = null;

export function setPendingSignupProfile(profile: PendingSignupProfile | null) {
  pendingSignupProfile = profile;
}

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function toIsoOrNull(val: unknown): string | null {
  if (!val) return null;
  return toIso(val);
}

function cleanString(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function omitUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null) {
      out[k] = v;
    }
  }
  return out;
}

function generateSixDigitPinBrowser(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(100000 + (buf[0] % 900000));
}

function generateDistinctPinPairBrowser(): { pickupPin: string; deliveryPin: string } {
  const pickupPin = generateSixDigitPinBrowser();
  let deliveryPin = generateSixDigitPinBrowser();
  while (deliveryPin === pickupPin) {
    deliveryPin = generateSixDigitPinBrowser();
  }
  return { pickupPin, deliveryPin };
}

async function hashVerificationPin(
  requestId: string,
  stage: 'PICKUP' | 'DELIVERY',
  pin: string
): Promise<string> {
  const data = new TextEncoder().encode(`YUKDEPOSU:${requestId}:${stage}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function extractSixDigitPinFromInput(
  rawInput: unknown,
  expectedStage: 'PICKUP' | 'DELIVERY',
  expectedRequestId: string
): string | null {
  if (typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (/^\d{6}$/.test(trimmed)) return trimmed;
  const qrMatch = trimmed.match(/^YUKDEPOSU:(PICKUP|DELIVERY):([^:]+):(\d{6})$/i);
  if (qrMatch) {
    const [, stage, loadId, pin] = qrMatch;
    if (stage.toUpperCase() !== expectedStage) return null;
    if (loadId !== expectedRequestId) return null;
    return pin;
  }
  return null;
}

function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function getMinimumDecrementStep(lowestPrice: number): number {
  return Math.max(50, Math.ceil(lowestPrice * 0.02));
}

function getMinimumNextAllowedBid(lowestPrice: number): number {
  return Math.max(1, lowestPrice - getMinimumDecrementStep(lowestPrice));
}

function normalizeVehicleTypeKey(v?: string | null): string {
  return String(v ?? '')
    .trim()
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '_');
}

function vehicleMatchesLoadCriteria(
  vehicle: DocumentData,
  load: DocumentData
): boolean {
  const reqType = normalizeVehicleTypeKey(load.vehicleType as string | undefined);
  const vehType = normalizeVehicleTypeKey(
    (vehicle.vehicle_type as string | undefined) ?? (vehicle.vehicleType as string | undefined)
  );
  if (reqType && reqType !== 'hepsi' && vehType && vehType !== reqType) {
    const typeAliases: Record<string, string[]> = {
      kamyonet: ['kamyonet', 'pickup', 'panelvan', 'kapali_van'],
      panelvan: ['panelvan', 'kapali_van', 'minibus', 'kamyonet'],
      kapali_van: ['kapali_van', 'panelvan', 'kamyonet'],
      kamyon_kucuk: ['kamyon_kucuk', 'kamyon_orta', 'kamyon_buyuk', 'kamyon'],
      kamyon_orta: ['kamyon_orta', 'kamyon_buyuk', 'kamyon'],
      kamyon_buyuk: ['kamyon_buyuk', 'tir', 'kamyon'],
      tir: ['tir'],
    };
    const allowed = typeAliases[reqType] ?? [reqType];
    if (!allowed.includes(vehType)) return false;
  }

  const reqWeight = typeof load.weightKg === 'number' ? load.weightKg : 0;
  const capKg = typeof vehicle.loadCapacityKg === 'number' ? vehicle.loadCapacityKg : 0;
  if (reqWeight > 0 && capKg > 0 && capKg < reqWeight) return false;

  const reqL = typeof load.lengthCm === 'number' ? load.lengthCm : 0;
  const reqW = typeof load.widthCm === 'number' ? load.widthCm : 0;
  const reqH = typeof load.heightCm === 'number' ? load.heightCm : 0;
  const vehL = typeof vehicle.loadLengthCm === 'number' ? vehicle.loadLengthCm : 0;
  const vehW = typeof vehicle.loadWidthCm === 'number' ? vehicle.loadWidthCm : 0;
  const vehH = typeof vehicle.loadHeightCm === 'number' ? vehicle.loadHeightCm : 0;
  if (reqL > 0 && vehL > 0 && vehL < reqL) return false;
  if (reqW > 0 && vehW > 0 && vehW < reqW) return false;
  if (reqH > 0 && vehH > 0 && vehH < reqH) return false;

  return true;
}

function resolveCarrierBankDetails(
  uid: string,
  profile: DocumentData | null
): {
  accountHolder: string | null;
  bankName: string | null;
  iban: string | null;
} {
  let accountHolder = cleanString(profile?.bankAccountHolder, 160) ?? null;
  let bankName = cleanString(profile?.bankName, 120) ?? null;
  let iban = cleanString(profile?.iban, 40)?.replace(/\s+/g, '').toUpperCase() ?? null;

  if (!accountHolder || !bankName || !iban) {
    try {
      const bddkState = loadBddkFinanceState();
      const sub = findCarrierSubMerchantProfile(
        bddkState,
        uid,
        cleanString(profile?.companyName, 160) ?? cleanString(profile?.fullName, 160)
      );
      if (sub) {
        if (!accountHolder && sub.yasalUnvan) accountHolder = sub.yasalUnvan.trim();
        if (!bankName && sub.bankaAdi) bankName = sub.bankaAdi.trim();
        if (!iban && sub.iban) iban = sub.iban.replace(/\s+/g, '').toUpperCase();
      }
    } catch {
      // ignore local storage lookup errors
    }
  }

  return { accountHolder, bankName, iban };
}

async function checkFirestoreCarrierEligibility(
  db: ReturnType<typeof getFirestoreDb>,
  uid: string,
  profile: DocumentData | null,
  isAdmin: boolean,
  load: DocumentData
): Promise<{
  eligible: boolean;
  documentsApproved: boolean;
  vehicleEligible: boolean;
  bankInfoComplete: boolean;
  missingDocuments: string[];
  missingBankFields: string[];
  bankAccountHolder: string | null;
  bankName: string | null;
  iban: string | null;
  reason: string | null;
}> {
  const bankDetails = resolveCarrierBankDetails(uid, profile);
  const bankCheck = validateCarrierBankProfile(bankDetails);

  if (isAdmin) {
    return {
      eligible: true,
      documentsApproved: true,
      vehicleEligible: true,
      bankInfoComplete: true,
      missingDocuments: [],
      missingBankFields: [],
      bankAccountHolder: bankDetails.accountHolder ?? cleanString(profile?.fullName, 160) ?? 'Yük Deposu Admin',
      bankName: bankDetails.bankName ?? 'Türkiye İş Bankası',
      iban: bankCheck.valid ? bankCheck.normalizedIban : (bankDetails.iban ?? null),
      reason: null,
    };
  }

  const srcOk = Boolean(profile?.srcApproved || profile?.documentsVerified);
  const psikoOk = Boolean(profile?.psikoteknikApproved || profile?.documentsVerified);
  const ruhsatOk = Boolean(profile?.ruhsatK1K2Approved || profile?.documentsVerified);
  const missingDocuments: string[] = [];
  if (!srcOk) missingDocuments.push('SRC Belgesi');
  if (!psikoOk) missingDocuments.push('Psikoteknik Belgesi');
  if (!ruhsatOk) missingDocuments.push('Ruhsat / K1-K2 Yetki Belgesi');
  const documentsApproved = missingDocuments.length === 0;

  let vehicleEligible = false;
  try {
    const vehSnap = await getDocs(
      query(collection(db, 'vehicles'), where('carrierId', '==', uid), limit(30))
    );
    if (vehSnap.empty) {
      vehicleEligible = false;
    } else {
      vehicleEligible = vehSnap.docs.some((d) => vehicleMatchesLoadCriteria(d.data(), load));
    }
  } catch {
    vehicleEligible = false;
  }

  let reason: string | null = null;
  if (!documentsApproved) {
    reason = `Teklif verebilmek için şu evrakların Admin tarafından onaylanması gerekir: ${missingDocuments.join(', ')}.`;
  } else if (!bankCheck.valid) {
    reason = `Teklif verebilmek için profilinizde banka bilgilerinizi (${bankCheck.missingFields.join(', ')}) eksiksiz tanımlamanız gerekmektedir.`;
  } else if (!vehicleEligible) {
    reason = `Kayıtlı araçlarınız bu yükün araç tipi (${String(load.vehicleType ?? '-')}) veya tonaj/hacim (${Number(load.weightKg ?? 0)} kg) kriterine uymuyor.`;
  }

  return {
    eligible: documentsApproved && bankCheck.valid && vehicleEligible,
    documentsApproved,
    vehicleEligible,
    bankInfoComplete: bankCheck.valid,
    missingDocuments,
    missingBankFields: bankCheck.missingFields,
    bankAccountHolder: bankDetails.accountHolder,
    bankName: bankDetails.bankName,
    iban: bankCheck.valid ? bankCheck.normalizedIban : bankDetails.iban,
    reason,
  };
}

function isPrimaryAdminEmail(email?: string | null, emailVerified?: boolean | null): boolean {
  return Boolean(
    email &&
      email.toLowerCase() === VERIFIED_ADMIN_EMAIL &&
      emailVerified === true
  );
}

async function requireSignedIn() {
  const ready = await ensureFirebaseReady();
  if (!ready) {
    throw new Error(
      'Firebase API anahtarı tanımlı değil. Lütfen FIREBASE_API_KEY veya VITE_FIREBASE_API_KEY gizli değişkenini ekleyin.'
    );
  }
  const auth = getFirebaseAuth();
  const db = getFirestoreDb();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Devam etmek için oturum açmalısınız.');
  }
  return { auth, db, user };
}

async function getCurrentProfile(uid: string): Promise<DocumentData | null> {
  const db = getFirestoreDb();
  const auth = getFirebaseAuthOrNull();
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path, auth);
  }
}

async function checkIsAdmin(uid: string): Promise<boolean> {
  const auth = getFirebaseAuthOrNull();
  const user = auth?.currentUser;
  if (isPrimaryAdminEmail(user?.email, user?.emailVerified)) return true;
  const db = getFirestoreDb();
  try {
    const adminSnap = await getDoc(doc(db, 'admins', uid));
    return adminSnap.exists();
  } catch {
    return false;
  }
}

async function pushNotification(
  targetUid: string | null | undefined,
  senderUid: string,
  title: string,
  body: string,
  linkRoute = '/panel'
) {
  if (!targetUid) return;
  const db = getFirestoreDb();
  const ref = doc(collection(db, 'users', targetUid, 'notifications'));
  try {
    await setDoc(
      ref,
      omitUndefined({
        userId: targetUid,
        senderId: senderUid,
        title: title.trim().slice(0, 200),
        body: body.trim().slice(0, 1000) || undefined,
        linkRoute: linkRoute.trim().slice(0, 200) || undefined,
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    console.warn('Notification write skipped:', err);
  }
}

const DEFAULT_CONTRACT_TEMPLATE_DOC_ID = 'service_contract';

async function loadActiveContractTemplate(db: ReturnType<typeof getFirestoreDb>): Promise<{
  title: string;
  contentHtml: string;
  version: number;
  updatedAt: string;
  updatedByName: string;
}> {
  try {
    const snap = await getDoc(doc(db, 'contract_templates', DEFAULT_CONTRACT_TEMPLATE_DOC_ID));
    if (snap.exists()) {
      const d = snap.data();
      const rawHtml = typeof d.contentHtml === 'string' && d.contentHtml.trim().length >= 20
        ? sanitizeContractHtml(d.contentHtml)
        : DEFAULT_SERVICE_CONTRACT_HTML;
      return {
        title: String(d.title ?? 'Lojistik ve Taşıma Hizmet Sözleşmesi'),
        contentHtml: rawHtml,
        version: typeof d.version === 'number' && d.version >= 1 ? d.version : 1,
        updatedAt: toIso(d.updatedAt ?? d.createdAt),
        updatedByName: String(d.updatedByName ?? 'Sistem Yöneticisi'),
      };
    }
  } catch {
    // Fallback to built-in default master template when not yet customized
  }
  return {
    title: 'Lojistik ve Taşıma Hizmet Sözleşmesi',
    contentHtml: DEFAULT_SERVICE_CONTRACT_HTML,
    version: 1,
    updatedAt: new Date().toISOString(),
    updatedByName: 'Sistem Varsayılan Şablonu',
  };
}

function mapContractPartyDetails(c: DocumentData, load?: DocumentData, assign?: DocumentData): ContractPartyDetails {
  const reqId = String(c.requestId ?? '');
  const requestCode = resolveEntityCode(assign?.requestCode ?? load?.requestCode, 'TLP', reqId);
  const tripCode = resolveEntityCode(assign?.tripCode ?? load?.tripCode, 'TRP', reqId);
  const priceNum = Number(c.price ?? 0);
  const currency = normalizeCurrency(c.currency ?? load?.currency, 'TRY');
  const targetCurrency = normalizeCurrency(c.targetCurrency ?? load?.currency, currency);
  const paymentMethod = normalizeLoadPaymentMethod(
    (c.paymentMethod as string | null) ?? (load?.paymentMethod as string | null)
  );
  const paymentTerm = normalizeLoadPaymentTerm(
    (c.paymentTerm as string | null) ?? (load?.paymentTerm as string | null),
    paymentMethod
  );
  return {
    contractDate: formatTurkishDate(toIso(c.createdAt)),
    requestCode,
    tripCode,
    customerTitle: String(c.customerTitle ?? load?.customerName ?? 'Müşteri (Yük Sahibi)'),
    customerTaxId: String(c.customerTaxId ?? 'Sistemde kayıtlı'),
    customerMersis: 'Sistemde kayıtlı',
    customerAddress: String(c.customerAddress ?? load?.pickupAddress ?? 'Sistemde kayıtlı adres'),
    customerContact: String(c.customerContact ?? 'Platform üzerinden doğrulandı'),
    carrierTitle: String(c.carrierTitle ?? load?.assignedCarrierName ?? 'Taşıyıcı'),
    carrierTaxId: String(c.carrierTaxId ?? 'Sistemde kayıtlı'),
    carrierPlate: String(
      c.carrierPlate ?? assign?.vehiclePlate ?? load?.assignedVehiclePlate ?? 'Sefer atamasında belirlenecek'
    ),
    carrierLicenseNo: 'K1 / L1 Yetki Belgesi',
    carrierAddress: String(c.carrierAddress ?? 'Sistemde kayıtlı adres'),
    carrierContact: String(c.carrierContact ?? 'Platform üzerinden doğrulandı'),
    pickupAddress: String(c.pickupAddress ?? load?.pickupAddress ?? '-'),
    deliveryAddress: String(c.deliveryAddress ?? load?.deliveryAddress ?? '-'),
    cargoType: String(c.cargoType ?? load?.cargoType ?? load?.title ?? 'Ticari Yük'),
    weightKg: String(
      c.weightKgText ?? (typeof load?.weightKg === 'number' ? `${load.weightKg.toLocaleString('tr-TR')} kg` : '-')
    ),
    agreedPrice: `${formatCurrency(priceNum, currency)} (${formatAmountInWords(priceNum, currency)}) + KDV`,
    currency,
    targetCurrency,
    exchangeRate: typeof c.exchangeRate === 'number' ? c.exchangeRate : 1,
    convertedPrice: typeof c.convertedPrice === 'number' ? c.convertedPrice : priceNum,
    exchangeRateDate: (c.exchangeRateDate as string | null) ?? null,
    targetDate: String(c.targetDate ?? load?.targetDate ?? formatTurkishDate(toIso(c.createdAt))),
    paymentMethod,
    paymentTerm,
    paymentSummaryLabel: getPaymentBadgeLabel(paymentMethod, paymentTerm),
    paymentTermLabel: getPaymentTermShortLabel(paymentMethod, paymentTerm),
    carrierBankAccountHolder: (c.carrierBankAccountHolder as string | null) ?? null,
    carrierBankName: (c.carrierBankName as string | null) ?? null,
    carrierIban: (c.carrierIban as string | null) ?? null,
  };
}

type FirestoreRecord = { id: string } & DocumentData;

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of items) {
    if (!map.has(item.id)) map.set(item.id, item);
  }
  return Array.from(map.values());
}

async function pairDriverDeviceByIdentity(params: {
  uid: string;
  email: string | null;
  phoneNumber: string | null;
  currentProfile: DocumentData | null;
}): Promise<{
  driverCode: string | null;
  linkedDriverId: string | null;
  pairedDeviceId: string | null;
  matchedCarrierId: string | null;
  matchedDriverName: string | null;
}> {
  const db = getFirestoreDb();
  const deviceId = getOrCreateClientDeviceId();
  const normalizedPhone = normalizePhoneE164(
    params.phoneNumber ?? (params.currentProfile?.phone as string | undefined) ?? null
  );
  const cleanEmail = params.email?.trim().toLowerCase() ?? null;

  const queries = [
    getDocs(query(collection(db, 'drivers'), where('driverUserId', '==', params.uid), limit(5))),
  ];
  if (normalizedPhone) {
    queries.push(
      getDocs(query(collection(db, 'drivers'), where('phoneNormalized', '==', normalizedPhone), limit(5)))
    );
  }
  if (cleanEmail) {
    queries.push(
      getDocs(query(collection(db, 'drivers'), where('driverEmail', '==', cleanEmail), limit(5)))
    );
  }

  const results = await Promise.allSettled(queries);
  const matchedDocs: FirestoreRecord[] = [];
  for (const res of results) {
    if (res.status === 'fulfilled') {
      for (const d of res.value.docs) {
        matchedDocs.push({ id: d.id, ...d.data() });
      }
    }
  }
  const uniqueMatches = dedupeById(matchedDocs);
  if (uniqueMatches.length > 0) {
    const primary = uniqueMatches[0];
    const driverCode = resolveEntityCode(primary.driverCode, 'DRV', primary.id);
    for (const drv of uniqueMatches) {
      if (drv.driverUserId !== params.uid || drv.pairedDeviceId !== deviceId) {
        try {
          await updateDoc(doc(db, 'drivers', drv.id), {
            driverUserId: params.uid,
            pairedDeviceId: deviceId,
            pairedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-fatal if carrier-only record cannot be self-updated without verified phone/email token
        }
      }
    }
    return {
      driverCode,
      linkedDriverId: primary.id,
      pairedDeviceId: deviceId,
      matchedCarrierId: primary.carrierId ? String(primary.carrierId) : null,
      matchedDriverName: cleanString(primary.fullName, 100) ?? null,
    };
  }

  if (isDriverRole(params.currentProfile?.role as string | undefined)) {
    return {
      driverCode: resolveEntityCode(params.currentProfile?.driverCode, 'DRV', params.uid),
      linkedDriverId: (params.currentProfile?.linkedDriverId as string | null) ?? null,
      pairedDeviceId: (params.currentProfile?.pairedDeviceId as string | null) ?? deviceId,
      matchedCarrierId: null,
      matchedDriverName: null,
    };
  }

  return {
    driverCode: null,
    linkedDriverId: null,
    pairedDeviceId: null,
    matchedCarrierId: null,
    matchedDriverName: null,
  };
}

async function fetchUserLoads(
  uid: string,
  email: string | null,
  isAdmin: boolean,
  userRole?: AppRole | null,
  phoneNumber?: string | null
): Promise<FirestoreRecord[]> {
  const db = getFirestoreDb();
  const auth = getFirebaseAuthOrNull();
  if (isAdmin) {
    try {
      const snap = await getDocs(collection(db, 'load_requests'));
      return snap.docs.map((d): FirestoreRecord => ({ id: d.id, ...d.data() }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'load_requests', auth);
    }
  }

  // Customers strictly see only their own load requests
  if (userRole === 'musteri') {
    try {
      const snap = await getDocs(
        query(collection(db, 'load_requests'), where('customerId', '==', uid), limit(100))
      );
      return snap.docs.map((d): FirestoreRecord => ({ id: d.id, ...d.data() }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'load_requests', auth);
    }
  }

  const queries = [
    getDocs(query(collection(db, 'load_requests'), where('status', '==', 'open'), limit(100))),
    getDocs(
      query(
        collection(db, 'load_requests'),
        where('status', 'in', ['assigned', 'in_transit']),
        limit(100)
      )
    ),
    getDocs(query(collection(db, 'load_requests'), where('customerId', '==', uid), limit(100))),
    getDocs(query(collection(db, 'load_requests'), where('assignedCarrierId', '==', uid), limit(100))),
    getDocs(query(collection(db, 'load_requests'), where('assignedDriverUserId', '==', uid), limit(100))),
  ];
  const cleanEmail = email?.trim().toLowerCase();
  if (cleanEmail) {
    queries.push(
      getDocs(
        query(
          collection(db, 'load_requests'),
          where('assignedDriverEmail', '==', cleanEmail),
          limit(100)
        )
      )
    );
  }
  const normalizedPhone = normalizePhoneE164(phoneNumber ?? auth?.currentUser?.phoneNumber ?? null);
  if (normalizedPhone) {
    queries.push(
      getDocs(
        query(
          collection(db, 'load_requests'),
          where('assignedDriverPhoneNormalized', '==', normalizedPhone),
          limit(100)
        )
      )
    );
  }

  const results = await Promise.allSettled(queries);
  const all: FirestoreRecord[] = [];
  for (const res of results) {
    if (res.status === 'fulfilled') {
      for (const d of res.value.docs) {
        all.push({ id: d.id, ...d.data() });
      }
    }
  }
  return dedupeById(all);
}

async function fetchAccessibleOffers(
  uid: string,
  isAdmin: boolean
): Promise<FirestoreRecord[]> {
  const db = getFirestoreDb();
  const auth = getFirebaseAuthOrNull();
  if (isAdmin) {
    try {
      const snap = await getDocs(collection(db, 'offers'));
      return snap.docs.map((d): FirestoreRecord => ({ id: d.id, ...d.data() }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'offers', auth);
    }
  }
  const results = await Promise.allSettled([
    getDocs(query(collection(db, 'offers'), where('customerId', '==', uid))),
    getDocs(query(collection(db, 'offers'), where('carrierId', '==', uid))),
  ]);
  const all: FirestoreRecord[] = [];
  for (const res of results) {
    if (res.status === 'fulfilled') {
      for (const d of res.value.docs) {
        all.push({ id: d.id, ...d.data() });
      }
    }
  }
  return dedupeById(all);
}

async function fetchAccessibleContracts(
  uid: string,
  isAdmin: boolean
): Promise<FirestoreRecord[]> {
  const db = getFirestoreDb();
  const auth = getFirebaseAuthOrNull();
  if (isAdmin) {
    try {
      const snap = await getDocs(collection(db, 'contracts'));
      return snap.docs.map((d): FirestoreRecord => ({ id: d.id, ...d.data() }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'contracts', auth);
    }
  }
  const results = await Promise.allSettled([
    getDocs(query(collection(db, 'contracts'), where('customerId', '==', uid))),
    getDocs(query(collection(db, 'contracts'), where('carrierId', '==', uid))),
  ]);
  const all: FirestoreRecord[] = [];
  for (const res of results) {
    if (res.status === 'fulfilled') {
      for (const d of res.value.docs) {
        all.push({ id: d.id, ...d.data() });
      }
    }
  }
  return dedupeById(all);
}

async function fetchPublicProfileMap(): Promise<Map<string, DocumentData>> {
  const db = getFirestoreDb();
  const map = new Map<string, DocumentData>();
  try {
    const snap = await getDocs(
      query(
        collection(db, 'public_profiles'),
        where('role', 'in', ['musteri', 'tasiyici', 'surucu', 'driver', 'admin'])
      )
    );
    for (const d of snap.docs) {
      map.set(d.id, d.data());
    }
  } catch {
    // Non-fatal fallback
  }
  return map;
}

async function fetchAccessibleLiveLocations(
  uid: string,
  isAdmin: boolean
): Promise<FirestoreRecord[]> {
  const db = getFirestoreDb();
  if (isAdmin) {
    const snap = await getDocs(collection(db, 'live_locations'));
    return snap.docs.map((d): FirestoreRecord => ({ id: d.id, ...d.data() }));
  }
  const results = await Promise.allSettled([
    getDocs(query(collection(db, 'live_locations'), where('carrierId', '==', uid))),
    getDocs(query(collection(db, 'live_locations'), where('driverUserId', '==', uid))),
    getDocs(query(collection(db, 'live_locations'), where('activeCustomerIds', 'array-contains', uid))),
    getDocs(query(collection(db, 'live_locations'), where('activeFleetCarrierIds', 'array-contains', uid))),
  ]);
  const all: FirestoreRecord[] = [];
  for (const res of results) {
    if (res.status === 'fulfilled') {
      for (const d of res.value.docs) {
        all.push({ id: d.id, ...d.data() });
      }
    }
  }
  return dedupeById(all);
}

// ==================== MAIN ROUTER ADAPTER ====================

export async function firestoreApiFetch<T>(
  rawPath: string,
  options: RequestInit = {}
): Promise<T> {
  if (isDemoSessionActive()) {
    return handleDemoApiFetch<T>(rawPath, options);
  }
  const method = (options.method || 'GET').toUpperCase();
  const url = new URL(rawPath, window.location.origin);
  const pathname = url.pathname;
  const search = url.searchParams;
  const body =
    typeof options.body === 'string' && options.body.trim()
      ? (JSON.parse(options.body) as Record<string, unknown>)
      : {};

  // ---- PUBLIC ROUTES ----
  if (pathname === '/api/public/loads' && method === 'GET') {
    const ready = await ensureFirebaseReady();
    if (!ready) return [] as unknown as T;
    const auth = getFirebaseAuthOrNull();
    if (!auth?.currentUser) {
      // Firestore rules require signed-in user to read load_requests
      return [] as unknown as T;
    }
    const db = getFirestoreDb();
    try {
      const uid = auth.currentUser.uid;
      const results = await Promise.allSettled([
        getDocs(query(collection(db, 'load_requests'), where('status', '==', 'open'), limit(24))),
        getDocs(
          query(
            collection(db, 'load_requests'),
            where('status', 'in', ['assigned', 'in_transit']),
            limit(24)
          )
        ),
        getDocs(query(collection(db, 'load_requests'), where('customerId', '==', uid), limit(24))),
        getDocs(
          query(collection(db, 'load_requests'), where('assignedCarrierId', '==', uid), limit(24))
        ),
      ]);
      const raw: FirestoreRecord[] = [];
      for (const res of results) {
        if (res.status === 'fulfilled') {
          for (const d of res.value.docs) {
            raw.push({ id: d.id, ...d.data() });
          }
        }
      }
      const showcaseStatuses = new Set(['open', 'assigned', 'in_transit']);
      const items = dedupeById(raw)
        .filter((data) => showcaseStatuses.has(String(data.status ?? 'open')))
        .map((data) => ({
          id: data.id,
          title: String(data.title ?? ''),
          vehicleType: String(data.vehicleType ?? 'minibus'),
          pickupAddress: String(data.pickupAddress ?? ''),
          deliveryAddress: String(data.deliveryAddress ?? ''),
          weightKg: typeof data.weightKg === 'number' ? data.weightKg : null,
          status: String(data.status ?? 'open'),
          createdAt: toIso(data.createdAt),
        }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return items as unknown as T;
    } catch {
      return [] as unknown as T;
    }
  }

  if (pathname === '/api/public/leads' && method === 'POST') {
    const ready = await ensureFirebaseReady();
    const auth = getFirebaseAuthOrNull();
    if (ready && auth?.currentUser) {
      const db = getFirestoreDb();
      const fullName = cleanString(body.full_name ?? body.fullName, 120);
      if (!fullName || fullName.length < 2) {
        throw new Error('Ad Soyad en az 2 karakter olmalıdır.');
      }
      const ref = doc(collection(db, 'leads'));
      try {
        await setDoc(
          ref,
          omitUndefined({
            fullName,
            email: cleanString(body.email, 200),
            phone: cleanString(body.phone, 40),
            message: cleanString(body.message, 2000),
            status: 'yeni',
            source: cleanString(body.source, 40) ?? 'landing',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        return { ok: true, id: ref.id } as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `leads/${ref.id}`, auth);
      }
    }
    throw new Error(
      'İletişim talebi göndermek için lütfen önce Google hesabınızla giriş yapın.'
    );
  }

  // ---- AUTH & PROFILE ----
  if (pathname === '/api/auth/me' && method === 'GET') {
    const { auth, db, user } = await requireSignedIn();
    const uid = user.uid;
    const path = `users/${uid}`;
    let existing = await getCurrentProfile(uid);

    if (!existing) {
      const pending = pendingSignupProfile;
      pendingSignupProfile = null;

      const email = user.email?.trim() || `${uid}@firebase.local`;
      const isPrimaryAdmin = isPrimaryAdminEmail(user.email, user.emailVerified);
      const cleanPhone =
        cleanString(pending?.phone, 40) || cleanString(user.phoneNumber, 40);
      const phoneNormalized = normalizePhoneE164(cleanPhone ?? user.phoneNumber ?? null) ?? undefined;

      // Attempt automatic Driver_ID pairing via phone number / email on first login
      const pairing = await pairDriverDeviceByIdentity({
        uid,
        email: user.email,
        phoneNumber: cleanPhone ?? user.phoneNumber ?? null,
        currentProfile: null,
      });

      const role: AppRole = isPrimaryAdmin
        ? 'admin'
        : pending?.role && ['musteri', 'tasiyici', 'surucu', 'driver'].includes(pending.role)
        ? pending.role
        : pairing.linkedDriverId
        ? 'surucu'
        : 'musteri';

      const driverCode =
        pairing.driverCode ?? (isDriverRole(role) ? generateEntityCode('DRV', uid) : undefined);
      const pairedDeviceId =
        pairing.pairedDeviceId ?? (isDriverRole(role) ? getOrCreateClientDeviceId() : undefined);

      const fallbackName =
        cleanString(pending?.fullName, 100) ||
        pairing.matchedDriverName ||
        cleanString(user.displayName, 100) ||
        (user.email ? cleanString(user.email.split('@')[0], 100) : undefined) ||
        (cleanPhone ? `Üye ${cleanPhone.slice(-4)}` : 'Kullanıcı');
      const fullName = fallbackName.length >= 2 ? fallbackName : `${fallbackName} User`;

      const batch = writeBatch(db);
      batch.set(
        doc(db, 'users', uid),
        omitUndefined({
          uid,
          userId: uid,
          user_id: uid,
          email,
          role,
          displayName: fullName,
          name: fullName,
          fullName,
          phone: cleanPhone,
          phoneNumber: phoneNormalized ?? cleanPhone,
          phoneNormalized,
          driverCode,
          linkedDriverId: pairing.linkedDriverId ?? undefined,
          pairedDeviceId,
          department: isPrimaryAdmin ? 'super_admin' : undefined,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      batch.set(doc(db, 'public_profiles', uid), {
        userId: uid,
        displayName: fullName,
        role,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const auditRef = doc(collection(db, 'role_audit_log'));
      batch.set(auditRef, {
        userId: uid,
        userName: fullName,
        action: 'GRANT',
        role,
        changedBy: uid,
        changedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
      if (isPrimaryAdmin) {
        batch.set(doc(db, 'admins', uid), {
          userId: uid,
          email,
          createdAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path, auth);
      }
      existing = await getCurrentProfile(uid);
    } else if (pendingSignupProfile) {
      pendingSignupProfile = null;
    }

    // Sync Driver_ID and device pairing on every sign-in / refresh
    const pairing = await pairDriverDeviceByIdentity({
      uid,
      email: user.email,
      phoneNumber: user.phoneNumber ?? (existing?.phone as string | null) ?? null,
      currentProfile: existing,
    });
    const currentRole = (existing?.role as AppRole) || 'musteri';
    const nextDriverCode =
      pairing.driverCode ??
      (existing?.driverCode as string | null) ??
      (isDriverRole(currentRole) ? generateEntityCode('DRV', uid) : null);
    const nextLinkedDriverId =
      pairing.linkedDriverId ?? (existing?.linkedDriverId as string | null) ?? null;
    const nextPairedDeviceId =
      pairing.pairedDeviceId ??
      (existing?.pairedDeviceId as string | null) ??
      (isDriverRole(currentRole) ? getOrCreateClientDeviceId() : null);
    const nextPhoneNormalized = normalizePhoneE164(
      user.phoneNumber ?? (existing?.phone as string | null) ?? null
    );

    const resolvedFullName =
      (existing?.fullName as string | null) ?? (existing?.name as string | null) ?? user.displayName ?? null;

    if (
      existing &&
      (nextDriverCode !== (existing.driverCode ?? null) ||
        nextLinkedDriverId !== (existing.linkedDriverId ?? null) ||
        nextPairedDeviceId !== (existing.pairedDeviceId ?? null) ||
        !existing.uid ||
        !existing.user_id ||
        !existing.name ||
        !existing.displayName ||
        (nextPhoneNormalized && nextPhoneNormalized !== (existing.phoneNormalized ?? null)) ||
        (nextPhoneNormalized && !existing.phoneNumber))
    ) {
      try {
        await updateDoc(
          doc(db, 'users', uid),
          omitUndefined({
            uid,
            user_id: uid,
            displayName: resolvedFullName ?? undefined,
            name: resolvedFullName ?? undefined,
            driverCode: nextDriverCode ?? undefined,
            linkedDriverId: nextLinkedDriverId ?? undefined,
            pairedDeviceId: nextPairedDeviceId ?? undefined,
            phoneNumber: nextPhoneNormalized ?? (existing.phone as string | undefined) ?? undefined,
            phoneNormalized: nextPhoneNormalized ?? undefined,
            updatedAt: serverTimestamp(),
          })
        );
      } catch {
        // non-fatal sync
      }
    }

    const role = currentRole;
    return {
      id: uid,
      uid,
      userId: uid,
      email: String(existing?.email ?? user.email ?? ''),
      role,
      companyId: (existing?.companyId as string | null) ?? null,
      rating: typeof existing?.rating === 'number' ? existing.rating : 4.8,
      department: (existing?.department as string | null) ?? (role === 'admin' ? 'super_admin' : null),
      fullName: resolvedFullName,
      phone: (existing?.phone as string | null) ?? user.phoneNumber ?? null,
      fcmToken: (existing?.fcm_token as string | null) ?? null,
      driverCode: nextDriverCode,
      linkedDriverId: nextLinkedDriverId,
      pairedDeviceId: nextPairedDeviceId,
      companyName: (existing?.companyName as string | null) ?? null,
      taxNo: (existing?.taxNo as string | null) ?? null,
      taxOffice: (existing?.taxOffice as string | null) ?? null,
      address: (existing?.address as string | null) ?? null,
      documentsVerified: Boolean(existing?.documentsVerified),
      srcApproved: Boolean(existing?.srcApproved),
      psikoteknikApproved: Boolean(existing?.psikoteknikApproved),
      ruhsatK1K2Approved: Boolean(existing?.ruhsatK1K2Approved),
      isCorporateVerified: Boolean(existing?.isCorporateVerified),
      taxCertificateFileName: (existing?.taxCertificateFileName as string | null) ?? null,
      taxCertificateUploadedAt: toIsoOrNull(existing?.taxCertificateUploadedAt),
      bankAccountHolder: (existing?.bankAccountHolder as string | null) ?? null,
      bankName: (existing?.bankName as string | null) ?? null,
      iban: (existing?.iban as string | null) ?? null,
    } as unknown as T;
  }

  if (pathname === '/api/auth/profile' && method === 'PATCH') {
    const { auth, db, user } = await requireSignedIn();
    const uid = user.uid;
    const current = await getCurrentProfile(uid);
    const isAdmin = await checkIsAdmin(uid);

    const nextFullName =
      cleanString(body.fullName, 100) ||
      cleanString(current?.fullName, 100) ||
      cleanString(user.displayName, 100) ||
      'Kullanıcı';
    if (nextFullName.length < 2) {
      throw new Error('Ad Soyad en az 2 karakter olmalıdır.');
    }

    const requestedRole = typeof body.role === 'string' ? body.role : undefined;
    const currentRole = (current?.role as AppRole) || 'musteri';
    const nextRole: AppRole =
      requestedRole && ['musteri', 'tasiyici', 'surucu', 'driver'].includes(requestedRole)
        ? (requestedRole as AppRole)
        : isAdmin && requestedRole === 'admin'
        ? 'admin'
        : currentRole;

    const cleanPhone =
      body.phone !== undefined
        ? cleanString(body.phone, 40)
        : cleanString(current?.phone, 40);
    const phoneNormalized = normalizePhoneE164(cleanPhone ?? user.phoneNumber ?? null);
    const cleanCompany =
      body.companyName !== undefined
        ? cleanString(body.companyName, 140)
        : cleanString(current?.companyName, 140);

    const userUpdate: Record<string, unknown> = {
      user_id: uid,
      name: nextFullName,
      fullName: nextFullName,
      phone: cleanPhone ?? deleteField(),
      phoneNormalized: phoneNormalized ?? deleteField(),
      companyName: cleanCompany ?? deleteField(),
      taxNo:
        body.taxNo !== undefined
          ? cleanString(body.taxNo, 40) ?? deleteField()
          : cleanString(current?.taxNo, 40) ?? deleteField(),
      taxOffice:
        body.taxOffice !== undefined
          ? cleanString(body.taxOffice, 120) ?? deleteField()
          : cleanString(current?.taxOffice, 120) ?? deleteField(),
      address:
        body.address !== undefined
          ? cleanString(body.address, 300) ?? deleteField()
          : cleanString(current?.address, 300) ?? deleteField(),
      role: nextRole,
      updatedAt: serverTimestamp(),
    };
    if (body.fcmToken !== undefined || body.fcm_token !== undefined) {
      userUpdate.fcm_token = cleanString(body.fcmToken ?? body.fcm_token, 512) ?? deleteField();
    }
    if (body.bankAccountHolder !== undefined) {
      userUpdate.bankAccountHolder = cleanString(body.bankAccountHolder, 160) ?? deleteField();
    }
    if (body.bankName !== undefined) {
      userUpdate.bankName = cleanString(body.bankName, 120) ?? deleteField();
    }
    if (body.iban !== undefined) {
      const rawIban = cleanString(body.iban, 40);
      if (rawIban) {
        const normalizedIban = rawIban.replace(/\s+/g, '').toUpperCase();
        if (!/^TR\d{24}$/.test(normalizedIban)) {
          throw new Error('Geçerli bir 26 haneli TR IBAN numarası giriniz (Örn: TR00 0000 ...).');
        }
        userUpdate.iban = normalizedIban;
      } else {
        userUpdate.iban = deleteField();
      }
    }
    if (body.taxCertificateFileName !== undefined) {
      const cleanCert = cleanString(body.taxCertificateFileName, 180);
      userUpdate.taxCertificateFileName = cleanCert ?? deleteField();
      userUpdate.taxCertificateUploadedAt = cleanCert ? new Date().toISOString() : deleteField();
    }

    if (isDriverRole(nextRole) && !current?.driverCode) {
      userUpdate.driverCode = generateEntityCode('DRV', uid);
      userUpdate.pairedDeviceId = getOrCreateClientDeviceId();
    }

    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid), userUpdate);
    batch.update(doc(db, 'public_profiles', uid), {
      displayName: nextFullName,
      companyName: cleanCompany ?? deleteField(),
      role: nextRole,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`, auth);
    }
    return { ok: true } as unknown as T;
  }

  // ---- NOTIFICATIONS ----
  if (pathname === '/api/notifications' && method === 'GET') {
    const { auth, db, user } = await requireSignedIn();
    const path = `users/${user.uid}/notifications`;
    try {
      const [snap, profile] = await Promise.all([
        getDocs(query(collection(db, 'users', user.uid, 'notifications'), limit(50))),
        getCurrentProfile(user.uid),
      ]);
      const isCustomer = profile?.role === 'musteri';
      const items = snap.docs
        .filter((d) => {
          if (!isCustomer) return true;
          const data = d.data();
          return !isNewLoadBroadcastNotification({
            title: data.title,
            linkRoute: data.linkRoute,
          });
        })
        .map((d) => {
          const data = d.data();
          const isRead = data.read ? 1 : 0;
          return {
            id: d.id,
            title: String(data.title ?? ''),
            body: String(data.body ?? ''),
            link: (data.linkRoute as string | null) ?? '/panel',
            isRead,
            createdAt: toIso(data.createdAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const unreadCount = items.filter((n) => n.isRead === 0).length;
      return { unreadCount, items } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path, auth);
    }
  }

  if (pathname === '/api/notifications/read' && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const notifId = typeof body.id === 'string' ? body.id : null;
    try {
      if (notifId) {
        await updateDoc(doc(db, 'users', user.uid, 'notifications', notifId), {
          read: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        const snap = await getDocs(
          query(collection(db, 'users', user.uid, 'notifications'), where('read', '==', false))
        );
        const batch = writeBatch(db);
        for (const d of snap.docs) {
          batch.update(d.ref, { read: true, updatedAt: serverTimestamp() });
        }
        if (!snap.empty) await batch.commit();
      }
      return { ok: true } as unknown as T;
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `users/${user.uid}/notifications/${notifId ?? '*'}`,
        auth
      );
    }
  }

  // ---- DASHBOARD SUMMARY ----
  if (pathname === '/api/dashboard/summary' && method === 'GET') {
    const { db, user } = await requireSignedIn();
    const uid = user.uid;
    const [isAdmin, profile] = await Promise.all([checkIsAdmin(uid), getCurrentProfile(uid)]);
    const userRole = (profile?.role as AppRole | undefined) ?? null;
    const isCompanyDriver =
      !isAdmin &&
      isCompanyDriverProfile({
        role: userRole,
        companyId: (profile?.companyId as string | null) ?? null,
        linkedDriverId: (profile?.linkedDriverId as string | null) ?? null,
      });
    const [loads, offers, contracts, liveLocs, vehiclesSnap, driversSnap] = await Promise.all([
      fetchUserLoads(uid, user.email, isAdmin, userRole),
      isCompanyDriver ? Promise.resolve([]) : fetchAccessibleOffers(uid, isAdmin),
      isCompanyDriver ? Promise.resolve([]) : fetchAccessibleContracts(uid, isAdmin),
      fetchAccessibleLiveLocations(uid, isAdmin),
      isCompanyDriver
        ? Promise.resolve(null)
        : getDocs(query(collection(db, 'vehicles'), where('carrierId', '==', uid))).catch(() => null),
      isCompanyDriver
        ? Promise.resolve(null)
        : getDocs(query(collection(db, 'drivers'), where('carrierId', '==', uid))).catch(() => null),
    ]);

    const cleanEmail = user.email?.trim().toLowerCase() ?? null;
    const cleanPhoneNorm = normalizePhoneE164(user.phoneNumber ?? (profile?.phone as string | null) ?? null);
    const isMyAssignedDriver = (l: FirestoreRecord) =>
      l.assignedDriverUserId === uid ||
      Boolean(cleanEmail && l.assignedDriverEmail === cleanEmail) ||
      Boolean(cleanPhoneNorm && l.assignedDriverPhoneNormalized === cleanPhoneNorm);

    const openLoads = loads.filter((l) => l.status === 'open').length;
    const myLoads = loads.filter(
      (l) => l.customerId === uid || l.assignedCarrierId === uid || isMyAssignedDriver(l)
    ).length;
    const activeLoads = loads.filter(
      (l) =>
        (l.status === 'assigned' || l.status === 'in_transit') &&
        (isAdmin || l.customerId === uid || l.assignedCarrierId === uid || isMyAssignedDriver(l))
    );
    const completedJobs = loads.filter((l) => l.status === 'completed').length;
    const pendingOffers = isCompanyDriver ? 0 : offers.filter((o) => o.status === 'pending').length;
    const unsignedContracts = isCompanyDriver ? 0 : contracts.filter((c) => !c.fullySignedAt).length;
    const totalVolume = isCompanyDriver
      ? 0
      : contracts.reduce(
          (sum, c) => sum + (typeof c.price === 'number' ? c.price : 0),
          0
        );

    const activeShipments = activeLoads.map((l) => {
      const loc = liveLocs.find(
        (x) =>
          (l.assignedDriverUserId && x.driverUserId === l.assignedDriverUserId) ||
          (l.assignedCarrierId && (x.carrierId === l.assignedCarrierId || x.id === l.assignedCarrierId)) ||
          x.activeRequestId === l.id
      );
      return {
        id: l.id,
        requestCode: resolveEntityCode(l.requestCode, 'TLP', l.id),
        tripCode: resolveEntityCode(l.tripCode, 'TRP', l.id),
        title: String(l.title ?? ''),
        vehicleType: String(l.vehicleType ?? 'minibus'),
        pickupAddress: String(l.pickupAddress ?? ''),
        deliveryAddress: String(l.deliveryAddress ?? ''),
        status: String(l.status ?? 'assigned'),
        liveLocation: loc
          ? {
              carrierId: String(loc.carrierId ?? loc.id),
              latitude: Number(loc.latitude ?? 0),
              longitude: Number(loc.longitude ?? 0),
              speedKmh: typeof loc.speedKmh === 'number' ? loc.speedKmh : null,
              updatedAt: toIso(loc.updatedAt),
            }
          : null,
      };
    });

    return {
      kpis: {
        openLoads,
        myLoads,
        activeShipments: activeLoads.length,
        completedJobs,
        pendingOffers,
        unsignedContracts,
        vehicleCount: vehiclesSnap?.size ?? 0,
        driverCount: driversSnap?.size ?? 0,
        totalVolume,
      },
      activeShipments,
    } as unknown as T;
  }

  // ---- LOADS ----
  if (pathname === '/api/loads' && method === 'GET') {
    const { user } = await requireSignedIn();
    const uid = user.uid;
    const [isAdmin, profile] = await Promise.all([checkIsAdmin(uid), getCurrentProfile(uid)]);
    const userRole = (profile?.role as AppRole | undefined) ?? null;
    const isCustomer = !isAdmin && isCustomerRole(userRole);
    const isCompanyDriver =
      !isAdmin &&
      isCompanyDriverProfile({
        role: userRole,
        companyId: (profile?.companyId as string | null) ?? null,
        linkedDriverId: (profile?.linkedDriverId as string | null) ?? null,
      });
    const cleanEmail = user.email?.trim().toLowerCase() ?? null;
    const cleanPhoneNorm = normalizePhoneE164(user.phoneNumber ?? (profile?.phone as string | null) ?? null);
    const [loads, offers] = await Promise.all([
      fetchUserLoads(uid, user.email, isAdmin, userRole, user.phoneNumber ?? (profile?.phone as string | null)),
      isCompanyDriver ? Promise.resolve([]) : fetchAccessibleOffers(uid, isAdmin),
    ]);

    const scope = search.get('scope') || 'all';
    const vehicleTypeFilter = search.get('vehicleType') || '';
    const q = (search.get('q') || '').trim().toLowerCase();

    const filtered = loads
      .filter((l) => {
        if (isCustomer && l.customerId !== uid) return false;
        // Showcase ("open") keeps assigned/in_transit loads visible with passive bid button
        if (
          scope === 'open' &&
          l.status !== 'open' &&
          l.status !== 'assigned' &&
          l.status !== 'in_transit'
        ) {
          return false;
        }
        if (
          scope === 'mine' &&
          l.customerId !== uid &&
          l.assignedCarrierId !== uid &&
          l.assignedDriverUserId !== uid &&
          !(cleanEmail && l.assignedDriverEmail === cleanEmail) &&
          !(cleanPhoneNorm && l.assignedDriverPhoneNormalized === cleanPhoneNorm)
        ) {
          return false;
        }
        if (scope === 'active' && l.status !== 'assigned' && l.status !== 'in_transit') {
          return false;
        }
        if (scope === 'completed' && l.status !== 'completed' && l.status !== 'delivered') return false;
        if (vehicleTypeFilter && l.vehicleType !== vehicleTypeFilter) return false;
        if (q) {
          const reqCode = resolveEntityCode(l.requestCode, 'TLP', l.id);
          const trpCode = l.tripCode ? String(l.tripCode) : '';
          const hay = `${reqCode} ${trpCode} ${l.title ?? ''} ${l.cargoType ?? ''} ${l.pickupAddress ?? ''} ${l.deliveryAddress ?? ''} ${l.description ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((l) => {
        const loadOffers = offers.filter((o) => o.requestId === l.id && o.status !== 'withdrawn');
        const prices = loadOffers
          .map((o) =>
            typeof o.convertedAmount === 'number' && o.convertedAmount > 0
              ? Number(o.convertedAmount)
              : Number(o.price)
          )
          .filter((n) => Number.isFinite(n) && n > 0);
        const statusStr = String(l.status ?? 'open');
        const hasTrip =
          statusStr === 'assigned' ||
          statusStr === 'in_transit' ||
          statusStr === 'delivered' ||
          statusStr === 'completed';
        return {
          id: l.id,
          requestCode: resolveEntityCode(l.requestCode, 'TLP', l.id),
          tripCode: hasTrip ? resolveEntityCode(l.tripCode, 'TRP', l.id) : (l.tripCode ? String(l.tripCode) : null),
          customerId: String(l.customerId ?? ''),
          assignedCarrierId: l.assignedCarrierId ? String(l.assignedCarrierId) : null,
          acceptedBidId: (l.acceptedBidId as string | null) ?? null,
          title: String(l.title ?? ''),
          cargoType: (l.cargoType as string | null) ?? null,
          targetDate: (l.targetDate as string | null) ?? null,
          description: (l.description as string | null) ?? null,
          vehicleType: String(l.vehicleType ?? 'minibus'),
          pickupAddress: String(l.pickupAddress ?? ''),
          deliveryAddress: String(l.deliveryAddress ?? ''),
          pickupLat: typeof l.pickupLat === 'number' ? l.pickupLat : null,
          pickupLng: typeof l.pickupLng === 'number' ? l.pickupLng : null,
          deliveryLat: typeof l.deliveryLat === 'number' ? l.deliveryLat : null,
          deliveryLng: typeof l.deliveryLng === 'number' ? l.deliveryLng : null,
          weightKg: typeof l.weightKg === 'number' ? l.weightKg : null,
          lengthCm: typeof l.lengthCm === 'number' ? l.lengthCm : null,
          widthCm: typeof l.widthCm === 'number' ? l.widthCm : null,
          heightCm: typeof l.heightCm === 'number' ? l.heightCm : null,
          auctionDurationMinutes:
            typeof l.auctionDurationMinutes === 'number' ? l.auctionDurationMinutes : null,
          auctionEndsAt: typeof l.auctionEndsAt === 'string' ? l.auctionEndsAt : null,
          auctionExtendedCount:
            typeof l.auctionExtendedCount === 'number' ? l.auctionExtendedCount : 0,
          lastExtensionAt: typeof l.lastExtensionAt === 'string' ? l.lastExtensionAt : null,
          finalPrice: typeof l.finalPrice === 'number' ? l.finalPrice : null,
          budgetAmount: typeof l.budgetAmount === 'number' ? l.budgetAmount : null,
          currency: normalizeCurrency(l.currency, 'TRY'),
          paymentMethod: normalizeLoadPaymentMethod(l.paymentMethod as string | null),
          paymentTerm: normalizeLoadPaymentTerm(
            l.paymentTerm as string | null,
            normalizeLoadPaymentMethod(l.paymentMethod as string | null)
          ),
          status: statusStr,
          customerName: String(l.customerName ?? 'Müşteri'),
          carrierName: (l.assignedCarrierName as string | null) ?? null,
          carrierCompany: null,
          carrierPhone: null,
          offerCount: loadOffers.length,
          lowestOffer: prices.length > 0 ? Math.min(...prices) : null,
          createdAt: toIso(l.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return filtered as unknown as T;
  }

  if (pathname === '/api/loads' && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const uid = user.uid;
    const [profile, isAdmin] = await Promise.all([getCurrentProfile(uid), checkIsAdmin(uid)]);

    const title = cleanString(body.title, 200);
    const pickupAddress = cleanString(body.pickupAddress, 300);
    const deliveryAddress = cleanString(body.deliveryAddress, 300);
    const vehicleType = cleanString(body.vehicleType, 50) ?? 'minibus';
    const rawWeight = Number(body.weightKg);
    const weightKg = Number.isFinite(rawWeight) && rawWeight > 0 ? rawWeight : 100;

    if (!title || title.length < 3) throw new Error('İlan başlığı en az 3 karakter olmalıdır.');
    if (!pickupAddress || pickupAddress.length < 3 || !deliveryAddress || deliveryAddress.length < 3) {
      throw new Error('Çıkış ve varış adresleri en az 3 karakter olmalıdır.');
    }

    const paymentMethod = normalizeLoadPaymentMethod(body.paymentMethod as string | null);
    const paymentTerm = normalizeLoadPaymentTerm(body.paymentTerm as string | null, paymentMethod);
    if (isDeferredPaymentTerm(paymentTerm) && !isAdmin && !Boolean(profile?.isCorporateVerified)) {
      throw new Error(
        'Vadeli ilan açabilmek için profilinizden vergi levhanızı yükleyip kurumsal onay almanız gerekmektedir.'
      );
    }

    const customerName =
      cleanString(profile?.fullName, 120) ||
      cleanString(user.displayName, 120) ||
      'Müşteri';

    const rawPickupLat = body.pickupLat !== undefined && body.pickupLat !== null ? Number(body.pickupLat) : undefined;
    const rawPickupLng = body.pickupLng !== undefined && body.pickupLng !== null ? Number(body.pickupLng) : undefined;
    const pickupLat =
      rawPickupLat !== undefined && Number.isFinite(rawPickupLat) && rawPickupLat >= -90 && rawPickupLat <= 90
        ? rawPickupLat
        : undefined;
    const pickupLng =
      rawPickupLng !== undefined && Number.isFinite(rawPickupLng) && rawPickupLng >= -180 && rawPickupLng <= 180
        ? rawPickupLng
        : undefined;

    const rawDeliveryLat = body.deliveryLat !== undefined && body.deliveryLat !== null ? Number(body.deliveryLat) : undefined;
    const rawDeliveryLng = body.deliveryLng !== undefined && body.deliveryLng !== null ? Number(body.deliveryLng) : undefined;
    const deliveryLat =
      rawDeliveryLat !== undefined && Number.isFinite(rawDeliveryLat) && rawDeliveryLat >= -90 && rawDeliveryLat <= 90
        ? rawDeliveryLat
        : undefined;
    const deliveryLng =
      rawDeliveryLng !== undefined && Number.isFinite(rawDeliveryLng) && rawDeliveryLng >= -180 && rawDeliveryLng <= 180
        ? rawDeliveryLng
        : undefined;

    const rawDuration = Number(body.auctionDurationMinutes);
    const auctionDurationMinutes =
      Number.isFinite(rawDuration) && rawDuration >= 5 && rawDuration <= 10080
        ? Math.round(rawDuration)
        : 30;
    const auctionEndsAt = new Date(Date.now() + auctionDurationMinutes * 60 * 1000).toISOString();

    const toOptionalPositive = (v: unknown): number | undefined => {
      if (v === undefined || v === null || v === '') return undefined;
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? n : undefined;
    };

    const ref = doc(collection(db, 'load_requests'));
    const requestCode = generateEntityCode('TLP', ref.id);
    try {
      await setDoc(
        ref,
        omitUndefined({
          requestCode,
          customerId: uid,
          customerName,
          title,
          cargoType: cleanString(body.cargoType, 80),
          targetDate: cleanString(body.targetDate, 40),
          description: cleanString(body.description, 2000),
          weightKg,
          lengthCm: toOptionalPositive(body.lengthCm),
          widthCm: toOptionalPositive(body.widthCm),
          heightCm: toOptionalPositive(body.heightCm),
          vehicleType,
          pickupAddress,
          deliveryAddress,
          pickupLat,
          pickupLng,
          deliveryLat,
          deliveryLng,
          auctionDurationMinutes,
          auctionEndsAt,
          auctionExtendedCount: 0,
          currency: normalizeCurrency(body.currency, getActiveCurrency()),
          budgetAmount: toOptionalPositive(body.budgetAmount),
          paymentMethod,
          paymentTerm,
          status: 'open',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Notify ONLY carriers (tasiyici) and drivers (surucu/driver) — never other customers (musteri)
      try {
        const recipientsSnap = await getDocs(
          query(
            collection(db, 'public_profiles'),
            where('role', 'in', ['tasiyici', 'surucu', 'driver']),
            limit(100)
          )
        );
        const targetIds = recipientsSnap.docs
          .filter((d) => {
            const targetRole = String(d.data().role ?? '');
            return d.id !== uid && (targetRole === 'tasiyici' || isDriverRole(targetRole));
          })
          .map((d) => d.id);

        if (targetIds.length > 0) {
          const notifBatch = writeBatch(db);
          const notifBody = `[${requestCode}] ${title} (${pickupAddress} → ${deliveryAddress})`.slice(0, 1000);
          for (const targetUid of targetIds) {
            const notifRef = doc(collection(db, 'users', targetUid, 'notifications'));
            notifBatch.set(notifRef, {
              userId: targetUid,
              senderId: uid,
              title: 'Yeni Yük İlanı',
              body: notifBody,
              linkRoute: '/talepler',
              read: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await notifBatch.commit();
        }
      } catch (notifyErr) {
        console.warn('New load carrier/driver notification dispatch skipped:', notifyErr);
      }

      return { id: ref.id, requestCode } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `load_requests/${ref.id}`, auth);
    }
  }

  // GET /api/loads/:id
  const loadDetailMatch = pathname.match(/^\/api\/loads\/([^/]+)$/);
  if (loadDetailMatch && method === 'GET') {
    const { auth, db, user } = await requireSignedIn();
    const requestId = decodeURIComponent(loadDetailMatch[1]);
    const uid = user.uid;
    const [isAdmin, profile] = await Promise.all([checkIsAdmin(uid), getCurrentProfile(uid)]);

    let loadSnap;
    try {
      loadSnap = await getDoc(doc(db, 'load_requests', requestId));
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `load_requests/${requestId}`, auth);
    }
    if (!loadSnap.exists()) throw new Error('İlan bulunamadı.');
    const l = loadSnap.data();

    if (!isAdmin && profile?.role === 'musteri' && String(l.customerId ?? '') !== uid) {
      throw new Error('Sadece kendi oluşturduğunuz yük taleplerini görüntüleyebilirsiniz.');
    }

    const cleanPhoneNorm = normalizePhoneE164(user.phoneNumber ?? (profile?.phone as string | null) ?? null);
    const isParticipant =
      isAdmin ||
      String(l.customerId ?? '') === uid ||
      String(l.assignedCarrierId ?? '') === uid ||
      String(l.assignedDriverUserId ?? '') === uid ||
      Boolean(
        user.email &&
          String(l.assignedDriverEmail ?? '').toLowerCase() === user.email.toLowerCase()
      ) ||
      Boolean(cleanPhoneNorm && String(l.assignedDriverPhoneNormalized ?? '') === cleanPhoneNorm);

    const [offersAll, profilesMap, liveLocs, rankSnap] = await Promise.all([
      fetchAccessibleOffers(uid, isAdmin),
      fetchPublicProfileMap(),
      fetchAccessibleLiveLocations(uid, isAdmin),
      getDocs(
        query(
          collection(db, 'load_requests', requestId, 'bid_ranks'),
          where('requestId', '==', requestId),
          limit(100)
        )
      ).catch(() => null),
    ]);

    const detailLoadCurrency = normalizeCurrency(l.currency, 'TRY');
    const sortedOffersRaw = sortBidsReverseAuction(
      offersAll
        .filter((o) => o.requestId === requestId)
        .map((o) => ({
          id: o.id,
          amount: Number(o.price ?? 0),
          convertedAmount:
            typeof o.convertedAmount === 'number' && o.convertedAmount > 0
              ? Number(o.convertedAmount)
              : Number(o.price ?? 0),
          createdAt: toIso(o.createdAt),
          raw: o,
        }))
    );

    const activeBidRanks = sortBidsReverseAuction(
      (rankSnap?.docs ?? [])
        .map((d) => {
          const r = d.data();
          const normAmt =
            typeof r.convertedAmount === 'number' && r.convertedAmount > 0
              ? Number(r.convertedAmount)
              : Number(r.amount ?? 0);
          return {
            id: d.id,
            offerId: String(r.offerId ?? d.id),
            bidderId: String(r.bidderId ?? ''),
            amount: normAmt,
            convertedAmount: normAmt,
            status: String(r.status ?? 'pending'),
            createdAt: toIso(r.createdAt),
          };
        })
        .filter((r) => r.status === 'pending' || r.status === 'accepted')
    );

    const rankByOfferId = new Map<string, number>();
    activeBidRanks.forEach((r, idx) => rankByOfferId.set(r.offerId, idx + 1));

    const loadOffers = sortedOffersRaw.map((entry, idx) => {
      const o = entry.raw;
      const p = profilesMap.get(String(o.carrierId ?? ''));
      const rank = rankByOfferId.get(o.id) ?? idx + 1;
      const rawRole = String(o.bidderRole ?? p?.role ?? 'company');
      const bidderRole: 'company' | 'driver' = isDriverRole(rawRole) ? 'driver' : 'company';
      const bidderRating =
        typeof o.bidderRating === 'number'
          ? o.bidderRating
          : typeof p?.rating === 'number'
          ? p.rating
          : 4.8;
      const offerCurrency = normalizeCurrency(o.currency ?? detailLoadCurrency, detailLoadCurrency);
      const offerTargetCurrency = normalizeCurrency(o.targetCurrency ?? detailLoadCurrency, detailLoadCurrency);
      const offerPrice = Number(o.price ?? 0);
      const offerConverted =
        typeof o.convertedAmount === 'number' && o.convertedAmount > 0
          ? Number(o.convertedAmount)
          : offerPrice;
      const offerRate = typeof o.exchangeRate === 'number' && o.exchangeRate > 0 ? o.exchangeRate : 1;
      return {
        id: o.id,
        rank,
        isBestPrice: rank === 1 && (o.status === 'pending' || o.status === 'accepted'),
        carrierId: String(o.carrierId ?? ''),
        carrierName: String(o.carrierName ?? p?.displayName ?? 'Taşıyıcı'),
        carrierCompany: (p?.companyName as string | null) ?? null,
        bidderRole,
        bidderRating,
        estimatedDelivery: (o.estimatedDelivery as string | null) ?? null,
        vehiclePlate: (o.vehiclePlate as string | null) ?? null,
        vehicleBrandModel: (o.vehicleBrandModel as string | null) ?? null,
        price: offerPrice,
        amount: offerPrice,
        currency: offerCurrency,
        targetCurrency: offerTargetCurrency,
        exchangeRate: offerRate,
        convertedAmount: offerConverted,
        counterPrice: null,
        counterBy: null,
        message: (o.message as string | null) ?? null,
        status: String(o.status ?? 'pending'),
        createdAt: entry.createdAt,
      };
    });

    const myRankIdx = activeBidRanks.findIndex((r) => r.bidderId === uid);
    const myOwnOffer = loadOffers.find((o) => o.carrierId === uid && o.status === 'pending') ?? null;
    const myStanding =
      myRankIdx >= 0 || myOwnOffer
        ? {
            rank: myRankIdx >= 0 ? myRankIdx + 1 : myOwnOffer?.rank ?? null,
            totalBids: activeBidRanks.length > 0 ? activeBidRanks.length : loadOffers.length,
            leaderAmount:
              activeBidRanks.length > 0
                ? activeBidRanks[0].amount
                : loadOffers.length > 0
                ? loadOffers[0].price
                : null,
            myOfferId: myOwnOffer?.id ?? (myRankIdx >= 0 ? activeBidRanks[myRankIdx].offerId : null),
            myPrice: myOwnOffer?.price ?? (myRankIdx >= 0 ? activeBidRanks[myRankIdx].amount : null),
            myEstimatedDelivery: myOwnOffer?.estimatedDelivery ?? null,
            myMessage: myOwnOffer?.message ?? null,
          }
        : {
            rank: null,
            totalBids: activeBidRanks.length > 0 ? activeBidRanks.length : loadOffers.length,
            leaderAmount: activeBidRanks.length > 0 ? activeBidRanks[0].amount : null,
            myOfferId: null,
            myPrice: null,
            myEstimatedDelivery: null,
            myMessage: null,
          };

    let messages: Array<{
      id: string;
      kind: string;
      senderName: string;
      content: string;
      createdAt: string;
    }> = [];
    try {
      const msgCol = collection(db, 'load_requests', requestId, 'messages');
      const msgQuery = isAdmin
        ? msgCol
        : query(msgCol, where('participantIds', 'array-contains', uid));
      const msgSnap = await getDocs(msgQuery);
      messages = msgSnap.docs
        .map((d) => {
          const m = d.data();
          const senderProfile = m.senderId ? profilesMap.get(String(m.senderId)) : null;
          return {
            id: d.id,
            kind:
              m.kind === 'action'
                ? 'approval_request'
                : m.kind === 'agent'
                ? 'status_card'
                : 'message',
            senderName: String(senderProfile?.displayName ?? (m.senderId === uid ? 'Siz' : 'Katılımcı')),
            content: String(m.content ?? ''),
            createdAt: toIso(m.createdAt),
          };
        })
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } catch {
      messages = [];
    }

    const requestCode = resolveEntityCode(l.requestCode, 'TLP', loadSnap.id);
    const statusStr = String(l.status ?? 'open');
    const hasTrip = statusStr === 'assigned' || statusStr === 'in_transit' || statusStr === 'completed';
    let resolvedTripCode: string | null = hasTrip
      ? resolveEntityCode(l.tripCode, 'TRP', loadSnap.id)
      : (l.tripCode ? String(l.tripCode) : null);

    let assignment: {
      assignmentCode: string | null;
      status: string | null;
      assignedAt: string | null;
      tripCode: string | null;
      requestCode: string;
      vehicleCode: string | null;
      vehiclePlate: string | null;
      vehicleModel: string | null;
      driverCode: string | null;
      driverName: string | null;
      driverPhone: string | null;
      notes: string | null;
    } | null = null;
    let trip: {
      id: string;
      tripId: string;
      assignmentId: string;
      origin: string;
      destination: string;
      cargoDetails: string;
      status: string;
    } | null = null;
    if (isParticipant) {
      try {
        const [aSnap, tSnap] = await Promise.all([
          getDoc(doc(db, 'assignments', requestId)),
          getDoc(doc(db, 'trips', requestId)).catch(() => null),
        ]);
        if (tSnap?.exists()) {
          const td = tSnap.data();
          const tripC = resolveEntityCode(td.trip_id ?? l.tripCode, 'TRP', requestId);
          resolvedTripCode = tripC;
          trip = {
            id: tSnap.id,
            tripId: tripC,
            assignmentId: String(td.assignment_id ?? requestId),
            origin: String(td.origin ?? l.pickupAddress ?? ''),
            destination: String(td.destination ?? l.deliveryAddress ?? ''),
            cargoDetails: String(td.cargo_details ?? ''),
            status: String(td.status ?? 'bekliyor'),
          };
        }
        if (aSnap.exists()) {
          const a = aSnap.data();
          const tripC = resolveEntityCode(a.tripCode ?? trip?.tripId ?? l.tripCode, 'TRP', requestId);
          resolvedTripCode = tripC;
          assignment = {
            assignmentCode: resolveEntityCode(a.assignment_id, 'ASN', aSnap.id),
            status: toAssignmentBridgeStatus(a.status as string | undefined),
            assignedAt: toIsoOrNull(a.assigned_at ?? a.createdAt),
            tripCode: tripC,
            requestCode: resolveEntityCode(a.requestCode ?? requestCode, 'TLP', requestId),
            vehicleCode: a.vehicleId
              ? resolveEntityCode(a.vehicleCode ?? a.vehicle_id ?? l.assignedVehicleCode, 'VEH', String(a.vehicleId))
              : (l.assignedVehicleCode as string | null) ?? null,
            vehiclePlate: (a.vehiclePlate as string | null) ?? (l.assignedVehiclePlate as string | null) ?? null,
            vehicleModel: (a.vehicleBrandModel as string | null) ?? (l.assignedVehicleBrandModel as string | null) ?? null,
            driverCode: a.driverId
              ? resolveEntityCode(a.driverCode ?? a.driver_id ?? l.assignedDriverCode, 'DRV', String(a.driverId))
              : (l.assignedDriverCode as string | null) ?? null,
            driverName: (a.driverName as string | null) ?? (l.assignedDriverName as string | null) ?? null,
            driverPhone: (a.driverPhone as string | null) ?? null,
            notes: (a.notes as string | null) ?? null,
          };
        } else if (hasTrip || l.assignedVehiclePlate || l.assignedDriverName) {
          assignment = {
            assignmentCode: resolveEntityCode(null, 'ASN', requestId),
            status: toAssignmentBridgeStatus(statusStr),
            assignedAt: toIsoOrNull(l.updatedAt ?? l.createdAt),
            tripCode: resolvedTripCode,
            requestCode,
            vehicleCode: l.assignedVehicleId
              ? resolveEntityCode(l.assignedVehicleCode, 'VEH', String(l.assignedVehicleId))
              : null,
            vehiclePlate: (l.assignedVehiclePlate as string | null) ?? null,
            vehicleModel: (l.assignedVehicleBrandModel as string | null) ?? null,
            driverCode: l.assignedDriverId
              ? resolveEntityCode(l.assignedDriverCode, 'DRV', String(l.assignedDriverId))
              : null,
            driverName: (l.assignedDriverName as string | null) ?? null,
            driverPhone: null,
            notes: null,
          };
        }
      } catch {
        if (hasTrip || l.assignedVehiclePlate || l.assignedDriverName) {
          assignment = {
            assignmentCode: resolveEntityCode(null, 'ASN', requestId),
            status: toAssignmentBridgeStatus(statusStr),
            assignedAt: toIsoOrNull(l.updatedAt ?? l.createdAt),
            tripCode: resolvedTripCode,
            requestCode,
            vehicleCode: l.assignedVehicleId
              ? resolveEntityCode(l.assignedVehicleCode, 'VEH', String(l.assignedVehicleId))
              : null,
            vehiclePlate: (l.assignedVehiclePlate as string | null) ?? null,
            vehicleModel: (l.assignedVehicleBrandModel as string | null) ?? null,
            driverCode: l.assignedDriverId
              ? resolveEntityCode(l.assignedDriverCode, 'DRV', String(l.assignedDriverId))
              : null,
            driverName: (l.assignedDriverName as string | null) ?? null,
            driverPhone: null,
            notes: null,
          };
        }
      }
    }

    // İhale Dosyası (tender_files) & Sözleşme özeti (Müşteri, Atanan Taşıyıcı veya Admin için)
    const isCompanyDriverViewer =
      !isAdmin &&
      isCompanyDriverProfile({
        role: (profile?.role as string | undefined) ?? null,
        companyId: (profile?.companyId as string | null) ?? null,
        linkedDriverId: (profile?.linkedDriverId as string | null) ?? null,
      });

    let tenderFiles: Array<{
      id: string;
      requestId: string;
      contractId: string;
      documentType: string;
      title: string;
      fileName: string;
      documentHash: string;
      templateVersion: number;
      finalizedAt: string | null;
      createdAt: string;
    }> = [];
    let contractSummary: {
      id: string;
      requestId: string;
      requestCode: string;
      tripCode: string | null;
      loadTitle: string;
      customerId: string;
      carrierId: string;
      price: number;
      templateVersion: number;
      contentHtml: string | null;
      content: string;
      status: string;
      partyDetails: ContractPartyDetails;
      customerApprovedAt: string | null;
      customerApprovedBy: string | null;
      customerApprovedIp: string | null;
      carrierApprovedAt: string | null;
      carrierApprovedBy: string | null;
      carrierApprovedIp: string | null;
      fullySignedAt: string | null;
      documentHash: string | null;
      pdfFileName: string | null;
      createdAt: string;
    } | null = null;

    const canSeeTenderContract =
      isAdmin ||
      (!isCompanyDriverViewer &&
        (String(l.customerId ?? '') === uid || String(l.assignedCarrierId ?? '') === uid));

    if (canSeeTenderContract) {
      try {
        const tenderCol = collection(db, 'load_requests', requestId, 'tender_files');
        const tenderQuery = isAdmin
          ? tenderCol
          : String(l.customerId ?? '') === uid
          ? query(tenderCol, where('customerId', '==', uid))
          : query(tenderCol, where('carrierId', '==', uid));
        const [tfSnap, cSnap] = await Promise.all([
          getDocs(tenderQuery).catch(() => null),
          getDoc(doc(db, 'contracts', requestId)).catch(() => null),
        ]);
        if (tfSnap) {
          tenderFiles = tfSnap.docs
            .map((td) => {
              const f = td.data();
              return {
                id: td.id,
                requestId: String(f.requestId ?? requestId),
                contractId: String(f.contractId ?? requestId),
                documentType: String(f.documentType ?? 'hizmet_sozlesmesi_pdf'),
                title: String(f.title ?? 'Kesinleşmiş Lojistik ve Taşıma Hizmet Sözleşmesi'),
                fileName: String(f.fileName ?? `Hizmet_Sozlesmesi_${requestCode}.pdf`),
                documentHash: String(f.documentHash ?? ''),
                templateVersion: typeof f.templateVersion === 'number' ? f.templateVersion : 1,
                finalizedAt: toIsoOrNull(f.finalizedAt ?? f.createdAt),
                createdAt: toIso(f.createdAt),
              };
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        }
        if (cSnap?.exists()) {
          const cd = cSnap.data();
          const custApproved = Boolean(cd.customerApprovedAt);
          const carrApproved = Boolean(cd.carrierApprovedAt);
          const resolvedStatus = cd.fullySignedAt || (custApproved && carrApproved)
            ? 'finalized'
            : custApproved || carrApproved
            ? 'waiting_counterparty'
            : String(cd.status ?? 'pending');
          contractSummary = {
            id: cSnap.id,
            requestId,
            requestCode,
            tripCode: resolvedTripCode,
            loadTitle: String(l.title ?? 'Taşıma Sözleşmesi'),
            customerId: String(cd.customerId ?? ''),
            carrierId: String(cd.carrierId ?? ''),
            price: Number(cd.price ?? 0),
            templateVersion: typeof cd.templateVersion === 'number' ? cd.templateVersion : 1,
            contentHtml: (cd.contentHtml as string | null) ?? null,
            content: String(cd.content ?? ''),
            status: resolvedStatus,
            partyDetails: mapContractPartyDetails(cd, l, assignment ? {
              requestCode,
              tripCode: resolvedTripCode,
              vehiclePlate: assignment.vehiclePlate,
            } : undefined),
            customerApprovedAt: toIsoOrNull(cd.customerApprovedAt),
            customerApprovedBy: (cd.customerApprovedBy as string | null) ?? null,
            customerApprovedIp: (cd.customerApprovedIp as string | null) ?? null,
            carrierApprovedAt: toIsoOrNull(cd.carrierApprovedAt),
            carrierApprovedBy: (cd.carrierApprovedBy as string | null) ?? null,
            carrierApprovedIp: (cd.carrierApprovedIp as string | null) ?? null,
            fullySignedAt: toIsoOrNull(cd.fullySignedAt),
            documentHash: (cd.documentHash as string | null) ?? null,
            pdfFileName: (cd.pdfFileName as string | null) ?? null,
            createdAt: toIso(cd.createdAt),
          };
        }
      } catch {
        tenderFiles = [];
      }
    }

    const loc = liveLocs.find(
      (x) =>
        x.activeRequestId === requestId ||
        (l.assignedDriverUserId && x.driverUserId === l.assignedDriverUserId) ||
        (l.assignedCarrierId && (x.carrierId === l.assignedCarrierId || x.id === l.assignedCarrierId))
    );

    const prices = loadOffers
      .filter((o) => o.status !== 'withdrawn')
      .map((o) => o.convertedAmount ?? o.price);
    const lowestOffer =
      activeBidRanks.length > 0
        ? activeBidRanks[0].amount
        : prices.length > 0
        ? Math.min(...prices)
        : null;
    const minDecrementStep = lowestOffer !== null ? getMinimumDecrementStep(lowestOffer) : null;
    const minNextAllowedBid = lowestOffer !== null ? getMinimumNextAllowedBid(lowestOffer) : null;

    // Fetch customer/admin-only plaintext PINs from strictly guarded subcollection
    // PIN codes remain locked while paymentStatus is 'pending_payment'
    let visiblePickupPin: string | null = null;
    let visibleDeliveryPin: string | null = null;
    const isPaymentPending = l.paymentStatus === 'pending_payment';
    const isCustomerOrAdminViewer = isAdmin || String(l.customerId ?? '') === uid;
    if (isCustomerOrAdminViewer && !isPaymentPending && statusStr !== 'open' && statusStr !== 'cancelled') {
      try {
        const pinSnap = await getDoc(doc(db, 'load_requests', requestId, 'verification_pins', 'codes'));
        if (pinSnap.exists()) {
          const pd = pinSnap.data();
          if (statusStr === 'assigned' || statusStr === 'in_transit' || statusStr === 'delivered' || statusStr === 'completed') {
            visiblePickupPin = typeof pd.pickupPin === 'string' ? pd.pickupPin : null;
          }
          if (statusStr === 'in_transit' || statusStr === 'delivered' || statusStr === 'completed') {
            visibleDeliveryPin = typeof pd.deliveryPin === 'string' ? pd.deliveryPin : null;
          }
        }
      } catch {
        // non-fatal
      }
    }

    // Fetch settlement summary when delivered/completed
    let settlementSummary: {
      id: string;
      settlementCode: string;
      finalPrice: number;
      commissionRate: number;
      commissionAmount: number;
      netPayoutAmount: number;
      status: string;
      deliveredAt: string | null;
      paidAt: string | null;
    } | null = null;
    if (isParticipant && (statusStr === 'delivered' || statusStr === 'completed')) {
      try {
        const sSnap = await getDoc(doc(db, 'settlements', requestId));
        if (sSnap.exists()) {
          const sd = sSnap.data();
          settlementSummary = {
            id: sSnap.id,
            settlementCode: String(sd.settlementCode ?? resolveEntityCode(null, 'STL', requestId)),
            finalPrice: Number(sd.finalPrice ?? 0),
            commissionRate: Number(sd.commissionRate ?? 0.05),
            commissionAmount: Number(sd.commissionAmount ?? 0),
            netPayoutAmount: Number(sd.netPayoutAmount ?? 0),
            status: String(sd.status ?? 'pending_payout'),
            deliveredAt: toIsoOrNull(sd.deliveredAt),
            paidAt: toIsoOrNull(sd.paidAt),
          };
        }
      } catch {
        // non-fatal
      }
    }

    // Check carrier eligibility for bidding on open loads
    let carrierEligibility: {
      eligible: boolean;
      documentsApproved: boolean;
      vehicleEligible: boolean;
      bankInfoComplete: boolean;
      missingDocuments: string[];
      missingBankFields: string[];
      reason: string | null;
    } | null = null;
    if (statusStr === 'open' && !isCustomerRole(profile?.role as string | undefined) && String(l.customerId ?? '') !== uid) {
      const fullElig = await checkFirestoreCarrierEligibility(db, uid, profile, isAdmin, l);
      carrierEligibility = {
        eligible: fullElig.eligible,
        documentsApproved: fullElig.documentsApproved,
        vehicleEligible: fullElig.vehicleEligible,
        bankInfoComplete: fullElig.bankInfoComplete,
        missingDocuments: fullElig.missingDocuments,
        missingBankFields: fullElig.missingBankFields,
        reason: fullElig.reason,
      };
    }

    return {
      load: {
        id: loadSnap.id,
        requestCode,
        tripCode: resolvedTripCode,
        customerId: String(l.customerId ?? ''),
        assignedCarrierId: l.assignedCarrierId ? String(l.assignedCarrierId) : null,
        assignedDriverUserId: l.assignedDriverUserId ? String(l.assignedDriverUserId) : null,
        acceptedBidId: (l.acceptedBidId as string | null) ?? null,
        title: String(l.title ?? ''),
        cargoType: (l.cargoType as string | null) ?? null,
        targetDate: (l.targetDate as string | null) ?? null,
        description: (l.description as string | null) ?? null,
        vehicleType: String(l.vehicleType ?? 'minibus'),
        pickupAddress: String(l.pickupAddress ?? ''),
        deliveryAddress: String(l.deliveryAddress ?? ''),
        pickupLat: typeof l.pickupLat === 'number' ? l.pickupLat : null,
        pickupLng: typeof l.pickupLng === 'number' ? l.pickupLng : null,
        deliveryLat: typeof l.deliveryLat === 'number' ? l.deliveryLat : null,
        deliveryLng: typeof l.deliveryLng === 'number' ? l.deliveryLng : null,
        weightKg: typeof l.weightKg === 'number' ? l.weightKg : null,
        lengthCm: typeof l.lengthCm === 'number' ? l.lengthCm : null,
        widthCm: typeof l.widthCm === 'number' ? l.widthCm : null,
        heightCm: typeof l.heightCm === 'number' ? l.heightCm : null,
        auctionDurationMinutes:
          typeof l.auctionDurationMinutes === 'number' ? l.auctionDurationMinutes : null,
        auctionEndsAt: typeof l.auctionEndsAt === 'string' ? l.auctionEndsAt : null,
        auctionExtendedCount:
          typeof l.auctionExtendedCount === 'number' ? l.auctionExtendedCount : 0,
        lastExtensionAt: typeof l.lastExtensionAt === 'string' ? l.lastExtensionAt : null,
        finalPrice: typeof l.finalPrice === 'number' ? l.finalPrice : null,
        budgetAmount: typeof l.budgetAmount === 'number' ? l.budgetAmount : null,
        currency: normalizeCurrency(l.currency, 'TRY'),
        paymentStatus: (l.paymentStatus as string | null) ?? null,
        paymentMethod: normalizeLoadPaymentMethod(l.paymentMethod as string | null),
        paymentTerm: normalizeLoadPaymentTerm(
          l.paymentTerm as string | null,
          normalizeLoadPaymentMethod(l.paymentMethod as string | null)
        ),
        paymentReference: (l.paymentReference as string | null) ?? null,
        paidAt: toIsoOrNull(l.paidAt),
        pickupPin: visiblePickupPin,
        deliveryPin: visibleDeliveryPin,
        pickupVerifiedAt: toIsoOrNull(l.pickupVerifiedAt),
        deliveredAt: toIsoOrNull(l.deliveredAt),
        deliveredLat: typeof l.deliveredLat === 'number' ? l.deliveredLat : null,
        deliveredLng: typeof l.deliveredLng === 'number' ? l.deliveredLng : null,
        deliveryDistanceMeters:
          typeof l.deliveryDistanceMeters === 'number' ? l.deliveryDistanceMeters : null,
        deliveryProximityWarning:
          typeof l.deliveryProximityWarning === 'boolean' ? l.deliveryProximityWarning : null,
        podPhotoUrl: typeof l.podPhotoUrl === 'string' ? l.podPhotoUrl : null,
        recipientName: (l.recipientName as string | null) ?? null,
        recipientPhone: (l.recipientPhone as string | null) ?? null,
        status: statusStr,
        customerName: String(l.customerName ?? 'Müşteri'),
        carrierName: (l.assignedCarrierName as string | null) ?? null,
        carrierCompany: l.assignedCarrierId
          ? ((profilesMap.get(String(l.assignedCarrierId))?.companyName as string | null) ?? null)
          : null,
        carrierPhone: null,
        offerCount: activeBidRanks.length > 0 ? activeBidRanks.length : loadOffers.length,
        lowestOffer,
        createdAt: toIso(l.createdAt),
      },
      offers: loadOffers,
      myStanding,
      minDecrementStep,
      minNextAllowedBid,
      carrierEligibility,
      settlement: settlementSummary,
      messages,
      liveLocation: loc
        ? {
            latitude: Number(loc.latitude ?? 0),
            longitude: Number(loc.longitude ?? 0),
            speedKmh: typeof loc.speedKmh === 'number' ? loc.speedKmh : null,
            updatedAt: toIso(loc.updatedAt),
          }
        : null,
      assignment,
      trip,
      tenderFiles,
      contract: contractSummary,
    } as unknown as T;
  }

  // POST /api/loads/:id/offers
  const loadOffersMatch = pathname.match(/^\/api\/loads\/([^/]+)\/offers$/);
  if (loadOffersMatch && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const requestId = decodeURIComponent(loadOffersMatch[1]);
    const uid = user.uid;
    const price = Number(body.price);
    if (!Number.isFinite(price) || price <= 0) {
      throw new Error('Teklif tutarı 0’dan büyük olmalıdır.');
    }

    const [loadSnap, profile, isAdmin] = await Promise.all([
      getDoc(doc(db, 'load_requests', requestId)),
      getCurrentProfile(uid),
      checkIsAdmin(uid),
    ]);
    if (!loadSnap.exists()) throw new Error('İlan bulunamadı.');
    const load = loadSnap.data();
    const roleProfile = {
      role: (profile?.role as string | undefined) ?? null,
      companyId: (profile?.companyId as string | null) ?? null,
      linkedDriverId: (profile?.linkedDriverId as string | null) ?? null,
    };
    if (!isAdmin && isCustomerRole(roleProfile.role)) {
      throw new Error('Müşteri hesapları yük ilanlarına teklif veremez.');
    }
    if (!isAdmin && isCompanyDriverProfile(roleProfile)) {
      throw new Error('Lojistik şirketine bağlı sürücüler yük ilanlarına teklif veremez.');
    }
    if (!isAdmin && !canPlaceBidProfile(roleProfile)) {
      throw new Error('Bu hesap türü teklif verme yetkisine sahip değil.');
    }
    if (String(load.customerId ?? '') === uid) {
      throw new Error('Kendi ilanınıza teklif veremezsiniz.');
    }
    if (load.status !== 'open') {
      throw new Error('Bu ihale taşımaya döndüğü için teklife kapalıdır.');
    }

    // 1. Auction Countdown Lock Check
    const nowMs = Date.now();
    const auctionEndsAtIso = typeof load.auctionEndsAt === 'string' ? load.auctionEndsAt : null;
    const auctionEndMs = auctionEndsAtIso ? new Date(auctionEndsAtIso).getTime() : null;
    if (auctionEndMs !== null && Number.isFinite(auctionEndMs) && nowMs >= auctionEndMs) {
      throw new Error('İhale süresi dolduğu için yeni teklif girişi kilitlenmiştir.');
    }

    // 2. Carrier Document (SRC, Psikoteknik, Ruhsat/K1-K2) & Vehicle Eligibility Filter
    const eligibility = await checkFirestoreCarrierEligibility(db, uid, profile, isAdmin, load);
    if (!eligibility.eligible) {
      throw new Error(
        eligibility.reason ||
          'Evrak onayınız (SRC, Psikoteknik, Ruhsat/K1-K2) veya araç tipiniz bu ihale için uygun değil.'
      );
    }

    const loadCurrency = normalizeCurrency(load.currency, 'TRY');
    const bidCurrency = normalizeCurrency(body.currency ?? loadCurrency, loadCurrency);
    const rateDoc = await getDailyExchangeRate();
    const conv = convertCurrencyAmount(price, bidCurrency, loadCurrency, rateDoc.eurToTry);

    // 3. Minimum Decrement Step (%2 or 50 units lower than current lowest active bid in load currency)
    const rankSnap = await getDocs(
      query(collection(db, 'load_requests', requestId, 'bid_ranks'), where('requestId', '==', requestId), limit(100))
    ).catch(() => null);
    const activeRankAmounts = (rankSnap?.docs ?? [])
      .map((d) => d.data())
      .filter((r) => r.status === 'pending' && Number(r.convertedAmount ?? r.amount) > 0)
      .map((r) => Number(r.convertedAmount ?? r.amount));
    const currentLowest = activeRankAmounts.length > 0 ? Math.min(...activeRankAmounts) : null;
    if (currentLowest !== null) {
      const minStep = getMinimumDecrementStep(currentLowest);
      const maxAllowed = getMinimumNextAllowedBid(currentLowest);
      if (conv.convertedAmount > maxAllowed) {
        throw new Error(
          `Yeni teklif (ilan para birimi karşılığı: ${formatCurrency(conv.convertedAmount, loadCurrency)}) mevcut en düşük tekliften (${formatCurrencyWhole(currentLowest, loadCurrency)}) en az %2 veya ${formatCurrencyWhole(50, loadCurrency)} (en az ${formatCurrencyWhole(minStep, loadCurrency)}) daha düşük olmalıdır. En yüksek geçerli karşılık: ${formatCurrencyWhole(maxAllowed, loadCurrency)}.`
        );
      }
    }

    const carrierName =
      cleanString(profile?.fullName, 120) ||
      cleanString(user.displayName, 120) ||
      'Taşıyıcı';
    const bidderRole: 'company' | 'driver' = isCompanyRole(roleProfile.role) ? 'company' : 'driver';
    const bidderRating = typeof profile?.rating === 'number' ? profile.rating : 4.8;
    const estimatedDelivery = cleanString(body.estimatedDelivery, 80);

    let vehicleId = cleanString(body.vehicleId, 128);
    let vehiclePlate = cleanString(body.vehiclePlate, 30);
    let vehicleBrandModel = cleanString(body.vehicleBrandModel, 100);
    if (!vehicleId) {
      const myVehicles = await getDocs(
        query(collection(db, 'vehicles'), where('carrierId', '==', uid), limit(10))
      );
      const matched = myVehicles.docs.find((v) => vehicleMatchesLoadCriteria(v.data(), load)) ?? myVehicles.docs[0];
      if (matched) {
        vehicleId = matched.id;
        vehiclePlate = cleanString(matched.data().plate, 30);
        vehicleBrandModel = cleanString(matched.data().brandModel, 100);
      }
    }

    const existingSnap = await getDocs(
      query(
        collection(db, 'offers'),
        where('requestId', '==', requestId),
        where('carrierId', '==', uid)
      )
    );
    const pendingDoc = existingSnap.docs.find((d) => d.data().status === 'pending');
    const cleanMsg = cleanString(body.message, 1000);
    const batch = writeBatch(db);
    let offerId: string;

    const carrierBankAccountHolder = eligibility.bankAccountHolder ?? undefined;
    const carrierBankName = eligibility.bankName ?? undefined;
    const carrierIban = eligibility.iban ?? undefined;

    if (pendingDoc) {
      offerId = pendingDoc.id;
      const updatePayload: Record<string, unknown> = {
        price: conv.amount,
        amount: conv.amount,
        currency: conv.currency,
        targetCurrency: conv.targetCurrency,
        exchangeRate: conv.exchangeRate,
        convertedAmount: conv.convertedAmount,
        status: 'pending',
        vehicleId: vehicleId ?? deleteField(),
        vehiclePlate: vehiclePlate ?? deleteField(),
        vehicleBrandModel: vehicleBrandModel ?? deleteField(),
        carrierBankAccountHolder: carrierBankAccountHolder ?? deleteField(),
        carrierBankName: carrierBankName ?? deleteField(),
        carrierIban: carrierIban ?? deleteField(),
        updatedAt: serverTimestamp(),
      };
      if (cleanMsg !== undefined) updatePayload.message = cleanMsg;
      if (estimatedDelivery !== undefined) updatePayload.estimatedDelivery = estimatedDelivery;
      batch.update(pendingDoc.ref, updatePayload);

      const rankRef = doc(db, 'load_requests', requestId, 'bid_ranks', offerId);
      const existingRank = await getDoc(rankRef).catch(() => null);
      if (existingRank?.exists()) {
        batch.update(rankRef, {
          amount: conv.convertedAmount,
          originalAmount: conv.amount,
          currency: conv.currency,
          targetCurrency: conv.targetCurrency,
          exchangeRate: conv.exchangeRate,
          convertedAmount: conv.convertedAmount,
          status: 'pending',
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(rankRef, {
          offerId,
          requestId,
          bidderId: uid,
          amount: conv.convertedAmount,
          originalAmount: conv.amount,
          currency: conv.currency,
          targetCurrency: conv.targetCurrency,
          exchangeRate: conv.exchangeRate,
          convertedAmount: conv.convertedAmount,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      const newRef = doc(collection(db, 'offers'));
      offerId = newRef.id;
      batch.set(
        newRef,
        omitUndefined({
          requestId,
          customerId: String(load.customerId),
          carrierId: uid,
          carrierName,
          bidderRole,
          bidderRating,
          estimatedDelivery,
          vehicleId,
          vehiclePlate,
          vehicleBrandModel,
          carrierBankAccountHolder,
          carrierBankName,
          carrierIban,
          price: conv.amount,
          amount: conv.amount,
          currency: conv.currency,
          targetCurrency: conv.targetCurrency,
          exchangeRate: conv.exchangeRate,
          convertedAmount: conv.convertedAmount,
          message: cleanMsg,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      batch.set(doc(db, 'load_requests', requestId, 'bid_ranks', offerId), {
        offerId,
        requestId,
        bidderId: uid,
        amount: conv.convertedAmount,
        originalAmount: conv.amount,
        currency: conv.currency,
        targetCurrency: conv.targetCurrency,
        exchangeRate: conv.exchangeRate,
        convertedAmount: conv.convertedAmount,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 4. Anti-Sniping (+60s auto-extension if < 60s left on new lowest bid)
    let auctionExtended = false;
    let newAuctionEndsAt: string | null = auctionEndsAtIso;
    const isNewLowest = currentLowest === null || conv.convertedAmount < currentLowest;
    if (
      isNewLowest &&
      auctionEndMs !== null &&
      Number.isFinite(auctionEndMs) &&
      auctionEndMs - nowMs > 0 &&
      auctionEndMs - nowMs < 60 * 1000
    ) {
      auctionExtended = true;
      newAuctionEndsAt = new Date(auctionEndMs + 60 * 1000).toISOString();
      const prevExtCount = typeof load.auctionExtendedCount === 'number' ? load.auctionExtendedCount : 0;
      batch.update(doc(db, 'load_requests', requestId), {
        auctionEndsAt: newAuctionEndsAt,
        auctionExtendedCount: prevExtCount + 1,
        lastExtensionAt: new Date(nowMs).toISOString(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      const bidLabel = formatBidAmountWithConversion(
        conv.amount,
        conv.currency,
        conv.convertedAmount,
        conv.targetCurrency
      ).combined;
      await pushNotification(
        String(load.customerId),
        uid,
        auctionExtended
          ? 'Son Dakika Teklifi — Süre +1 Dakika Uzatıldı'
          : pendingDoc
          ? 'Teklif Güncellendi'
          : 'Yeni Teklif Geldi',
        `${carrierName} · ${bidLabel} (${load.title})${
          auctionExtended ? ' · Yeni teklif geldi, süre 1 dakika uzatıldı.' : ''
        }`,
        '/gelen-teklifler'
      );
      return {
        id: offerId,
        auctionExtended,
        newAuctionEndsAt,
        extensionMessage: auctionExtended ? 'Yeni teklif geldi, süre 1 dakika uzatıldı' : null,
      } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `offers/${offerId}`, auth);
    }
  }

  // POST /api/loads/:id/messages
  const loadMsgMatch = pathname.match(/^\/api\/loads\/([^/]+)\/messages$/);
  if (loadMsgMatch && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const requestId = decodeURIComponent(loadMsgMatch[1]);
    const uid = user.uid;
    const content = cleanString(body.content, 4000);
    if (!content) throw new Error('Mesaj boş olamaz.');

    const loadSnap = await getDoc(doc(db, 'load_requests', requestId));
    if (!loadSnap.exists()) throw new Error('İlan bulunamadı.');
    const load = loadSnap.data();

    const participants = Array.from(
      new Set(
        [
          uid,
          load.customerId as string | undefined,
          load.assignedCarrierId as string | undefined,
          load.assignedDriverUserId as string | undefined,
        ].filter((v): v is string => Boolean(v))
      )
    ).slice(0, 10);

    const rawKind = String(body.kind ?? 'message');
    const mappedKind =
      rawKind === 'approval_request'
        ? 'action'
        : rawKind === 'status_card'
        ? 'agent'
        : 'user';

    const ref = doc(collection(db, 'load_requests', requestId, 'messages'));
    try {
      await setDoc(
        ref,
        omitUndefined({
          requestId,
          senderId: uid,
          participantIds: participants,
          kind: mappedKind,
          content,
          actionStatus: mappedKind === 'action' ? 'pending' : undefined,
          actionFor:
            mappedKind === 'action'
              ? participants.find((p) => p !== uid) ?? uid
              : undefined,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      return { id: ref.id } as unknown as T;
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `load_requests/${requestId}/messages/${ref.id}`,
        auth
      );
    }
  }

  // PATCH /api/loads/:id/status
  const loadStatusMatch = pathname.match(/^\/api\/loads\/([^/]+)\/status$/);
  if (loadStatusMatch && method === 'PATCH') {
    const { auth, db, user } = await requireSignedIn();
    const requestId = decodeURIComponent(loadStatusMatch[1]);
    const uid = user.uid;
    const nextStatus = String(body.status ?? '');
    if (!['open', 'assigned', 'in_transit', 'completed', 'cancelled'].includes(nextStatus)) {
      throw new Error('Geçersiz durum.');
    }

    const loadRef = doc(db, 'load_requests', requestId);
    const loadSnap = await getDoc(loadRef);
    if (!loadSnap.exists()) throw new Error('İlan bulunamadı.');
    const load = loadSnap.data();

    const batch = writeBatch(db);
    const loadUpdates: Record<string, unknown> = {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    };

    if (nextStatus === 'completed') {
      const rName = cleanString(body.recipientName, 120);
      const rPhone = cleanString(body.recipientPhone, 40);
      const rRole = cleanString(body.recipientRole, 80);
      if (rName) loadUpdates.recipientName = rName;
      if (rPhone) loadUpdates.recipientPhone = rPhone;
      if (rRole) loadUpdates.recipientRole = rRole;
      loadUpdates.deliveredAt = serverTimestamp();

      // Determine agreed price from contract or accepted offer
      let agreedPrice = 0;
      try {
        const contractSnap = await getDoc(doc(db, 'contracts', requestId));
        if (contractSnap.exists()) {
          agreedPrice = Number(contractSnap.data().price ?? 0);
        }
      } catch {
        // fallback below
      }
      if (!agreedPrice || agreedPrice <= 0) {
        const offers = await fetchAccessibleOffers(uid, await checkIsAdmin(uid));
        const accepted = offers.find(
          (o) => o.requestId === requestId && o.status === 'accepted'
        );
        agreedPrice = Number(accepted?.price ?? 1000);
      }
      if (agreedPrice <= 0) agreedPrice = 1000;

      const invoiceRef = doc(collection(db, 'invoices'));
      const ledgerRef = doc(collection(db, 'admin_ledger'));
      const commission = Math.max(1, Math.round(agreedPrice * 0.1));

      batch.set(
        invoiceRef,
        omitUndefined({
          requestId,
          carrierId: load.assignedCarrierId ? String(load.assignedCarrierId) : uid,
          customerId: String(load.customerId),
          amount: agreedPrice,
          source: 'auto',
          notes: `Teslimat tamamlandı: ${String(load.title ?? requestId)}`.slice(0, 500),
          issuedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        })
      );
      batch.set(
        ledgerRef,
        omitUndefined({
          invoiceId: invoiceRef.id,
          requestId,
          carrierId: load.assignedCarrierId ? String(load.assignedCarrierId) : uid,
          amount: commission,
          createdAt: serverTimestamp(),
        })
      );
    }

    batch.update(loadRef, loadUpdates);

    const isAdmin = await checkIsAdmin(uid);
    const bridgeStatus =
      nextStatus === 'completed'
        ? 'tamamlandı'
        : nextStatus === 'in_transit'
        ? 'aktif'
        : 'bekliyor';
    const tripStatus =
      nextStatus === 'completed'
        ? 'tamamlandı'
        : nextStatus === 'in_transit'
        ? 'aktif'
        : nextStatus === 'cancelled'
        ? 'iptal'
        : 'bekliyor';

    // Sync assignment & trip status if docs exist
    try {
      const assignRef = doc(db, 'assignments', requestId);
      const assignSnap = await getDoc(assignRef);
      if (assignSnap.exists() && (nextStatus === 'in_transit' || nextStatus === 'completed')) {
        batch.update(assignRef, {
          status: bridgeStatus,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // ignore if user has no assignment access
    }

    try {
      const tripRef = doc(db, 'trips', requestId);
      const tripSnap = await getDoc(tripRef);
      if (tripSnap.exists()) {
        batch.update(tripRef, {
          status: tripStatus,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // ignore if user has no trip access
    }

    // Sync vehicle status (boşta / seferde) when carrier or admin updates shipment status
    if (
      load.assignedVehicleId &&
      (load.assignedCarrierId === uid || isAdmin) &&
      (nextStatus === 'in_transit' || nextStatus === 'completed' || nextStatus === 'cancelled')
    ) {
      try {
        const vehRef = doc(db, 'vehicles', String(load.assignedVehicleId));
        const vehSnap = await getDoc(vehRef);
        if (vehSnap.exists()) {
          batch.update(vehRef, {
            status: nextStatus === 'in_transit' ? 'seferde' : 'boşta',
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // non-fatal
      }
    }

    try {
      await batch.commit();
      if (nextStatus === 'completed' || nextStatus === 'in_transit') {
        await pushNotification(
          String(load.customerId),
          uid,
          nextStatus === 'completed' ? 'Teslimat Tamamlandı' : 'Sevkiyat Yola Çıktı',
          `${load.title} durumu güncellendi.`,
          '/talepler'
        );
      }
      return { ok: true } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `load_requests/${requestId}`, auth);
    }
  }

  // POST /api/loads/:id/verify-pickup (Stage 1: QR/6-digit Pickup PIN -> in_transit)
  const verifyPickupMatch = pathname.match(/^\/api\/loads\/([^/]+)\/verify-pickup$/);
  if (verifyPickupMatch && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const requestId = decodeURIComponent(verifyPickupMatch[1]);
    const uid = user.uid;
    const [isAdmin, profile] = await Promise.all([checkIsAdmin(uid), getCurrentProfile(uid)]);

    const loadRef = doc(db, 'load_requests', requestId);
    const loadSnap = await getDoc(loadRef);
    if (!loadSnap.exists()) throw new Error('İlan bulunamadı.');
    const load = loadSnap.data();

    const cleanPhoneNorm = normalizePhoneE164(user.phoneNumber ?? (profile?.phone as string | null) ?? null);
    const isAssignedOperator =
      isAdmin ||
      String(load.assignedCarrierId ?? '') === uid ||
      String(load.assignedDriverUserId ?? '') === uid ||
      Boolean(user.email && String(load.assignedDriverEmail ?? '').toLowerCase() === user.email.toLowerCase()) ||
      Boolean(cleanPhoneNorm && String(load.assignedDriverPhoneNormalized ?? '') === cleanPhoneNorm);
    if (!isAssignedOperator) {
      throw new Error('Yükleme doğrulamasını yalnızca atanan sürücü/taşıyıcı yapabilir.');
    }
    if (load.paymentStatus === 'pending_payment') {
      throw new Error(
        'Ödeme emanet hesabına (Escrow) alınmadan yükleme (Pickup) PIN kodu aktif edilmez.'
      );
    }
    if (load.status !== 'assigned') {
      throw new Error('Yükleme doğrulaması yalnızca atanmış (assigned) seferlerde yapılabilir.');
    }

    const pin = extractSixDigitPinFromInput(body.pin ?? body.qrPayload, 'PICKUP', requestId);
    if (!pin) {
      throw new Error('Geçersiz Yükleme Kodu veya QR formatı. 6 haneli PIN girin.');
    }
    const storedHash = typeof load.pickupPinHash === 'string' ? load.pickupPinHash : '';
    if (!storedHash) {
      throw new Error('Bu sefer için Yükleme Kodu tanımlı değil.');
    }
    const enteredHash = await hashVerificationPin(requestId, 'PICKUP', pin);
    if (enteredHash !== storedHash) {
      throw new Error('Hatalı Yükleme Kodu (Pickup PIN). Lütfen göndericideki 6 haneli kodu kontrol edin.');
    }

    const lat = typeof body.lat === 'number' && Number.isFinite(body.lat) ? body.lat : undefined;
    const lng = typeof body.lng === 'number' && Number.isFinite(body.lng) ? body.lng : undefined;

    const batch = writeBatch(db);
    batch.update(
      loadRef,
      omitUndefined({
        status: 'in_transit',
        pickupVerifiedAt: serverTimestamp(),
        pickupVerifiedLat: lat,
        pickupVerifiedLng: lng,
        updatedAt: serverTimestamp(),
      })
    );
    try {
      const assignSnap = await getDoc(doc(db, 'assignments', requestId));
      if (assignSnap.exists()) {
        batch.update(doc(db, 'assignments', requestId), {
          status: 'aktif',
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // ignore
    }
    try {
      const tripSnap = await getDoc(doc(db, 'trips', requestId));
      if (tripSnap.exists()) {
        batch.update(doc(db, 'trips', requestId), {
          status: 'aktif',
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // ignore
    }

    try {
      await batch.commit();
      await pushNotification(
        String(load.customerId),
        uid,
        'Yükleme Doğrulandı — Araç Yola Çıktı',
        `${load.title} yükleme kodu doğrulandı. Teslimat Kodu (Delivery PIN) artık ekranınızda aktif.`,
        '/talepler'
      );
      return { ok: true, status: 'in_transit' } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `load_requests/${requestId}`, auth);
    }
  }

  // POST /api/loads/:id/checkout-confirm — Escrow payment confirmation & Pickup/Delivery PIN unlock
  const checkoutConfirmMatch = pathname.match(/^\/api\/loads\/([^/]+)\/checkout-confirm$/);
  if (checkoutConfirmMatch && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const uid = user.uid;
    const requestId = decodeURIComponent(checkoutConfirmMatch[1]);
    const isAdmin = await checkIsAdmin(uid);

    const loadRef = doc(db, 'load_requests', requestId);
    const loadSnap = await getDoc(loadRef);
    if (!loadSnap.exists()) throw new Error('İlan bulunamadı.');
    const load = loadSnap.data();

    if (!isAdmin && String(load.customerId ?? '') !== uid) {
      throw new Error('Bu ilanın ödemesini yalnızca ilan sahibi müşteri onaylayabilir.');
    }
    if (load.status === 'cancelled' || load.status === 'completed') {
      throw new Error('İptal edilmiş veya tamamlanmış bir sefer için ödeme başlatılamaz.');
    }

    const paymentMethod = normalizeLoadPaymentMethod(
      (body.paymentMethod as string | null) ?? (load.paymentMethod as string | null)
    );
    const paymentTerm = normalizeLoadPaymentTerm(
      (load.paymentTerm as string | null) ?? undefined,
      paymentMethod
    );
    const paymentReference =
      cleanString(body.paymentReference, 120) ??
      `ESC-${requestId.slice(0, 6).toUpperCase()}-${Date.now().toString().slice(-4)}`;

    const { pickupPin, deliveryPin } = generateDistinctPinPairBrowser();
    const [pickupPinHash, deliveryPinHash] = await Promise.all([
      hashVerificationPin(requestId, 'PICKUP', pickupPin),
      hashVerificationPin(requestId, 'DELIVERY', deliveryPin),
    ]);

    const pinDocRef = doc(db, 'load_requests', requestId, 'verification_pins', 'codes');
    const existingPinSnap = await getDoc(pinDocRef).catch(() => null);

    const batch = writeBatch(db);
    batch.update(
      loadRef,
      omitUndefined({
        status: load.status === 'open' ? 'assigned' : String(load.status ?? 'assigned'),
        paymentStatus: 'escrow_held',
        paymentMethod,
        paymentTerm,
        paymentReference,
        paidAt: serverTimestamp(),
        pickupPinHash,
        deliveryPinHash,
        updatedAt: serverTimestamp(),
      })
    );

    if (existingPinSnap?.exists()) {
      batch.update(pinDocRef, {
        pickupPin,
        deliveryPin,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(pinDocRef, {
        requestId,
        customerId: String(load.customerId),
        pickupPin,
        deliveryPin,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      if (load.assignedCarrierId) {
        await pushNotification(
          String(load.assignedCarrierId),
          uid,
          'Ödeme Emanete Alındı · Yükleme (Pickup) Hazır',
          `${String(load.title ?? requestId)} seferi için ödeme emanet hesabına alındı. Göndericiden 6 haneli Yükleme Kodunu alarak seferi başlatabilirsiniz.`,
          '/tasiyici'
        );
      }
      return {
        ok: true,
        paymentStatus: 'escrow_held',
        status: 'assigned',
        paymentMethod,
        paymentReference,
        pickupPin,
        deliveryPin,
      } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `load_requests/${requestId}`, auth);
    }
  }

  // POST /api/loads/:id/verify-delivery (Stage 2: QR/6-digit Delivery PIN + 500m GPS + POD Photo + 5% Settlement)
  const verifyDeliveryMatch = pathname.match(/^\/api\/loads\/([^/]+)\/verify-delivery$/);
  if (verifyDeliveryMatch && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const requestId = decodeURIComponent(verifyDeliveryMatch[1]);
    const uid = user.uid;
    const [isAdmin, profile] = await Promise.all([checkIsAdmin(uid), getCurrentProfile(uid)]);

    const loadRef = doc(db, 'load_requests', requestId);
    const loadSnap = await getDoc(loadRef);
    if (!loadSnap.exists()) throw new Error('İlan bulunamadı.');
    const load = loadSnap.data();

    const cleanPhoneNorm = normalizePhoneE164(user.phoneNumber ?? (profile?.phone as string | null) ?? null);
    const isAssignedOperator =
      isAdmin ||
      String(load.assignedCarrierId ?? '') === uid ||
      String(load.assignedDriverUserId ?? '') === uid ||
      Boolean(user.email && String(load.assignedDriverEmail ?? '').toLowerCase() === user.email.toLowerCase()) ||
      Boolean(cleanPhoneNorm && String(load.assignedDriverPhoneNormalized ?? '') === cleanPhoneNorm);
    if (!isAssignedOperator) {
      throw new Error('Teslimat doğrulamasını yalnızca atanan sürücü/taşıyıcı yapabilir.');
    }
    if (load.status !== 'in_transit') {
      throw new Error('Teslimat doğrulaması için önce 1. Aşama Yükleme doğrulamasının yapılmış olması gerekir.');
    }

    const pin = extractSixDigitPinFromInput(body.pin ?? body.qrPayload, 'DELIVERY', requestId);
    if (!pin) {
      throw new Error('Geçersiz Teslimat Kodu veya QR formatı. 6 haneli PIN girin.');
    }
    const storedHash = typeof load.deliveryPinHash === 'string' ? load.deliveryPinHash : '';
    if (!storedHash) {
      throw new Error('Bu sefer için Teslimat Kodu tanımlı değil.');
    }
    const enteredHash = await hashVerificationPin(requestId, 'DELIVERY', pin);
    if (enteredHash !== storedHash) {
      throw new Error('Hatalı Teslimat Kodu (Delivery PIN). Lütfen alıcıdaki 6 haneli kodu kontrol edin.');
    }

    // Validate optional POD photo (JPEG/PNG/WebP data URL, <= 750KB)
    let podPhotoUrl: string | undefined;
    if (typeof body.podPhotoUrl === 'string' && body.podPhotoUrl.trim()) {
      const candidate = body.podPhotoUrl.trim();
      if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(candidate)) {
        throw new Error('Teslimat fotoğrafı yalnızca JPEG, PNG veya WebP formatında olmalıdır.');
      }
      if (candidate.length > 750_000) {
        throw new Error('Teslimat fotoğrafı boyutu çok büyük. Lütfen daha küçük bir fotoğraf seçin.');
      }
      podPhotoUrl = candidate;
    }

    // 500m GPS Proximity Check
    const lat = typeof body.lat === 'number' && Number.isFinite(body.lat) ? body.lat : undefined;
    const lng = typeof body.lng === 'number' && Number.isFinite(body.lng) ? body.lng : undefined;
    let distanceMeters: number | undefined;
    let proximityWarning = false;
    if (
      lat !== undefined &&
      lng !== undefined &&
      typeof load.deliveryLat === 'number' &&
      typeof load.deliveryLng === 'number'
    ) {
      distanceMeters = haversineDistanceMeters(lat, lng, load.deliveryLat, load.deliveryLng);
      proximityWarning = distanceMeters > 500;
    }

    // Determine final agreed price for 5% platform commission / 95% carrier net payout
    let finalPrice = typeof load.finalPrice === 'number' && load.finalPrice > 0 ? load.finalPrice : 0;
    if (!finalPrice) {
      try {
        const contractSnap = await getDoc(doc(db, 'contracts', requestId));
        if (contractSnap.exists()) {
          finalPrice = Number(contractSnap.data().price ?? 0);
        }
      } catch {
        // fallback below
      }
    }
    if (!finalPrice || finalPrice <= 0) {
      finalPrice = 1000;
    }

    const commissionRate = 0.05;
    const commissionAmount = Math.round(finalPrice * commissionRate * 100) / 100;
    const netPayoutAmount = Math.round((finalPrice - commissionAmount) * 100) / 100;
    const requestCode = resolveEntityCode(load.requestCode, 'TLP', requestId);
    const settlementCode = generateEntityCode('STL', requestId);
    const carrierId = load.assignedCarrierId ? String(load.assignedCarrierId) : uid;

    const batch = writeBatch(db);
    batch.update(
      loadRef,
      omitUndefined({
        status: 'delivered',
        deliveredAt: serverTimestamp(),
        deliveredLat: lat,
        deliveredLng: lng,
        deliveryDistanceMeters: distanceMeters,
        deliveryProximityWarning: proximityWarning,
        podPhotoUrl,
        recipientName: cleanString(body.recipientName, 120),
        recipientPhone: cleanString(body.recipientPhone, 40),
        recipientRole: cleanString(body.recipientRole, 80),
        updatedAt: serverTimestamp(),
      })
    );

    // Atomic settlement + invoice + 5% commission ledger creation
    const settlementRef = doc(db, 'settlements', requestId);
    batch.set(
      settlementRef,
      omitUndefined({
        settlementCode,
        requestId,
        requestCode,
        customerId: String(load.customerId),
        carrierId,
        finalPrice,
        commissionRate,
        commissionAmount,
        netPayoutAmount,
        status: 'pending_reconciliation',
        deliveredAt: serverTimestamp(),
        notes: `Teslimat PIN ile doğrulandı${
          distanceMeters !== undefined ? ` (${distanceMeters} m)` : ''
        }`.slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    const invoiceRef = doc(collection(db, 'invoices'));
    batch.set(
      invoiceRef,
      omitUndefined({
        requestId,
        carrierId,
        customerId: String(load.customerId),
        amount: finalPrice,
        source: 'auto',
        notes: `Teslimat doğrulandı (${settlementCode}): ${String(load.title ?? requestId)}`.slice(0, 500),
        issuedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      })
    );
    const ledgerRef = doc(collection(db, 'admin_ledger'));
    batch.set(
      ledgerRef,
      omitUndefined({
        invoiceId: invoiceRef.id,
        requestId,
        carrierId,
        amount: Math.max(1, Math.round(commissionAmount)),
        createdAt: serverTimestamp(),
      })
    );

    try {
      const assignSnap = await getDoc(doc(db, 'assignments', requestId));
      if (assignSnap.exists()) {
        batch.update(doc(db, 'assignments', requestId), {
          status: 'tamamlandı',
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // ignore
    }
    try {
      const tripSnap = await getDoc(doc(db, 'trips', requestId));
      if (tripSnap.exists()) {
        batch.update(doc(db, 'trips', requestId), {
          status: 'tamamlandı',
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // ignore
    }
    if (load.assignedVehicleId && (load.assignedCarrierId === uid || isAdmin)) {
      try {
        const vehSnap = await getDoc(doc(db, 'vehicles', String(load.assignedVehicleId)));
        if (vehSnap.exists()) {
          batch.update(doc(db, 'vehicles', String(load.assignedVehicleId)), {
            status: 'boşta',
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // ignore
      }
    }

    try {
      await batch.commit();
      await pushNotification(
        String(load.customerId),
        uid,
        'Teslimat Tamamlandı & Mutabakat Oluşturuldu',
        `${load.title} teslimat PIN kodu ile doğrulandı. Final tutar: ₺${finalPrice.toLocaleString('tr-TR')} (%5 komisyon, %95 hakediş).`,
        '/talepler'
      );
      return {
        ok: true,
        status: 'delivered',
        distanceMeters: distanceMeters ?? null,
        proximityWarning,
        settlement: {
          id: requestId,
          settlementCode,
          finalPrice,
          commissionRate,
          commissionAmount,
          netPayoutAmount,
          status: 'pending_payout',
        },
      } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `load_requests/${requestId}`, auth);
    }
  }

  // GET /api/settlements (User's own settlements or all for admin)
  if (pathname === '/api/settlements' && method === 'GET') {
    const { db, user } = await requireSignedIn();
    const uid = user.uid;
    const isAdmin = await checkIsAdmin(uid);
    let docs: FirestoreRecord[] = [];
    if (isAdmin) {
      const snap = await getDocs(collection(db, 'settlements'));
      docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } else {
      const [c1, c2] = await Promise.all([
        getDocs(query(collection(db, 'settlements'), where('carrierId', '==', uid))).catch(() => null),
        getDocs(query(collection(db, 'settlements'), where('customerId', '==', uid))).catch(() => null),
      ]);
      docs = dedupeById([
        ...(c1?.docs.map((d) => ({ id: d.id, ...d.data() })) ?? []),
        ...(c2?.docs.map((d) => ({ id: d.id, ...d.data() })) ?? []),
      ]);
    }
    return docs
      .map((s) => ({
        id: s.id,
        settlementCode: String(s.settlementCode ?? ''),
        requestId: String(s.requestId ?? ''),
        requestCode: (s.requestCode as string | null) ?? null,
        customerId: String(s.customerId ?? ''),
        carrierId: String(s.carrierId ?? ''),
        finalPrice: Number(s.finalPrice ?? 0),
        commissionRate: Number(s.commissionRate ?? 0.05),
        commissionAmount: Number(s.commissionAmount ?? 0),
        netPayoutAmount: Number(s.netPayoutAmount ?? 0),
        status: String(s.status ?? 'pending_payout'),
        deliveredAt: toIsoOrNull(s.deliveredAt),
        paidAt: toIsoOrNull(s.paidAt),
        notes: (s.notes as string | null) ?? null,
        createdAt: toIso(s.createdAt),
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)) as unknown as T;
  }

  // ---- OFFERS ----
  if (pathname === '/api/offers/incoming' && method === 'GET') {
    const { user } = await requireSignedIn();
    const uid = user.uid;
    const isAdmin = await checkIsAdmin(uid);
    const [offers, loads, profiles] = await Promise.all([
      fetchAccessibleOffers(uid, isAdmin),
      fetchUserLoads(uid, user.email, isAdmin),
      fetchPublicProfileMap(),
    ]);
    const loadMap = new Map(loads.map((l) => [l.id, l]));
    const filtered = offers.filter((o) => isAdmin || o.customerId === uid);

    // Group offers per load and compute reverse-auction ranking (price ASC, createdAt ASC)
    const grouped = new Map<string, typeof filtered>();
    for (const o of filtered) {
      const rid = String(o.requestId ?? '');
      const list = grouped.get(rid) ?? [];
      list.push(o);
      grouped.set(rid, list);
    }

    const rankInfoMap = new Map<string, { rank: number; totalForLoad: number }>();
    for (const [, list] of grouped) {
      const sorted = sortBidsReverseAuction(
        list
          .filter((o) => o.status !== 'withdrawn')
          .map((o) => ({
            id: o.id,
            amount: Number(o.price ?? 0),
            convertedAmount:
              typeof o.convertedAmount === 'number' && o.convertedAmount > 0
                ? Number(o.convertedAmount)
                : Number(o.price ?? 0),
            createdAt: toIso(o.createdAt),
            status: String(o.status ?? 'pending'),
          }))
      );
      sorted.forEach((item, idx) => {
        rankInfoMap.set(item.id, { rank: idx + 1, totalForLoad: sorted.length });
      });
    }

    const incoming = filtered
      .map((o) => {
        const rid = String(o.requestId ?? '');
        const load = loadMap.get(rid);
        const p = profiles.get(String(o.carrierId ?? ''));
        const rInfo = rankInfoMap.get(o.id) ?? { rank: 99, totalForLoad: 1 };
        const rawRole = String(o.bidderRole ?? p?.role ?? 'company');
        const bidderRole = isDriverRole(rawRole) ? 'driver' : 'company';
        const bidderRating =
          typeof o.bidderRating === 'number'
            ? o.bidderRating
            : typeof p?.rating === 'number'
            ? p.rating
            : 4.8;
        const offerCurrency = normalizeCurrency(o.currency ?? load?.currency, 'TRY');
        const targetCurrency = normalizeCurrency(o.targetCurrency ?? load?.currency, offerCurrency);
        const offerPrice = Number(o.price ?? 0);
        const convertedAmount =
          typeof o.convertedAmount === 'number' && o.convertedAmount > 0
            ? Number(o.convertedAmount)
            : offerPrice;
        return {
          id: o.id,
          requestId: rid,
          requestCode: resolveEntityCode(load?.requestCode, 'TLP', rid),
          loadTitle: String(load?.title ?? 'Yük İlanı'),
          loadStatus: String(load?.status ?? 'open'),
          pickupAddress: String(load?.pickupAddress ?? '-'),
          deliveryAddress: String(load?.deliveryAddress ?? '-'),
          targetDate: (load?.targetDate as string | null) ?? null,
          paymentMethod: normalizeLoadPaymentMethod(load?.paymentMethod as string | null),
          paymentTerm: normalizeLoadPaymentTerm(
            load?.paymentTerm as string | null,
            normalizeLoadPaymentMethod(load?.paymentMethod as string | null)
          ),
          carrierId: String(o.carrierId ?? ''),
          carrierName: String(o.carrierName ?? p?.displayName ?? 'Taşıyıcı'),
          carrierCompany: (p?.companyName as string | null) ?? null,
          bidderRole,
          bidderRating,
          estimatedDelivery: (o.estimatedDelivery as string | null) ?? null,
          vehiclePlate: (o.vehiclePlate as string | null) ?? null,
          vehicleBrandModel: (o.vehicleBrandModel as string | null) ?? null,
          rank: rInfo.rank,
          totalForLoad: rInfo.totalForLoad,
          isBestPrice: rInfo.rank === 1 && (o.status === 'pending' || o.status === 'accepted'),
          price: offerPrice,
          amount: offerPrice,
          currency: offerCurrency,
          targetCurrency,
          exchangeRate: typeof o.exchangeRate === 'number' && o.exchangeRate > 0 ? o.exchangeRate : 1,
          convertedAmount,
          counterPrice: null,
          counterBy: null,
          message: (o.message as string | null) ?? null,
          status: String(o.status ?? 'pending'),
          createdAt: toIso(o.createdAt),
        };
      })
      .sort((a, b) => {
        if (a.requestId !== b.requestId) return a.requestId.localeCompare(b.requestId);
        if (a.convertedAmount !== b.convertedAmount) return a.convertedAmount - b.convertedAmount;
        return a.createdAt.localeCompare(b.createdAt);
      });
    return incoming as unknown as T;
  }

  if (pathname === '/api/offers/mine' && method === 'GET') {
    const { db, user } = await requireSignedIn();
    const uid = user.uid;
    const [isAdmin, profile] = await Promise.all([checkIsAdmin(uid), getCurrentProfile(uid)]);
    const isCompanyDriver =
      !isAdmin &&
      isCompanyDriverProfile({
        role: (profile?.role as string | undefined) ?? null,
        companyId: (profile?.companyId as string | null) ?? null,
        linkedDriverId: (profile?.linkedDriverId as string | null) ?? null,
      });
    if (isCompanyDriver) {
      return [] as unknown as T;
    }
    const [offers, loads] = await Promise.all([
      fetchAccessibleOffers(uid, isAdmin),
      fetchUserLoads(uid, user.email, isAdmin),
    ]);
    const loadMap = new Map(loads.map((l) => [l.id, l]));
    const myOffers = offers
      .filter((o) => o.carrierId === uid)
      .sort((a, b) => toIso(b.createdAt).localeCompare(toIso(a.createdAt)));

    // Fetch privacy-safe bid_ranks for each unique load ID to calculate exact live auction rank
    const uniqueRequestIds = Array.from(
      new Set(myOffers.map((o) => String(o.requestId ?? '')).filter(Boolean))
    ).slice(0, 30);

    interface BidRankRow {
      id: string;
      offerId: string;
      bidderId: string;
      amount: number;
      status: string;
      createdAt: string;
    }

    const rankEntries: Array<[string, BidRankRow[]]> = await Promise.all(
      uniqueRequestIds.map(async (rid): Promise<[string, BidRankRow[]]> => {
        try {
          const snap = await getDocs(
            query(
              collection(db, 'load_requests', rid, 'bid_ranks'),
              where('requestId', '==', rid),
              limit(100)
            )
          );
          const sorted = sortBidsReverseAuction(
            snap.docs
              .map((d) => {
                const r = d.data();
                return {
                  id: d.id,
                  offerId: String(r.offerId ?? d.id),
                  bidderId: String(r.bidderId ?? ''),
                  amount: Number(r.amount ?? 0),
                  status: String(r.status ?? 'pending'),
                  createdAt: toIso(r.createdAt),
                };
              })
              .filter((r) => r.status === 'pending' || r.status === 'accepted')
          );
          return [rid, sorted];
        } catch {
          return [rid, []];
        }
      })
    );
    const ranksByRequest = new Map<string, BidRankRow[]>(rankEntries);

    const mine = myOffers.map((o) => {
      const rid = String(o.requestId ?? '');
      const load = loadMap.get(rid);
      const board = ranksByRequest.get(rid) ?? [];
      const myIdx = board.findIndex((r) => r.offerId === o.id || r.bidderId === uid);
      const offerCurrency = normalizeCurrency(o.currency ?? load?.currency, 'TRY');
      const targetCurrency = normalizeCurrency(o.targetCurrency ?? load?.currency, offerCurrency);
      const offerPrice = Number(o.price ?? 0);
      const convertedAmount =
        typeof o.convertedAmount === 'number' && o.convertedAmount > 0
          ? Number(o.convertedAmount)
          : offerPrice;
      return {
        id: o.id,
        requestId: rid,
        requestCode: resolveEntityCode(load?.requestCode, 'TLP', rid),
        loadTitle: String(load?.title ?? 'Yük İlanı'),
        loadStatus: String(load?.status ?? 'open'),
        pickupAddress: String(load?.pickupAddress ?? '-'),
        deliveryAddress: String(load?.deliveryAddress ?? '-'),
        paymentMethod: normalizeLoadPaymentMethod(load?.paymentMethod as string | null),
        paymentTerm: normalizeLoadPaymentTerm(
          load?.paymentTerm as string | null,
          normalizeLoadPaymentMethod(load?.paymentMethod as string | null)
        ),
        estimatedDelivery: (o.estimatedDelivery as string | null) ?? null,
        rank: myIdx >= 0 ? myIdx + 1 : null,
        totalBids: board.length,
        leaderAmount: board.length > 0 ? board[0].amount : null,
        price: offerPrice,
        amount: offerPrice,
        currency: offerCurrency,
        targetCurrency,
        exchangeRate: typeof o.exchangeRate === 'number' && o.exchangeRate > 0 ? o.exchangeRate : 1,
        convertedAmount,
        counterPrice: null,
        counterBy: null,
        message: (o.message as string | null) ?? null,
        status: String(o.status ?? 'pending'),
        createdAt: toIso(o.createdAt),
      };
    });
    return mine as unknown as T;
  }

  const offerCounterMatch = pathname.match(/^\/api\/offers\/([^/]+)\/counter$/);
  if (offerCounterMatch && method === 'PATCH') {
    const { auth, db, user } = await requireSignedIn();
    const offerId = decodeURIComponent(offerCounterMatch[1]);
    const uid = user.uid;
    const counterPrice = Number(body.counterPrice);
    if (!Number.isFinite(counterPrice) || counterPrice <= 0) {
      throw new Error('Geçerli bir teklif tutarı girin.');
    }

    const [isAdmin, profile] = await Promise.all([checkIsAdmin(uid), getCurrentProfile(uid)]);
    const isCompanyDriver =
      !isAdmin &&
      isCompanyDriverProfile({
        role: (profile?.role as string | undefined) ?? null,
        companyId: (profile?.companyId as string | null) ?? null,
        linkedDriverId: (profile?.linkedDriverId as string | null) ?? null,
      });
    if (isCompanyDriver) {
      throw new Error('Lojistik şirketine bağlı sürücüler teklif veya pazarlık işlemi yapamaz.');
    }

    const offerRef = doc(db, 'offers', offerId);
    const offerSnap = await getDoc(offerRef);
    if (!offerSnap.exists()) throw new Error('Teklif bulunamadı.');
    const offer = offerSnap.data();

    if (offer.carrierId === uid) {
      const requestId = String(offer.requestId);
      const loadSnap = await getDoc(doc(db, 'load_requests', requestId));
      if (!loadSnap.exists()) throw new Error('İlan bulunamadı.');
      const load = loadSnap.data();
      if (load.status !== 'open') {
        throw new Error('Bu ihale kapalı olduğu için teklif güncellenemez.');
      }

      // 1. Auction countdown expiration lock
      const nowMs = Date.now();
      const auctionEndsAtIso = typeof load.auctionEndsAt === 'string' ? load.auctionEndsAt : null;
      const auctionEndMs = auctionEndsAtIso ? new Date(auctionEndsAtIso).getTime() : null;
      if (auctionEndMs !== null && Number.isFinite(auctionEndMs) && nowMs >= auctionEndMs) {
        throw new Error('İhale süresi dolduğu için teklif yenileme kilitlenmiştir.');
      }

      // 2. Carrier eligibility filter
      const eligibility = await checkFirestoreCarrierEligibility(db, uid, profile, isAdmin, load);
      if (!eligibility.eligible) {
        throw new Error(
          eligibility.reason || 'Evrak onayınız veya araç kriterleriniz bu ihale için uygun değil.'
        );
      }

      const loadCurrency = normalizeCurrency(load.currency, 'TRY');
      const bidCurrency = normalizeCurrency(body.currency ?? offer.currency ?? loadCurrency, loadCurrency);
      const rateDoc = await getDailyExchangeRate();
      const conv = convertCurrencyAmount(counterPrice, bidCurrency, loadCurrency, rateDoc.eurToTry);

      // 3. Minimum decrement (%2 or 50 units below lowest active bid in load currency)
      const rankListSnap = await getDocs(
        query(collection(db, 'load_requests', requestId, 'bid_ranks'), where('requestId', '==', requestId), limit(100))
      ).catch(() => null);
      const activeRankAmounts = (rankListSnap?.docs ?? [])
        .map((d) => d.data())
        .filter((r) => r.status === 'pending' && Number(r.convertedAmount ?? r.amount) > 0)
        .map((r) => Number(r.convertedAmount ?? r.amount));
      const currentLowest = activeRankAmounts.length > 0 ? Math.min(...activeRankAmounts) : null;
      if (currentLowest !== null) {
        const minStep = getMinimumDecrementStep(currentLowest);
        const maxAllowed = getMinimumNextAllowedBid(currentLowest);
        if (conv.convertedAmount > maxAllowed) {
          throw new Error(
            `Yeni teklif (ilan para birimi karşılığı: ${formatCurrency(conv.convertedAmount, loadCurrency)}) mevcut en düşük tekliften (${formatCurrencyWhole(currentLowest, loadCurrency)}) en az %2 veya ${formatCurrencyWhole(50, loadCurrency)} (en az ${formatCurrencyWhole(minStep, loadCurrency)}) daha düşük olmalıdır. En yüksek geçerli karşılık: ${formatCurrencyWhole(maxAllowed, loadCurrency)}.`
          );
        }
      }

      const bidFormatted = formatBidAmountWithConversion(
        conv.amount,
        conv.currency,
        conv.convertedAmount,
        conv.targetCurrency
      ).combined;

      const cleanEst = cleanString(body.estimatedDelivery, 80);
      const cleanNote = cleanString(body.message, 1000);
      const batch = writeBatch(db);
      const offerUpdate: Record<string, unknown> = {
        price: conv.amount,
        amount: conv.amount,
        currency: conv.currency,
        targetCurrency: conv.targetCurrency,
        exchangeRate: conv.exchangeRate,
        convertedAmount: conv.convertedAmount,
        message: cleanNote ?? `Güncel teklif: ${bidFormatted}`,
        status: 'pending',
        updatedAt: serverTimestamp(),
      };
      if (cleanEst !== undefined) offerUpdate.estimatedDelivery = cleanEst;
      batch.update(offerRef, offerUpdate);

      const rankRef = doc(db, 'load_requests', requestId, 'bid_ranks', offerId);
      const rankSnap = await getDoc(rankRef).catch(() => null);
      if (rankSnap?.exists()) {
        batch.update(rankRef, {
          amount: conv.convertedAmount,
          originalAmount: conv.amount,
          currency: conv.currency,
          targetCurrency: conv.targetCurrency,
          exchangeRate: conv.exchangeRate,
          convertedAmount: conv.convertedAmount,
          status: 'pending',
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(rankRef, {
          offerId,
          requestId,
          bidderId: uid,
          amount: conv.convertedAmount,
          originalAmount: conv.amount,
          currency: conv.currency,
          targetCurrency: conv.targetCurrency,
          exchangeRate: conv.exchangeRate,
          convertedAmount: conv.convertedAmount,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // 4. Anti-Sniping (+60s auto-extension if < 60s left on new lowest bid)
      let auctionExtended = false;
      let newAuctionEndsAt: string | null = auctionEndsAtIso;
      const isNewLowest = currentLowest === null || conv.convertedAmount < currentLowest;
      if (
        isNewLowest &&
        auctionEndMs !== null &&
        Number.isFinite(auctionEndMs) &&
        auctionEndMs - nowMs > 0 &&
        auctionEndMs - nowMs < 60 * 1000
      ) {
        auctionExtended = true;
        newAuctionEndsAt = new Date(auctionEndMs + 60 * 1000).toISOString();
        const prevExtCount = typeof load.auctionExtendedCount === 'number' ? load.auctionExtendedCount : 0;
        batch.update(doc(db, 'load_requests', requestId), {
          auctionEndsAt: newAuctionEndsAt,
          auctionExtendedCount: prevExtCount + 1,
          lastExtensionAt: new Date(nowMs).toISOString(),
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
        await pushNotification(
          String(offer.customerId),
          uid,
          auctionExtended ? 'Son Dakika Teklifi — Süre +1 Dakika Uzatıldı' : 'Teklif Yenilendi',
          `${offer.carrierName} teklifini ${bidFormatted} olarak güncelledi.${
            auctionExtended ? ' Yeni teklif geldi, süre 1 dakika uzatıldı.' : ''
          }`,
          '/gelen-teklifler'
        );
        return {
          ok: true,
          auctionExtended,
          newAuctionEndsAt,
          extensionMessage: auctionExtended ? 'Yeni teklif geldi, süre 1 dakika uzatıldı' : null,
        } as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `offers/${offerId}`, auth);
      }
    } else {
      // Customer counter-offer: notify carrier & log in load chat (firestore.rules locks customer offer updates to status only)
      const requestId = String(offer.requestId);
      const offerCurrency = normalizeCurrency(offer.currency, 'TRY');
      const formattedCounter = formatCurrency(counterPrice, offerCurrency);
      const msgRef = doc(collection(db, 'load_requests', requestId, 'messages'));
      try {
        await setDoc(msgRef, {
          requestId,
          senderId: uid,
          participantIds: Array.from(new Set([uid, String(offer.carrierId)])),
          kind: 'user',
          content: `Müşteri karşı teklifi: ${formattedCounter}`,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await pushNotification(
          String(offer.carrierId),
          uid,
          'Müşteriden Karşı Teklif',
          `Müşteri ${formattedCounter} karşı teklif iletti.`,
          '/tekliflerim'
        );
        return { ok: true } as unknown as T;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `load_requests/${requestId}/messages/${msgRef.id}`,
          auth
        );
      }
    }
  }

  const offerActionMatch = pathname.match(/^\/api\/offers\/([^/]+)$/);
  if (offerActionMatch && method === 'PATCH') {
    const { auth, db, user } = await requireSignedIn();
    const offerId = decodeURIComponent(offerActionMatch[1]);
    const uid = user.uid;
    const newStatus = String(body.status ?? '');
    if (!['accepted', 'rejected', 'withdrawn'].includes(newStatus)) {
      throw new Error('Geçersiz teklif durumu.');
    }

    const [isAdmin, profile] = await Promise.all([checkIsAdmin(uid), getCurrentProfile(uid)]);
    const isCompanyDriver =
      !isAdmin &&
      isCompanyDriverProfile({
        role: (profile?.role as string | undefined) ?? null,
        companyId: (profile?.companyId as string | null) ?? null,
        linkedDriverId: (profile?.linkedDriverId as string | null) ?? null,
      });
    if (isCompanyDriver) {
      throw new Error('Lojistik şirketine bağlı sürücüler teklif işlemi yapamaz.');
    }

    const offerRef = doc(db, 'offers', offerId);
    const offerSnap = await getDoc(offerRef);
    if (!offerSnap.exists()) throw new Error('Teklif bulunamadı.');
    const offer = offerSnap.data();

    if (newStatus !== 'accepted') {
      const requestId = String(offer.requestId);
      const batch = writeBatch(db);
      batch.update(offerRef, {
        status: newStatus,
        updatedAt: serverTimestamp(),
      });
      const rankRef = doc(db, 'load_requests', requestId, 'bid_ranks', offerId);
      const rankSnap = await getDoc(rankRef).catch(() => null);
      if (rankSnap?.exists()) {
        batch.update(rankRef, {
          status: newStatus,
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
        return { ok: true } as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `offers/${offerId}`, auth);
      }
    }

    const requestId = String(offer.requestId);
    const loadRef = doc(db, 'load_requests', requestId);
    const loadSnap = await getDoc(loadRef);
    if (!loadSnap.exists()) throw new Error('İlan bulunamadı.');
    const load = loadSnap.data();

    const [relatedOffersSnap, existingContractSnap, relatedRanksSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'offers'),
          where('requestId', '==', requestId),
          where('customerId', '==', uid)
        )
      ),
      getDoc(doc(db, 'contracts', requestId)).catch(() => null),
      getDocs(
        query(
          collection(db, 'load_requests', requestId, 'bid_ranks'),
          where('requestId', '==', requestId),
          limit(100)
        )
      ).catch(() => null),
    ]);

    const batch = writeBatch(db);
    for (const d of relatedOffersSnap.docs) {
      if (d.id === offerId) {
        batch.update(d.ref, { status: 'accepted', updatedAt: serverTimestamp() });
      } else if (d.data().status === 'pending') {
        batch.update(d.ref, { status: 'rejected', updatedAt: serverTimestamp() });
      }
    }
    if (relatedRanksSnap) {
      for (const rd of relatedRanksSnap.docs) {
        if (rd.id === offerId) {
          batch.update(rd.ref, { status: 'accepted', updatedAt: serverTimestamp() });
        } else if (rd.data().status === 'pending') {
          batch.update(rd.ref, { status: 'rejected', updatedAt: serverTimestamp() });
        }
      }
    }

    const requestCode = resolveEntityCode(load.requestCode, 'TLP', requestId);
    const tripCode = resolveEntityCode(load.tripCode, 'TRP', requestId);
    const assignedVehicleCode = offer.vehicleId
      ? resolveEntityCode(undefined, 'VEH', String(offer.vehicleId))
      : undefined;
    const isIndependentWinner = isDriverRole(offer.bidderRole as string | undefined);

    const finalPrice = Number(offer.price ?? 0) > 0 ? Number(offer.price) : undefined;

    // PIN codes stay locked until checkout escrow payment is confirmed (/api/loads/:id/checkout-confirm)
    const loadUpdate: Record<string, unknown> = omitUndefined({
      status: 'assigned',
      paymentStatus: 'pending_payment',
      acceptedBidId: offerId,
      finalPrice,
      tripCode,
      assignedCarrierId: String(offer.carrierId),
      assignedCarrierName: String(offer.carrierName ?? 'Taşıyıcı'),
      updatedAt: serverTimestamp(),
    });
    if (isIndependentWinner) {
      loadUpdate.assignedDriverUserId = String(offer.carrierId);
      loadUpdate.assignedDriverName = String(offer.carrierName ?? 'Sürücü');
    }
    if (offer.vehicleId) {
      loadUpdate.assignedVehicleId = String(offer.vehicleId);
      loadUpdate.assignedVehicleCode = assignedVehicleCode;
    }
    if (offer.vehiclePlate) loadUpdate.assignedVehiclePlate = String(offer.vehiclePlate);
    if (offer.vehicleBrandModel) loadUpdate.assignedVehicleBrandModel = String(offer.vehicleBrandModel);
    batch.update(loadRef, loadUpdate);

    // Create bridge assignment record (assignments) and dedicated trip record (trips) upon tender award
    const assignmentCode = generateEntityCode('ASN', requestId);
    const originText = cleanString(load.pickupAddress, 300) ?? 'Alış Noktası';
    const destinationText = cleanString(load.deliveryAddress, 300) ?? 'Teslim Noktası';
    const cargoDetailsText = buildCargoDetails({
      requestCode,
      title: cleanString(load.title, 200),
      vehicleType: cleanString(load.vehicleType, 50),
      weightKg: typeof load.weightKg === 'number' ? load.weightKg : null,
      description: cleanString(load.description, 500),
    });

    batch.set(
      doc(db, 'assignments', requestId),
      omitUndefined({
        assignment_id: assignmentCode,
        vehicle_id: assignedVehicleCode ?? cleanString(offer.vehicleId, 128),
        driver_id: isIndependentWinner ? String(offer.carrierId) : undefined,
        driverUserId: isIndependentWinner ? String(offer.carrierId) : undefined,
        driverName: isIndependentWinner ? cleanString(offer.carrierName, 120) : undefined,
        assigned_at: serverTimestamp(),
        tripCode,
        requestCode,
        requestId,
        carrierId: String(offer.carrierId),
        carrierName: cleanString(offer.carrierName, 120),
        customerId: uid,
        customerName: cleanString(load.customerName, 120),
        vehicleId: cleanString(offer.vehicleId, 128),
        vehicleCode: assignedVehicleCode,
        vehiclePlate: cleanString(offer.vehiclePlate, 30),
        vehicleBrandModel: cleanString(offer.vehicleBrandModel, 100),
        loadTitle: cleanString(load.title, 200),
        pickupAddress: originText,
        deliveryAddress: destinationText,
        weightKg: typeof load.weightKg === 'number' ? load.weightKg : undefined,
        vehicleType: cleanString(load.vehicleType, 50),
        status: 'bekliyor',
        autoAssigned: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    batch.set(
      doc(db, 'trips', requestId),
      omitUndefined({
        trip_id: tripCode,
        assignment_id: requestId,
        requestId,
        requestCode,
        carrierId: String(offer.carrierId),
        customerId: uid,
        vehicle_id: assignedVehicleCode ?? cleanString(offer.vehicleId, 128),
        driver_id: isIndependentWinner ? String(offer.carrierId) : undefined,
        driverUserId: isIndependentWinner ? String(offer.carrierId) : undefined,
        origin: originText,
        destination: destinationText,
        cargo_details: cargoDetailsText,
        status: 'bekliyor',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    if (!existingContractSnap?.exists()) {
      const [activeTemplate, carrierPubSnap] = await Promise.all([
        loadActiveContractTemplate(db),
        getDoc(doc(db, 'public_profiles', String(offer.carrierId))).catch(() => null),
      ]);
      const carrierPub = carrierPubSnap?.exists() ? carrierPubSnap.data() : null;

      const customerTitle =
        cleanString(profile?.companyName, 160) ??
        cleanString(profile?.fullName, 160) ??
        cleanString(load.customerName, 160) ??
        'Müşteri (Yük Sahibi)';
      const customerTaxId = [
        cleanString(profile?.taxOffice, 60),
        cleanString(profile?.taxNo, 50),
      ]
        .filter(Boolean)
        .join(' / ') || 'Sistemde kayıtlı';
      const customerAddress =
        cleanString(profile?.address, 380) ??
        originText;
      const customerContact = [
        cleanString(profile?.phone, 40) ?? cleanString(user.phoneNumber, 40),
        cleanString(profile?.email, 120) ?? cleanString(user.email, 120),
      ]
        .filter(Boolean)
        .join(' / ') || 'Platform üzerinden doğrulandı';

      const carrierTitle =
        cleanString(carrierPub?.companyName, 160) ??
        cleanString(offer.carrierName, 160) ??
        cleanString(carrierPub?.displayName, 160) ??
        'Taşıyıcı';
      const carrierPlate =
        cleanString(offer.vehiclePlate, 50) ??
        'Sefer atamasında belirlenecek';
      const carrierTaxId = isIndependentWinner
        ? 'Bireysel Taşıyıcı (TCKN / Vergi Kaydı Doğrulandı)'
        : 'Lojistik Şirketi (Vergi Kaydı Doğrulandı)';
      const carrierAddress = 'YÜK DEPOSU kayıtlı taşıyıcı adresi';
      const carrierContact = 'YÜK DEPOSU onaylı kurumsal/sürücü iletişim kanalı';

      const weightText =
        typeof load.weightKg === 'number'
          ? `${load.weightKg.toLocaleString('tr-TR')} kg`
          : 'Belirtilmedi';
      const agreedPriceNum = Number(offer.price ?? 0);
      const targetDateText =
        cleanString(load.targetDate, 50) ??
        cleanString(offer.estimatedDelivery, 50) ??
        formatTurkishDate();
      const cargoTypeText =
        cleanString(load.cargoType, 110) ??
        cleanString(load.title, 110) ??
        'Genel Ticari Yük';

      const loadPaymentMethod = normalizeLoadPaymentMethod(load.paymentMethod as string | null);
      const loadPaymentTerm = normalizeLoadPaymentTerm(
        load.paymentTerm as string | null,
        loadPaymentMethod
      );
      let carrierBankAccountHolder = cleanString(offer.carrierBankAccountHolder, 160) ?? null;
      let carrierBankName = cleanString(offer.carrierBankName, 120) ?? null;
      let carrierIban = cleanString(offer.carrierIban, 40) ?? null;
      if (!carrierBankAccountHolder || !carrierBankName || !carrierIban) {
        try {
          const fallbackSub = findCarrierSubMerchantProfile(
            loadBddkFinanceState(),
            String(offer.carrierId),
            carrierTitle
          );
          if (fallbackSub) {
            carrierBankAccountHolder = carrierBankAccountHolder ?? fallbackSub.yasalUnvan;
            carrierBankName = carrierBankName ?? fallbackSub.bankaAdi;
            carrierIban = carrierIban ?? fallbackSub.iban;
          }
        } catch {
          // non-fatal
        }
      }
      carrierBankAccountHolder = carrierBankAccountHolder ?? carrierTitle;

      const contractCurrency = normalizeCurrency(load.currency ?? offer.currency, 'TRY');
      const partyDetails: ContractPartyDetails = {
        contractDate: formatTurkishDate(),
        requestCode,
        tripCode,
        customerTitle,
        customerTaxId,
        customerMersis: 'Sistemde kayıtlı',
        customerAddress,
        customerContact,
        carrierTitle,
        carrierTaxId,
        carrierPlate,
        carrierLicenseNo: 'K1 / L1 Yetki Belgesi',
        carrierAddress,
        carrierContact,
        pickupAddress: originText,
        deliveryAddress: destinationText,
        cargoType: cargoTypeText,
        weightKg: weightText,
        agreedPrice: `${formatCurrency(agreedPriceNum, contractCurrency)} (${formatAmountInWords(agreedPriceNum, contractCurrency)}) + KDV`,
        currency: contractCurrency,
        targetCurrency: normalizeCurrency(offer.targetCurrency ?? load.currency, contractCurrency),
        exchangeRate: typeof offer.exchangeRate === 'number' && offer.exchangeRate > 0 ? offer.exchangeRate : 1,
        convertedPrice:
          typeof offer.convertedAmount === 'number' && offer.convertedAmount > 0
            ? Number(offer.convertedAmount)
            : agreedPriceNum,
        targetDate: targetDateText,
        paymentMethod: loadPaymentMethod,
        paymentTerm: loadPaymentTerm,
        paymentSummaryLabel: getPaymentBadgeLabel(loadPaymentMethod, loadPaymentTerm),
        paymentTermLabel: getPaymentTermShortLabel(loadPaymentMethod, loadPaymentTerm),
        carrierBankAccountHolder,
        carrierBankName,
        carrierIban,
      };

      const { renderedHtml, renderedText } = renderContractFromTemplate(
        activeTemplate.contentHtml,
        partyDetails
      );

      batch.set(
        doc(db, 'contracts', requestId),
        omitUndefined({
          requestId,
          offerId,
          customerId: String(load.customerId),
          carrierId: String(offer.carrierId),
          price: agreedPriceNum,
          currency: contractCurrency,
          targetCurrency: partyDetails.targetCurrency,
          exchangeRate: partyDetails.exchangeRate,
          convertedPrice: partyDetails.convertedPrice,
          paymentMethod: loadPaymentMethod,
          paymentTerm: loadPaymentTerm,
          carrierBankAccountHolder: carrierBankAccountHolder?.slice(0, 160),
          carrierBankName: carrierBankName?.slice(0, 120),
          carrierIban: carrierIban?.slice(0, 40),
          templateVersion: activeTemplate.version,
          content: renderedText.slice(0, 29500),
          contentHtml: renderedHtml.slice(0, 39500),
          status: 'pending',
          customerTitle: customerTitle.slice(0, 175),
          customerTaxId: customerTaxId.slice(0, 115),
          customerAddress: customerAddress.slice(0, 390),
          customerContact: customerContact.slice(0, 195),
          carrierTitle: carrierTitle.slice(0, 175),
          carrierTaxId: carrierTaxId.slice(0, 115),
          carrierPlate: carrierPlate.slice(0, 55),
          carrierAddress: carrierAddress.slice(0, 390),
          carrierContact: carrierContact.slice(0, 195),
          pickupAddress: originText.slice(0, 390),
          deliveryAddress: destinationText.slice(0, 390),
          cargoType: cargoTypeText.slice(0, 115),
          weightKgText: weightText.slice(0, 55),
          targetDate: targetDateText.slice(0, 55),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    try {
      await batch.commit();
      await pushNotification(
        String(offer.carrierId),
        uid,
        'Teklifiniz Kabul Edildi · Hizmet Sözleşmesi Hazır!',
        `[${tripCode} / ${requestCode}] ${load.title} ihalesini kazandınız. Kişiselleştirilmiş Hizmet Sözleşmesi dijital onayınız için hazırlandı.`,
        `/sozlesmeler?contract=${encodeURIComponent(requestId)}`
      );
      return {
        ok: true,
        requestId,
        tripCode,
        requestCode,
        contractId: requestId,
        paymentStatus: 'pending_payment',
      } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `offers/${offerId}`, auth);
    }
  }

  // ---- SERVICE CONTRACT MASTER TEMPLATE ----
  if (pathname === '/api/contract-template' && method === 'GET') {
    const { db } = await requireSignedIn();
    const tpl = await loadActiveContractTemplate(db);
    return tpl as unknown as T;
  }

  if (pathname === '/api/contract-template' && method === 'PUT') {
    const { auth, db, user } = await requireSignedIn();
    const uid = user.uid;
    const [isAdmin, profile] = await Promise.all([checkIsAdmin(uid), getCurrentProfile(uid)]);
    if (!isAdmin) {
      throw new Error('Hizmet sözleşmesi ana şablonunu yalnızca sistem yöneticileri güncelleyebilir.');
    }
    const rawHtml = typeof body.contentHtml === 'string' ? body.contentHtml : '';
    const cleanHtml = sanitizeContractHtml(rawHtml);
    if (!cleanHtml || cleanHtml.length < 20) {
      throw new Error('Sözleşme şablon metni çok kısa.');
    }
    if (cleanHtml.length > 39500) {
      throw new Error('Sözleşme şablonu maksimum 39.500 karakter olabilir.');
    }
    const title = cleanString(body.title, 190) ?? 'Lojistik ve Taşıma Hizmet Sözleşmesi';
    const updatedByName =
      cleanString(profile?.fullName, 110) ??
      cleanString(user.displayName, 110) ??
      'Sistem Yöneticisi';

    const tplRef = doc(db, 'contract_templates', DEFAULT_CONTRACT_TEMPLATE_DOC_ID);
    const existingSnap = await getDoc(tplRef).catch(() => null);
    const nextVersion = existingSnap?.exists()
      ? Number(existingSnap.data().version ?? 1) + 1
      : 1;

    try {
      if (existingSnap?.exists()) {
        await updateDoc(tplRef, {
          title,
          contentHtml: cleanHtml,
          version: nextVersion,
          updatedBy: uid,
          updatedByName,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(tplRef, {
          templateId: DEFAULT_CONTRACT_TEMPLATE_DOC_ID,
          title,
          contentHtml: cleanHtml,
          version: nextVersion,
          updatedBy: uid,
          updatedByName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return {
        title,
        contentHtml: cleanHtml,
        version: nextVersion,
        updatedAt: new Date().toISOString(),
        updatedByName,
      } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `contract_templates/${DEFAULT_CONTRACT_TEMPLATE_DOC_ID}`, auth);
    }
  }

  // ---- CONTRACTS ----
  if (pathname === '/api/contracts' && method === 'GET') {
    const { db, user } = await requireSignedIn();
    const uid = user.uid;
    const [isAdmin, profile] = await Promise.all([checkIsAdmin(uid), getCurrentProfile(uid)]);
    const isCompanyDriver =
      !isAdmin &&
      isCompanyDriverProfile({
        role: (profile?.role as string | undefined) ?? null,
        companyId: (profile?.companyId as string | null) ?? null,
        linkedDriverId: (profile?.linkedDriverId as string | null) ?? null,
      });
    if (isCompanyDriver) {
      throw new Error('Taşıyıcı firmaya bağlı sürücüler onay bekleyen sözleşmeleri görüntüleyemez.');
    }
    const [contracts, loads, assignSnap] = await Promise.all([
      fetchAccessibleContracts(uid, isAdmin),
      fetchUserLoads(uid, user.email, isAdmin),
      isAdmin
        ? getDocs(collection(db, 'assignments')).catch(() => null)
        : getDocs(query(collection(db, 'assignments'), where('carrierId', '==', uid))).catch(() => null),
    ]);
    const loadMap = new Map(loads.map((l) => [l.id, l]));
    const assignByReq = new Map<string, DocumentData>();
    if (assignSnap) {
      for (const d of assignSnap.docs) {
        const ad = d.data();
        if (ad.requestId) assignByReq.set(String(ad.requestId), ad);
      }
    }
    const items = contracts
      .sort((a, b) => toIso(b.createdAt).localeCompare(toIso(a.createdAt)))
      .map((c) => {
        const reqId = String(c.requestId ?? '');
        const load = loadMap.get(reqId);
        const assign = assignByReq.get(reqId);
        const custApproved = Boolean(c.customerApprovedAt);
        const carrApproved = Boolean(c.carrierApprovedAt);
        const computedStatus = c.fullySignedAt || (custApproved && carrApproved)
          ? 'finalized'
          : custApproved || carrApproved
          ? 'waiting_counterparty'
          : String(c.status ?? 'pending');
        return {
          id: c.id,
          requestId: reqId,
          requestCode: resolveEntityCode(assign?.requestCode ?? load?.requestCode, 'TLP', reqId),
          tripCode: resolveEntityCode(assign?.tripCode ?? load?.tripCode, 'TRP', reqId),
          loadTitle: String(load?.title ?? 'Taşıma Sözleşmesi'),
          customerId: String(c.customerId ?? ''),
          carrierId: String(c.carrierId ?? ''),
          price: Number(c.price ?? 0),
          currency: normalizeCurrency(c.currency ?? load?.currency, 'TRY'),
          templateVersion: typeof c.templateVersion === 'number' ? c.templateVersion : 1,
          contentHtml: (c.contentHtml as string | null) ?? null,
          content: String(c.content ?? ''),
          status: computedStatus,
          partyDetails: mapContractPartyDetails(c, load, assign),
          driverName:
            (assign?.driverName as string | null) ??
            (load?.assignedDriverName as string | null) ??
            null,
          vehiclePlate:
            (c.carrierPlate as string | null) ??
            (assign?.vehiclePlate as string | null) ??
            (load?.assignedVehiclePlate as string | null) ??
            null,
          customerApprovedAt: toIsoOrNull(c.customerApprovedAt),
          customerApprovedBy: (c.customerApprovedBy as string | null) ?? null,
          customerApprovedIp: (c.customerApprovedIp as string | null) ?? null,
          carrierApprovedAt: toIsoOrNull(c.carrierApprovedAt),
          carrierApprovedBy: (c.carrierApprovedBy as string | null) ?? null,
          carrierApprovedIp: (c.carrierApprovedIp as string | null) ?? null,
          fullySignedAt: toIsoOrNull(c.fullySignedAt),
          documentHash: (c.documentHash as string | null) ?? null,
          pdfFileName: (c.pdfFileName as string | null) ?? null,
          createdAt: toIso(c.createdAt),
        };
      });
    return items as unknown as T;
  }

  const contractSignMatch = pathname.match(/^\/api\/contracts\/([^/]+)\/sign$/);
  if (contractSignMatch && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const contractId = decodeURIComponent(contractSignMatch[1]);
    const uid = user.uid;
    const [isAdmin, profile] = await Promise.all([checkIsAdmin(uid), getCurrentProfile(uid)]);
    const isCompanyDriver =
      !isAdmin &&
      isCompanyDriverProfile({
        role: (profile?.role as string | undefined) ?? null,
        companyId: (profile?.companyId as string | null) ?? null,
        linkedDriverId: (profile?.linkedDriverId as string | null) ?? null,
      });
    if (isCompanyDriver) {
      throw new Error('Taşıyıcı firmaya bağlı sürücüler sözleşme onaylayamaz.');
    }
    const contractRef = doc(db, 'contracts', contractId);
    const snap = await getDoc(contractRef);
    if (!snap.exists()) throw new Error('Sözleşme bulunamadı.');
    const c = snap.data();

    if (c.fullySignedAt) throw new Error('Bu sözleşme zaten çift taraflı olarak kesinleşti.');

    const clientIp = cleanString(body.clientIp, 110) ?? 'Doğrulanmış Dijital Oturum';
    const requestId = String(c.requestId ?? contractId);
    const loadSnap = await getDoc(doc(db, 'load_requests', requestId)).catch(() => null);
    const loadData = loadSnap?.exists() ? loadSnap.data() : null;
    const requestCode = resolveEntityCode(loadData?.requestCode, 'TLP', requestId);

    const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
    let bothApprovedNow = false;
    let counterpartyId = '';

    if (c.customerId === uid) {
      if (c.customerApprovedAt) throw new Error('Müşteri dijital onayı zaten kaydedildi.');
      updates.customerApprovedAt = serverTimestamp();
      updates.customerApprovedBy = uid;
      updates.customerApprovedIp = clientIp;
      counterpartyId = String(c.carrierId ?? '');
      bothApprovedNow = Boolean(c.carrierApprovedAt);
    } else if (c.carrierId === uid) {
      if (c.carrierApprovedAt) throw new Error('Taşıyıcı dijital onayı zaten kaydedildi.');
      updates.carrierApprovedAt = serverTimestamp();
      updates.carrierApprovedBy = uid;
      updates.carrierApprovedIp = clientIp;
      counterpartyId = String(c.customerId ?? '');
      bothApprovedNow = Boolean(c.customerApprovedAt);
    } else {
      throw new Error('Bu sözleşmeyi onaylama yetkiniz yok.');
    }

    let documentHash: string | null = null;
    let pdfFileName: string | null = null;

    if (bothApprovedNow) {
      updates.status = 'finalized';
      updates.fullySignedAt = serverTimestamp();
      const digestInput = [
        contractId,
        requestCode,
        String(c.customerId ?? ''),
        String(c.carrierId ?? ''),
        String(c.price ?? 0),
        String(c.content ?? ''),
        new Date().toISOString(),
      ].join('|');
      documentHash = await computeContractSha256(digestInput);
      pdfFileName = `Hizmet_Sozlesmesi_${requestCode.replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`;
      updates.documentHash = documentHash;
      updates.pdfFileName = pdfFileName;
    } else {
      updates.status = 'waiting_counterparty';
    }

    const batch = writeBatch(db);
    batch.update(contractRef, updates);

    if (bothApprovedNow && documentHash && pdfFileName) {
      batch.set(
        doc(db, 'load_requests', requestId, 'tender_files', 'hizmet-sozlesmesi'),
        omitUndefined({
          requestId,
          contractId,
          customerId: String(c.customerId ?? ''),
          carrierId: String(c.carrierId ?? ''),
          documentType: 'hizmet_sozlesmesi_pdf',
          title: `Kesinleşmiş Hizmet Sözleşmesi (${requestCode})`,
          fileName: pdfFileName,
          documentHash,
          templateVersion: typeof c.templateVersion === 'number' ? c.templateVersion : 1,
          finalizedAt: serverTimestamp(),
          createdBy: uid,
          createdAt: serverTimestamp(),
        })
      );
    }

    try {
      await batch.commit();

      if (bothApprovedNow) {
        const msgTitle = 'Hizmet Sözleşmesi Kesinleşti · PDF İhale Dosyasında';
        const msgBody = `[${requestCode}] numaralı ihale için Hizmet Sözleşmesi her iki tarafça dijital olarak onaylandı ve "${pdfFileName}" olarak İhale Dosyası belgelerine kaydedildi.`;
        await Promise.all([
          c.customerId
            ? pushNotification(String(c.customerId), uid, msgTitle, msgBody, `/sozlesmeler?contract=${encodeURIComponent(contractId)}`)
            : Promise.resolve(),
          c.carrierId
            ? pushNotification(String(c.carrierId), uid, msgTitle, msgBody, `/sozlesmeler?contract=${encodeURIComponent(contractId)}`)
            : Promise.resolve(),
        ]);
      } else if (counterpartyId) {
        await pushNotification(
          counterpartyId,
          uid,
          'Karşı Tarafın Onayı Bekleniyor · Hizmet Sözleşmesi',
          `[${requestCode}] numaralı ihalenin Hizmet Sözleşmesi karşı tarafça onaylandı. Kesinleşmesi için dijital onayınız bekleniyor.`,
          `/sozlesmeler?contract=${encodeURIComponent(contractId)}`
        );
      }

      return {
        ok: true,
        status: bothApprovedNow ? 'finalized' : 'waiting_counterparty',
        finalized: bothApprovedNow,
        documentHash,
        pdfFileName,
      } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `contracts/${contractId}`, auth);
    }
  }

  // ---- CARRIER FLEET & DRIVER ASSIGNMENTS ----
  if (pathname === '/api/carrier/fleet' && method === 'GET') {
    const { auth, db, user } = await requireSignedIn();
    const uid = user.uid;
    try {
      const isAdmin = await checkIsAdmin(uid);
      const [
        vehiclesSnap,
        driversSnap,
        jobsSnap,
        assignSnap,
        tripsSnap,
        liveLocs,
        contractsSnap,
        invoicesSnap,
      ] = await Promise.all([
        getDocs(query(collection(db, 'vehicles'), where('carrierId', '==', uid))),
        getDocs(query(collection(db, 'drivers'), where('carrierId', '==', uid))),
        getDocs(query(collection(db, 'load_requests'), where('assignedCarrierId', '==', uid))),
        getDocs(query(collection(db, 'assignments'), where('carrierId', '==', uid))),
        getDocs(query(collection(db, 'trips'), where('carrierId', '==', uid))).catch(() => null),
        fetchAccessibleLiveLocations(uid, isAdmin),
        getDocs(query(collection(db, 'contracts'), where('carrierId', '==', uid))).catch(() => null),
        getDocs(query(collection(db, 'invoices'), where('carrierId', '==', uid))).catch(() => null),
      ]);

      const jobTitleMap = new Map<string, string>();
      for (const d of jobsSnap.docs) {
        jobTitleMap.set(d.id, String(d.data().title ?? 'Taşıma Sözleşmesi'));
      }

      const carrierProfile = await getCurrentProfile(uid);
      const driverUserIds = Array.from(
        new Set(
          driversSnap.docs
            .map((d) => d.data().driverUserId)
            .filter((v): v is string => typeof v === 'string' && v.length > 0)
        )
      );
      const driverProfileEntries = await Promise.all(
        driverUserIds.map(async (duid) => {
          const snap = await getDoc(doc(db, 'users', duid)).catch(() => null);
          return [duid, snap?.exists() ? snap.data() : null] as const;
        })
      );
      const driverProfileMap = new Map(driverProfileEntries);

      return {
        vehicles: vehiclesSnap.docs.map((d) => {
          const vd = d.data();
          const vCode = resolveEntityCode(vd.vehicle_id ?? vd.vehicleCode, 'VEH', d.id);
          return {
            id: d.id,
            vehicleCode: vCode,
            plate: String(vd.plate_number ?? vd.plate ?? ''),
            brandModel: (vd.model as string | null) ?? (vd.brandModel as string | null) ?? null,
            vehicleType:
              (vd.vehicle_type as string | null) ?? (vd.vehicleType as string | null) ?? null,
            status: toVehicleStatus(vd.status as string | undefined),
            chassisNo: (vd.chassisNo as string | null) ?? null,
            trackerDeviceNo: (vd.trackerDeviceNo as string | null) ?? null,
            loadCapacityKg:
              typeof vd.loadCapacityKg === 'number' ? vd.loadCapacityKg : null,
          };
        }),
        drivers: driversSnap.docs.map((d) => {
          const dd = d.data();
          const linkedUser =
            typeof dd.driverUserId === 'string' ? driverProfileMap.get(dd.driverUserId) : null;
          const fallbackProfile =
            linkedUser ?? (dd.driverUserId === uid ? carrierProfile : null);
          const srcApproved = Boolean(
            dd.srcApproved ?? fallbackProfile?.srcApproved ?? fallbackProfile?.documentsVerified
          );
          const psikoteknikApproved = Boolean(
            dd.psikoteknikApproved ??
              fallbackProfile?.psikoteknikApproved ??
              fallbackProfile?.documentsVerified
          );
          return {
            id: d.id,
            driverCode: resolveEntityCode(dd.driverCode, 'DRV', d.id),
            fullName: String(dd.fullName ?? ''),
            phone: (dd.phone as string | null) ?? null,
            phoneNormalized: (dd.phoneNormalized as string | null) ?? null,
            pairedDeviceId: (dd.pairedDeviceId as string | null) ?? null,
            pairedAt: toIsoOrNull(dd.pairedAt),
            licenseNo: (dd.licenseNo as string | null) ?? null,
            driverEmail: (dd.driverEmail as string | null) ?? null,
            driverUserId: (dd.driverUserId as string | null) ?? null,
            licensePhotoUrl: (dd.licenseImageUri as string | null) ?? null,
            vehicleId: (dd.vehicleId as string | null) ?? null,
            srcApproved,
            psikoteknikApproved,
            documentsVerified: srcApproved && psikoteknikApproved,
          };
        }),
        jobs: jobsSnap.docs.map((d) => ({
          id: d.id,
          requestCode: resolveEntityCode(d.data().requestCode, 'TLP', d.id),
          tripCode: resolveEntityCode(d.data().tripCode, 'TRP', d.id),
          title: String(d.data().title ?? ''),
          pickupAddress: String(d.data().pickupAddress ?? ''),
          deliveryAddress: String(d.data().deliveryAddress ?? ''),
          vehicleType: (d.data().vehicleType as string | null) ?? null,
          weightKg: typeof d.data().weightKg === 'number' ? d.data().weightKg : null,
          paymentStatus: (d.data().paymentStatus as string | null) ?? null,
          status: String(d.data().status ?? 'assigned'),
          assignedVehiclePlate: (d.data().assignedVehiclePlate as string | null) ?? null,
          assignedDriverId: (d.data().assignedDriverId as string | null) ?? null,
          assignedDriverUserId: (d.data().assignedDriverUserId as string | null) ?? null,
          assignedDriverEmail: (d.data().assignedDriverEmail as string | null) ?? null,
          assignedDriverName: (d.data().assignedDriverName as string | null) ?? null,
        })),
        assignments: assignSnap.docs.map((d) => {
          const ad = d.data();
          const reqId = String(ad.requestId ?? d.id);
          return {
            id: d.id,
            assignmentCode: resolveEntityCode(ad.assignment_id, 'ASN', d.id),
            tripCode: resolveEntityCode(ad.tripCode, 'TRP', reqId),
            requestCode: resolveEntityCode(ad.requestCode, 'TLP', reqId),
            requestId: reqId,
            vehicleId: (ad.vehicleId as string | null) ?? null,
            vehicleCode: ad.vehicleId
              ? resolveEntityCode(ad.vehicleCode ?? ad.vehicle_id, 'VEH', String(ad.vehicleId))
              : null,
            vehiclePlate: (ad.vehiclePlate as string | null) ?? null,
            vehicleBrandModel: (ad.vehicleBrandModel as string | null) ?? null,
            driverId: (ad.driverId as string | null) ?? null,
            driverCode: ad.driverId
              ? resolveEntityCode(ad.driverCode ?? ad.driver_id, 'DRV', String(ad.driverId))
              : null,
            driverUserId: (ad.driverUserId as string | null) ?? null,
            driverEmail: (ad.driverEmail as string | null) ?? null,
            driverName: (ad.driverName as string | null) ?? null,
            pickupAddress: (ad.pickupAddress as string | null) ?? null,
            deliveryAddress: (ad.deliveryAddress as string | null) ?? null,
            weightKg: typeof ad.weightKg === 'number' ? ad.weightKg : null,
            status: (ad.status as string | null) ?? null,
            bridgeStatus: toAssignmentBridgeStatus(ad.status as string | undefined),
            assignedAt: toIsoOrNull(ad.assigned_at ?? ad.createdAt),
            notes: (ad.notes as string | null) ?? null,
          };
        }),
        trips: (tripsSnap?.docs ?? []).map((d) => {
          const td = d.data();
          const reqId = String(td.requestId ?? d.id);
          return {
            id: d.id,
            tripId: resolveEntityCode(td.trip_id, 'TRP', reqId),
            assignmentId: String(td.assignment_id ?? reqId),
            requestId: reqId,
            requestCode: resolveEntityCode(td.requestCode, 'TLP', reqId),
            vehicleId: (td.vehicle_id as string | null) ?? null,
            driverId: (td.driver_id as string | null) ?? null,
            origin: String(td.origin ?? ''),
            destination: String(td.destination ?? ''),
            cargoDetails: String(td.cargo_details ?? ''),
            status: String(td.status ?? 'bekliyor'),
            createdAt: toIso(td.createdAt),
            updatedAt: toIso(td.updatedAt),
          };
        }),
        liveLocations: liveLocs.map((loc) => ({
          id: loc.id,
          carrierId: String(loc.carrierId ?? ''),
          driverUserId: (loc.driverUserId as string | null) ?? null,
          driverName: (loc.driverName as string | null) ?? null,
          activeRequestId: (loc.activeRequestId as string | null) ?? null,
          latitude: Number(loc.latitude ?? 0),
          longitude: Number(loc.longitude ?? 0),
          speedKmh: typeof loc.speedKmh === 'number' ? loc.speedKmh : null,
          updatedAt: toIso(loc.updatedAt),
        })),
        contracts: (contractsSnap?.docs ?? [])
          .map((d) => {
            const c = d.data();
            const reqId = String(c.requestId ?? '');
            return {
              id: d.id,
              requestId: reqId,
              requestCode: resolveEntityCode(undefined, 'TLP', reqId),
              loadTitle: jobTitleMap.get(reqId) ?? 'Taşıma Sözleşmesi',
              price: Number(c.price ?? 0),
              customerApprovedAt: toIsoOrNull(c.customerApprovedAt),
              carrierApprovedAt: toIsoOrNull(c.carrierApprovedAt),
              fullySignedAt: toIsoOrNull(c.fullySignedAt),
              createdAt: toIso(c.createdAt),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        invoices: (invoicesSnap?.docs ?? []).map((d) => ({
          id: d.id,
          requestId: (d.data().requestId as string | null) ?? null,
          amount: Number(d.data().amount ?? 0),
          issuedAt: toIso(d.data().issuedAt ?? d.data().createdAt),
        })),
      } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'vehicles|drivers|assignments|trips', auth);
    }
  }

  if (pathname === '/api/carrier/vehicles' && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const plate = cleanString(body.plate ?? body.plate_number, 30)?.toUpperCase();
    if (!plate || plate.length < 2) throw new Error('Plaka en az 2 karakter olmalıdır.');
    const cap = Number(body.loadCapacityKg);
    const ref = doc(collection(db, 'vehicles'));
    const vehicleCode = generateEntityCode('VEH', ref.id);
    const model = cleanString(body.brandModel ?? body.model, 100);
    const vehicleType = cleanString(body.vehicleType ?? body.vehicle_type, 50);
    const chassisNo = cleanString(body.chassisNo, 64)?.toUpperCase();
    const trackerDeviceNo = cleanString(body.trackerDeviceNo, 64)?.toUpperCase();
    const status = toVehicleStatus(body.status as string | undefined);
    try {
      await setDoc(
        ref,
        omitUndefined({
          carrierId: user.uid,
          vehicle_id: vehicleCode,
          vehicleCode,
          plate,
          plate_number: plate,
          model,
          brandModel: model,
          vehicle_type: vehicleType,
          status,
          chassisNo,
          trackerDeviceNo,
          loadCapacityKg: Number.isFinite(cap) && cap >= 0 ? cap : undefined,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      return { id: ref.id, vehicleCode, status } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `vehicles/${ref.id}`, auth);
    }
  }

  const vehicleItemMatch = pathname.match(/^\/api\/carrier\/vehicles\/([^/]+)$/);
  if (vehicleItemMatch && method === 'PATCH') {
    const { auth, db } = await requireSignedIn();
    const id = decodeURIComponent(vehicleItemMatch[1]);
    const updates: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (body.plate !== undefined || body.plate_number !== undefined) {
      const nextPlate = cleanString(body.plate ?? body.plate_number, 30)?.toUpperCase();
      if (!nextPlate || nextPlate.length < 2) throw new Error('Plaka en az 2 karakter olmalıdır.');
      updates.plate = nextPlate;
      updates.plate_number = nextPlate;
    }
    if (body.brandModel !== undefined || body.model !== undefined) {
      const nextModel = cleanString(body.brandModel ?? body.model, 100);
      updates.brandModel = nextModel ?? deleteField();
      updates.model = nextModel ?? deleteField();
    }
    if (body.status !== undefined) {
      updates.status = toVehicleStatus(body.status as string | undefined);
    }
    if (body.chassisNo !== undefined) {
      updates.chassisNo = cleanString(body.chassisNo, 64)?.toUpperCase() ?? deleteField();
    }
    if (body.trackerDeviceNo !== undefined) {
      updates.trackerDeviceNo = cleanString(body.trackerDeviceNo, 64)?.toUpperCase() ?? deleteField();
    }
    if (body.loadCapacityKg !== undefined) {
      const cap = Number(body.loadCapacityKg);
      updates.loadCapacityKg = Number.isFinite(cap) && cap >= 0 ? cap : deleteField();
    }
    try {
      await updateDoc(doc(db, 'vehicles', id), updates);
      return { ok: true } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `vehicles/${id}`, auth);
    }
  }

  if (vehicleItemMatch && method === 'DELETE') {
    const { auth, db } = await requireSignedIn();
    const id = decodeURIComponent(vehicleItemMatch[1]);
    try {
      await deleteDoc(doc(db, 'vehicles', id));
      return { ok: true } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `vehicles/${id}`, auth);
    }
  }

  if (pathname === '/api/carrier/drivers' && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const fullName = cleanString(body.fullName, 120);
    if (!fullName || fullName.length < 2) throw new Error('Sürücü adı en az 2 karakter olmalıdır.');
    const rawPhoto = typeof body.licensePhotoUrl === 'string' ? body.licensePhotoUrl.trim() : '';
    const licenseImageUri = rawPhoto && rawPhoto.length <= 1000 ? rawPhoto : undefined;
    const rawEmail = cleanString(body.driverEmail, 200)?.toLowerCase();
    const rawPhone = cleanString(body.phone, 40);
    const phoneNormalized = normalizePhoneE164(rawPhone) ?? undefined;

    const ref = doc(collection(db, 'drivers'));
    const driverCode = generateEntityCode('DRV', ref.id);
    try {
      await setDoc(
        ref,
        omitUndefined({
          carrierId: user.uid,
          driverCode,
          vehicleId: cleanString(body.vehicleId, 128),
          driverEmail: rawEmail,
          fullName,
          phone: rawPhone,
          phoneNormalized,
          licenseNo: cleanString(body.licenseNo, 50),
          licenseImageUri,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      return { id: ref.id, driverCode } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `drivers/${ref.id}`, auth);
    }
  }

  const driverDeleteMatch = pathname.match(/^\/api\/carrier\/drivers\/([^/]+)$/);
  if (driverDeleteMatch && method === 'DELETE') {
    const { auth, db } = await requireSignedIn();
    const id = decodeURIComponent(driverDeleteMatch[1]);
    try {
      await deleteDoc(doc(db, 'drivers', id));
      return { ok: true } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `drivers/${id}`, auth);
    }
  }

  if (pathname === '/api/carrier/assignments' && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const uid = user.uid;
    const requestId = cleanString(body.requestId, 128);
    if (!requestId) throw new Error('İlan kimliği zorunludur.');

    const vehicleId = cleanString(body.vehicleId, 128);
    const driverId = cleanString(body.driverId, 128);
    const [loadSnap, vehicleSnap, driverSnap, profile] = await Promise.all([
      getDoc(doc(db, 'load_requests', requestId)),
      vehicleId ? getDoc(doc(db, 'vehicles', vehicleId)) : Promise.resolve(null),
      driverId ? getDoc(doc(db, 'drivers', driverId)) : Promise.resolve(null),
      getCurrentProfile(uid),
    ]);
    if (!loadSnap.exists()) throw new Error('İlan bulunamadı.');
    const load = loadSnap.data();
    const vehicle = vehicleSnap?.exists() ? vehicleSnap.data() : null;
    const driver = driverSnap?.exists() ? driverSnap.data() : null;
    const isAdmin = await checkIsAdmin(uid);

    // Enforce Driver SRC/Psikoteknik approval & Vehicle Type/Capacity compatibility
    if (!isAdmin) {
      let driverUserDoc: DocumentData | null = null;
      if (driver && typeof driver.driverUserId === 'string' && driver.driverUserId) {
        const duSnap = await getDoc(doc(db, 'users', driver.driverUserId)).catch(() => null);
        driverUserDoc = duSnap?.exists() ? duSnap.data() : null;
      }
      const compliance = evaluateFleetAssignmentCompliance({
        driver: driver
          ? {
              fullName: cleanString(driver.fullName, 120),
              srcApproved: Boolean(
                driver.srcApproved ?? driverUserDoc?.srcApproved ?? driverUserDoc?.documentsVerified
              ),
              psikoteknikApproved: Boolean(
                driver.psikoteknikApproved ??
                  driverUserDoc?.psikoteknikApproved ??
                  driverUserDoc?.documentsVerified
              ),
              documentsVerified: Boolean(driverUserDoc?.documentsVerified),
            }
          : null,
        vehicle: vehicle
          ? {
              plate: cleanString(vehicle.plate_number ?? vehicle.plate, 30),
              vehicleType: cleanString(vehicle.vehicle_type ?? vehicle.vehicleType, 50),
              brandModel: cleanString(vehicle.model ?? vehicle.brandModel, 100),
              loadCapacityKg:
                typeof vehicle.loadCapacityKg === 'number' ? vehicle.loadCapacityKg : null,
            }
          : null,
        load: {
          vehicleType: cleanString(load.vehicleType, 50),
          weightKg: typeof load.weightKg === 'number' ? load.weightKg : null,
        },
      });
      if (!compliance.allowed) {
        throw new Error(
          compliance.driverError ||
            compliance.vehicleError ||
            'Seçilen sürücü veya araç bu yük için uygun değil.'
        );
      }
    }

    const assignRef = doc(db, 'assignments', requestId);
    const tripRef = doc(db, 'trips', requestId);
    const [existingAssign, existingTrip] = await Promise.all([
      getDoc(assignRef).catch(() => null),
      getDoc(tripRef).catch(() => null),
    ]);
    const prevVehicleId = existingAssign?.exists()
      ? (existingAssign.data().vehicleId as string | undefined) ?? null
      : null;

    const assignmentCode = resolveEntityCode(existingAssign?.data()?.assignment_id, 'ASN', requestId);
    const requestCode = resolveEntityCode(load.requestCode, 'TLP', requestId);
    const tripCode = resolveEntityCode(
      existingTrip?.data()?.trip_id ?? existingAssign?.data()?.tripCode ?? load.tripCode,
      'TRP',
      requestId
    );
    const vehicleCode = vehicleId
      ? resolveEntityCode(vehicle?.vehicle_id ?? vehicle?.vehicleCode, 'VEH', vehicleId)
      : undefined;
    const driverCode = driverId
      ? resolveEntityCode(driver?.driverCode, 'DRV', driverId)
      : undefined;
    const driverPhoneNormalized =
      cleanString(driver?.phoneNormalized, 40) ??
      normalizePhoneE164(cleanString(driver?.phone, 40)) ??
      undefined;

    const originText = cleanString(load.pickupAddress, 300) ?? 'Alış Noktası';
    const destinationText = cleanString(load.deliveryAddress, 300) ?? 'Teslim Noktası';
    const cargoDetailsText = buildCargoDetails({
      requestCode,
      title: cleanString(load.title, 200),
      vehicleType: cleanString(load.vehicleType, 50),
      weightKg: typeof load.weightKg === 'number' ? load.weightKg : null,
      description: cleanString(load.description, 500),
    });
    const bridgeStatus =
      load.status === 'completed'
        ? 'tamamlandı'
        : load.status === 'in_transit'
        ? 'aktif'
        : 'bekliyor';

    const batch = writeBatch(db);

    const assignData = omitUndefined({
      assignment_id: assignmentCode,
      vehicle_id: vehicleCode ?? vehicleId,
      driver_id: driverCode ?? driverId,
      assigned_at: serverTimestamp(),
      tripCode,
      requestCode,
      requestId,
      carrierId: uid,
      carrierName: cleanString(profile?.fullName, 120) ?? cleanString(user.displayName, 120),
      customerId: cleanString(load.customerId, 128),
      customerName: cleanString(load.customerName, 120),
      vehicleId,
      vehicleCode,
      vehiclePlate: cleanString(vehicle?.plate_number ?? vehicle?.plate, 30),
      vehicleBrandModel: cleanString(vehicle?.model ?? vehicle?.brandModel, 100),
      vehicleCapacityKg:
        typeof vehicle?.loadCapacityKg === 'number' ? vehicle.loadCapacityKg : undefined,
      driverId,
      driverCode,
      driverUserId: cleanString(driver?.driverUserId, 128),
      driverEmail: cleanString(driver?.driverEmail, 200)?.toLowerCase(),
      driverPhoneNormalized,
      driverName: cleanString(driver?.fullName, 120),
      driverPhone: cleanString(driver?.phone, 40),
      loadTitle: cleanString(load.title, 200),
      pickupAddress: originText,
      deliveryAddress: destinationText,
      weightKg: typeof load.weightKg === 'number' ? load.weightKg : undefined,
      vehicleType: cleanString(load.vehicleType, 50),
      status: bridgeStatus,
      autoAssigned: false,
      notes: cleanString(body.notes, 500),
      updatedAt: serverTimestamp(),
    });

    if (existingAssign?.exists()) {
      const { requestId: _reqId, carrierId: _carId, ...assignUpdateData } = assignData;
      batch.update(assignRef, assignUpdateData);
    } else {
      batch.set(assignRef, { ...assignData, createdAt: serverTimestamp() });
    }

    if (existingTrip?.exists()) {
      batch.update(tripRef, {
        assignment_id: requestId,
        vehicle_id: (vehicleCode ?? vehicleId) ?? deleteField(),
        driver_id: (driverCode ?? driverId) ?? deleteField(),
        driverUserId: cleanString(driver?.driverUserId, 128) ?? deleteField(),
        driverEmail: cleanString(driver?.driverEmail, 200)?.toLowerCase() ?? deleteField(),
        driverPhoneNormalized: driverPhoneNormalized ?? deleteField(),
        origin: originText,
        destination: destinationText,
        cargo_details: cargoDetailsText,
        status: bridgeStatus,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(
        tripRef,
        omitUndefined({
          trip_id: tripCode,
          assignment_id: requestId,
          requestId,
          requestCode,
          carrierId: uid,
          customerId: cleanString(load.customerId, 128),
          vehicle_id: vehicleCode ?? vehicleId,
          driver_id: driverCode ?? driverId,
          driverUserId: cleanString(driver?.driverUserId, 128),
          driverEmail: cleanString(driver?.driverEmail, 200)?.toLowerCase(),
          driverPhoneNormalized,
          origin: originText,
          destination: destinationText,
          cargo_details: cargoDetailsText,
          status: bridgeStatus,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    if (vehicleId && vehicle?.carrierId === uid) {
      batch.update(doc(db, 'vehicles', vehicleId), {
        status: load.status === 'completed' || load.status === 'cancelled' ? 'boşta' : 'seferde',
        updatedAt: serverTimestamp(),
      });
    }
    if (prevVehicleId && prevVehicleId !== vehicleId) {
      const prevSnap = await getDoc(doc(db, 'vehicles', prevVehicleId)).catch(() => null);
      if (prevSnap?.exists() && prevSnap.data().carrierId === uid) {
        batch.update(doc(db, 'vehicles', prevVehicleId), {
          status: 'boşta',
          updatedAt: serverTimestamp(),
        });
      }
    }

    batch.update(doc(db, 'load_requests', requestId), {
      tripCode,
      assignedVehicleId: vehicleId ?? deleteField(),
      assignedVehicleCode: vehicleCode ?? deleteField(),
      assignedVehiclePlate: cleanString(vehicle?.plate_number ?? vehicle?.plate, 30) ?? deleteField(),
      assignedVehicleBrandModel: cleanString(vehicle?.model ?? vehicle?.brandModel, 100) ?? deleteField(),
      assignedDriverId: driverId ?? deleteField(),
      assignedDriverCode: driverCode ?? deleteField(),
      assignedDriverUserId: cleanString(driver?.driverUserId, 128) ?? deleteField(),
      assignedDriverEmail: cleanString(driver?.driverEmail, 200)?.toLowerCase() ?? deleteField(),
      assignedDriverPhoneNormalized: driverPhoneNormalized ?? deleteField(),
      assignedDriverName: cleanString(driver?.fullName, 120) ?? deleteField(),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      return { id: requestId, assignmentCode, tripCode, requestCode } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `assignments/${requestId}`, auth);
    }
  }

  // ---- ROLE-BASED DISPATCH BOARD (ADMIN & CARRIER) ----
  if (pathname === '/api/dispatch/board' && method === 'GET') {
    const { auth, db, user } = await requireSignedIn();
    const uid = user.uid;
    const [isAdmin, profile] = await Promise.all([checkIsAdmin(uid), getCurrentProfile(uid)]);
    const role = (profile?.role as AppRole | undefined) ?? 'musteri';
    if (!isAdmin && role !== 'tasiyici') {
      throw new Error('Sevk ve araç atama ekranı yalnızca yönetici ve taşıyıcılar içindir.');
    }

    try {
      const [vehSnap, drvSnap, assignSnap, usersSnap, liveLocs] = await Promise.all([
        isAdmin
          ? getDocs(collection(db, 'vehicles'))
          : getDocs(query(collection(db, 'vehicles'), where('carrierId', '==', uid))),
        isAdmin
          ? getDocs(collection(db, 'drivers'))
          : getDocs(query(collection(db, 'drivers'), where('carrierId', '==', uid))),
        isAdmin
          ? getDocs(collection(db, 'assignments'))
          : getDocs(query(collection(db, 'assignments'), where('carrierId', '==', uid))),
        isAdmin ? getDocs(collection(db, 'users')).catch(() => null) : Promise.resolve(null),
        fetchAccessibleLiveLocations(uid, isAdmin),
      ]);

      const rawAssignments = assignSnap.docs
        .map((d): FirestoreRecord => ({ id: d.id, ...d.data() }))
        .sort((a, b) => toIso(b.updatedAt ?? b.createdAt).localeCompare(toIso(a.updatedAt ?? a.createdAt)));

      const busyVehicleIds = new Set<string>();
      const busyDriverKeys = new Set<string>();

      for (const a of rawAssignments) {
        const rawStatus = String(a.status ?? 'bekliyor').toLowerCase();
        if (rawStatus === 'rejected' || rawStatus === 'tamamlandı' || rawStatus === 'tamamlandi' || rawStatus === 'completed') {
          continue;
        }
        const bridge = toAssignmentBridgeStatus(rawStatus);
        if (bridge === 'bekliyor' || bridge === 'aktif') {
          if (a.vehicleId) busyVehicleIds.add(String(a.vehicleId));
          if (a.vehicle_id) busyVehicleIds.add(String(a.vehicle_id));
          if (a.driverId) busyDriverKeys.add(String(a.driverId));
          if (a.driverUserId) busyDriverKeys.add(String(a.driverUserId));
          if (a.driver_id) busyDriverKeys.add(String(a.driver_id));
        }
      }

      const allVehicles = vehSnap.docs
        .map((d) => {
          const v = d.data();
          const vehicleCode = resolveEntityCode(v.vehicle_id ?? v.vehicleCode, 'VEH', d.id);
          const storedStatus = toVehicleStatus(v.status as string | undefined);
          const hasPendingOrActiveAssign = busyVehicleIds.has(d.id) || busyVehicleIds.has(vehicleCode);
          const effectiveStatus = storedStatus === 'seferde' ? 'seferde' : 'boşta';
          const isIdle = effectiveStatus === 'boşta' && !hasPendingOrActiveAssign;
          return {
            id: d.id,
            carrierId: String(v.carrierId ?? ''),
            vehicleCode,
            plate: String(v.plate_number ?? v.plate ?? ''),
            brandModel: (v.model as string | null) ?? (v.brandModel as string | null) ?? null,
            status: effectiveStatus,
            isIdle,
            hasPendingAssignment: hasPendingOrActiveAssign && effectiveStatus === 'boşta',
            loadCapacityKg: typeof v.loadCapacityKg === 'number' ? v.loadCapacityKg : null,
            trackerDeviceNo: (v.trackerDeviceNo as string | null) ?? null,
          };
        })
        .sort((a, b) => a.plate.localeCompare(b.plate, 'tr'));

      const userAccountsByUid = new Map<string, FirestoreRecord>();
      const userAccountsByEmail = new Map<string, FirestoreRecord>();
      const userAccountsByPhone = new Map<string, FirestoreRecord>();
      const driverUserAccounts: FirestoreRecord[] = [];

      if (usersSnap) {
        for (const d of usersSnap.docs) {
          const ud: FirestoreRecord = { id: d.id, ...d.data() };
          userAccountsByUid.set(d.id, ud);
          const em = typeof ud.email === 'string' ? ud.email.trim().toLowerCase() : '';
          if (em) userAccountsByEmail.set(em, ud);
          const ph = normalizePhoneE164(
            (ud.phoneNormalized as string | null) ?? (ud.phone as string | null) ?? null
          );
          if (ph) userAccountsByPhone.set(ph, ud);
          if (isDriverRole(ud.role as string | undefined)) {
            driverUserAccounts.push(ud);
          }
        }
      }

      const seenDriverUserIds = new Set<string>();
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
      }> = [];

      for (const d of drvSnap.docs) {
        const drv = d.data();
        const drvEmail = typeof drv.driverEmail === 'string' ? drv.driverEmail.trim().toLowerCase() : '';
        const drvPhoneNorm = normalizePhoneE164(
          (drv.phoneNormalized as string | null) ?? (drv.phone as string | null) ?? null
        );
        const matchedUser =
          (drv.driverUserId ? userAccountsByUid.get(String(drv.driverUserId)) : undefined) ??
          (drvEmail ? userAccountsByEmail.get(drvEmail) : undefined) ??
          (drvPhoneNorm ? userAccountsByPhone.get(drvPhoneNorm) : undefined);

        const resolvedUserId = (drv.driverUserId as string | null) ?? matchedUser?.id ?? null;
        if (resolvedUserId) seenDriverUserIds.add(resolvedUserId);

        const driverCode = resolveEntityCode(drv.driverCode ?? matchedUser?.driverCode, 'DRV', d.id);
        const isBusy =
          busyDriverKeys.has(d.id) ||
          busyDriverKeys.has(driverCode) ||
          Boolean(resolvedUserId && busyDriverKeys.has(resolvedUserId));

        allDrivers.push({
          id: resolvedUserId ?? d.id,
          driverRecordId: d.id,
          driverUserId: resolvedUserId,
          driverCode,
          fullName: String(drv.fullName ?? matchedUser?.fullName ?? 'Sürücü'),
          phone: (drv.phone as string | null) ?? (matchedUser?.phone as string | null) ?? null,
          email: (drv.driverEmail as string | null) ?? (matchedUser?.email as string | null) ?? null,
          carrierId: (drv.carrierId as string | null) ?? null,
          pairedDeviceId:
            (drv.pairedDeviceId as string | null) ??
            (matchedUser?.pairedDeviceId as string | null) ??
            null,
          source: 'fleet',
          isBusy,
        });
      }

      for (const u of driverUserAccounts) {
        if (seenDriverUserIds.has(u.id)) continue;
        const driverCode = resolveEntityCode(u.driverCode, 'DRV', u.id);
        const isBusy = busyDriverKeys.has(u.id) || busyDriverKeys.has(driverCode);
        allDrivers.push({
          id: u.id,
          driverRecordId: null,
          driverUserId: u.id,
          driverCode,
          fullName: String(u.fullName ?? u.name ?? u.email ?? 'Sürücü'),
          phone: (u.phone as string | null) ?? null,
          email: (u.email as string | null) ?? null,
          carrierId: null,
          pairedDeviceId: (u.pairedDeviceId as string | null) ?? null,
          source: 'user_account',
          isBusy,
        });
      }

      allDrivers.sort((a, b) => a.fullName.localeCompare(b.fullName, 'tr'));

      const formattedAssignments = rawAssignments.map((a) => {
        const rawStatus = String(a.status ?? 'bekliyor');
        const bridgeStatus =
          rawStatus === 'rejected' ? 'rejected' : toAssignmentBridgeStatus(rawStatus);
        const matchedLoc = liveLocs.find(
          (loc) =>
            (a.driverUserId && (loc.driverUserId === a.driverUserId || loc.id === a.driverUserId)) ||
            (a.driver_id && (loc.driverUserId === a.driver_id || loc.id === a.driver_id)) ||
            (a.vehiclePlate && loc.vehiclePlate === a.vehiclePlate)
        );
        return {
          id: a.id,
          assignmentCode: resolveEntityCode(a.assignment_id, 'ASN', a.id),
          requestId: (a.requestId as string | null) ?? null,
          vehicleId: (a.vehicleId as string | null) ?? null,
          vehicleCode: a.vehicleId
            ? resolveEntityCode(a.vehicleCode ?? a.vehicle_id, 'VEH', String(a.vehicleId))
            : (a.vehicle_id as string | null) ?? null,
          vehiclePlate: (a.vehiclePlate as string | null) ?? null,
          vehicleBrandModel: (a.vehicleBrandModel as string | null) ?? null,
          driverId: (a.driverId as string | null) ?? null,
          driverUserId: (a.driverUserId as string | null) ?? null,
          driver_id: (a.driver_id as string | null) ?? null,
          driverCode: resolveEntityCode(
            a.driverCode,
            'DRV',
            String(a.driverId ?? a.driverUserId ?? a.driver_id ?? a.id)
          ),
          driverName: (a.driverName as string | null) ?? null,
          driverPhone: (a.driverPhone as string | null) ?? null,
          status: rawStatus,
          bridgeStatus,
          assignedAt: toIsoOrNull(a.assigned_at ?? a.createdAt),
          acceptedAt: toIsoOrNull(a.acceptedAt),
          loadTitle: (a.loadTitle as string | null) ?? null,
          notes: (a.notes as string | null) ?? null,
          liveLocation: matchedLoc
            ? {
                latitude: Number(matchedLoc.latitude ?? 0),
                longitude: Number(matchedLoc.longitude ?? 0),
                speedKmh: typeof matchedLoc.speedKmh === 'number' ? matchedLoc.speedKmh : null,
                updatedAt: toIso(matchedLoc.updatedAt),
              }
            : null,
        };
      });

      return {
        idleVehicles: allVehicles.filter((v) => v.isIdle),
        allVehicles,
        availableDrivers: allDrivers.filter((d) => !d.isBusy),
        allDrivers,
        assignments: formattedAssignments,
      } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'vehicles|drivers|assignments', auth);
    }
  }

  if (pathname === '/api/dispatch/assign' && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const uid = user.uid;
    const [isAdmin, profile] = await Promise.all([checkIsAdmin(uid), getCurrentProfile(uid)]);
    const role = (profile?.role as AppRole | undefined) ?? 'musteri';
    if (!isAdmin && role !== 'tasiyici') {
      throw new Error('Araç-sürücü ataması yalnızca yönetici ve taşıyıcılar tarafından yapılabilir.');
    }

    const vehicleId = cleanString(body.vehicleId, 128);
    const driverRecordId = cleanString(body.driverRecordId ?? body.driverId, 128);
    const requestedDriverUserId = cleanString(body.driverUserId, 128);
    if (!vehicleId) throw new Error('Lütfen boşta olan bir araç seçin.');
    if (!driverRecordId && !requestedDriverUserId) {
      throw new Error('Lütfen müsait bir sürücü seçin.');
    }

    const vehSnap = await getDoc(doc(db, 'vehicles', vehicleId));
    if (!vehSnap.exists()) throw new Error('Seçilen araç bulunamadı.');
    const veh = vehSnap.data();
    if (!isAdmin && String(veh.carrierId) !== uid) {
      throw new Error('Bu araca atama yapma yetkiniz yok.');
    }
    if (toVehicleStatus(veh.status as string | undefined) !== 'boşta') {
      throw new Error('Seçilen araç şu anda seferde görünüyor. Lütfen boşta olan bir araç seçin.');
    }

    const [drvSnap, drvUserSnap] = await Promise.all([
      driverRecordId ? getDoc(doc(db, 'drivers', driverRecordId)).catch(() => null) : Promise.resolve(null),
      requestedDriverUserId
        ? getDoc(doc(db, 'users', requestedDriverUserId)).catch(() => null)
        : driverRecordId
        ? getDoc(doc(db, 'users', driverRecordId)).catch(() => null)
        : Promise.resolve(null),
    ]);

    const drvData = drvSnap?.exists() ? drvSnap.data() : null;
    const drvUserData = drvUserSnap?.exists() ? drvUserSnap.data() : null;

    const resolvedDriverUserId =
      requestedDriverUserId ??
      (drvData?.driverUserId ? String(drvData.driverUserId) : null) ??
      (drvUserSnap?.exists() ? drvUserSnap.id : null);

    const vehicleCode = resolveEntityCode(veh.vehicle_id ?? veh.vehicleCode, 'VEH', vehicleId);
    const vehiclePlate = String(veh.plate_number ?? veh.plate ?? '');
    const vehicleBrandModel = cleanString(veh.model ?? veh.brandModel, 100);
    const driverCode = resolveEntityCode(
      drvData?.driverCode ?? drvUserData?.driverCode,
      'DRV',
      drvSnap?.exists() ? drvSnap.id : resolvedDriverUserId ?? driverRecordId ?? vehicleId
    );
    const driverName =
      cleanString(drvData?.fullName ?? drvUserData?.fullName ?? drvUserData?.name, 120) ?? 'Sürücü';
    const driverPhone = cleanString(drvData?.phone ?? drvUserData?.phone, 40);
    const driverEmail = cleanString(
      drvData?.driverEmail ?? drvUserData?.email,
      200
    )?.toLowerCase();
    const driverPhoneNormalized =
      normalizePhoneE164(
        (drvData?.phoneNormalized as string | null) ??
          (drvUserData?.phoneNormalized as string | null) ??
          driverPhone ??
          null
      ) ?? undefined;

    const assignRef = doc(collection(db, 'assignments'));
    const assignmentCode = generateEntityCode('ASN', assignRef.id);
    const carrierName =
      cleanString(profile?.companyName ?? profile?.fullName ?? user.displayName, 120) ?? 'Yönetici';

    const payload = omitUndefined({
      assignment_id: assignmentCode,
      vehicle_id: vehicleCode,
      driver_id: resolvedDriverUserId ?? driverCode,
      assigned_at: serverTimestamp(),
      carrierId: String(veh.carrierId ?? uid),
      carrierName,
      vehicleId,
      vehicleCode,
      vehiclePlate,
      vehicleBrandModel,
      vehicleCapacityKg: typeof veh.loadCapacityKg === 'number' ? veh.loadCapacityKg : undefined,
      driverId: drvSnap?.exists() ? drvSnap.id : undefined,
      driverCode,
      driverUserId: resolvedDriverUserId ?? undefined,
      driverEmail,
      driverPhoneNormalized,
      driverName,
      driverPhone,
      status: 'bekliyor',
      autoAssigned: false,
      notes: cleanString(body.notes, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await setDoc(assignRef, payload);
      if (resolvedDriverUserId) {
        await pushNotification(
          resolvedDriverUserId,
          uid,
          `${vehiclePlate} plakalı araca atandınız`,
          `Yönetici sizi ${vehiclePlate}${vehicleBrandModel ? ` (${vehicleBrandModel})` : ''} aracına atadı. Onayla / Başla diyerek görevi başlatabilirsiniz.`,
          '/panel'
        );
      }
      return {
        ok: true,
        id: assignRef.id,
        assignmentCode,
        vehiclePlate,
        driverName,
        status: 'bekliyor',
      } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `assignments/${assignRef.id}`, auth);
    }
  }

  if (pathname === '/api/driver/assignments' && method === 'GET') {
    const { db, user } = await requireSignedIn();
    const uid = user.uid;
    const profile = await getCurrentProfile(uid);
    const cleanEmail = user.email?.trim().toLowerCase();
    const cleanPhoneNorm = normalizePhoneE164(
      user.phoneNumber ?? (profile?.phone as string | null) ?? null
    );
    const assignQueries = [
      getDocs(query(collection(db, 'assignments'), where('driver_id', '==', uid))),
      getDocs(query(collection(db, 'assignments'), where('driverUserId', '==', uid))),
    ];
    const tripQueries = [
      getDocs(query(collection(db, 'trips'), where('driver_id', '==', uid))),
      getDocs(query(collection(db, 'trips'), where('driverUserId', '==', uid))),
    ];
    if (cleanEmail) {
      assignQueries.push(
        getDocs(query(collection(db, 'assignments'), where('driverEmail', '==', cleanEmail)))
      );
      tripQueries.push(
        getDocs(query(collection(db, 'trips'), where('driverEmail', '==', cleanEmail)))
      );
    }
    if (cleanPhoneNorm) {
      assignQueries.push(
        getDocs(
          query(
            collection(db, 'assignments'),
            where('driverPhoneNormalized', '==', cleanPhoneNorm)
          )
        )
      );
      tripQueries.push(
        getDocs(
          query(
            collection(db, 'trips'),
            where('driverPhoneNormalized', '==', cleanPhoneNorm)
          )
        )
      );
    }
    const [results, tripResults] = await Promise.all([
      Promise.allSettled(assignQueries),
      Promise.allSettled(tripQueries),
    ]);
    const all: Array<{ id: string } & DocumentData> = [];
    for (const res of results) {
      if (res.status === 'fulfilled') {
        for (const d of res.value.docs) {
          all.push({ id: d.id, ...d.data() });
        }
      }
    }
    const tripByReq = new Map<string, DocumentData>();
    for (const res of tripResults) {
      if (res.status === 'fulfilled') {
        for (const d of res.value.docs) {
          const td = d.data();
          tripByReq.set(String(td.requestId ?? d.id), td);
        }
      }
    }
    const items = dedupeById(all)
      .sort((a, b) => toIso(b.updatedAt ?? b.createdAt).localeCompare(toIso(a.updatedAt ?? a.createdAt)))
      .map((a) => {
        const reqId = a.requestId ? String(a.requestId) : null;
        const tripDoc = reqId ? tripByReq.get(reqId) : undefined;
        const rawStatus = String(a.status ?? 'bekliyor');
        const bridgeStatus = rawStatus === 'rejected' ? 'rejected' : toAssignmentBridgeStatus(rawStatus);
        return {
          id: a.id,
          assignmentCode: resolveEntityCode(a.assignment_id, 'ASN', a.id),
          tripCode: reqId ? resolveEntityCode(tripDoc?.trip_id ?? a.tripCode, 'TRP', reqId) : null,
          requestCode: reqId ? resolveEntityCode(a.requestCode, 'TLP', reqId) : null,
          requestId: reqId,
          status: rawStatus,
          bridgeStatus,
          assignedAt: toIsoOrNull(a.assigned_at ?? a.createdAt),
          acceptedAt: toIsoOrNull(a.acceptedAt),
          loadTitle: (a.loadTitle as string | null) ?? null,
          pickupAddress: (tripDoc?.origin as string | null) ?? (a.pickupAddress as string | null) ?? null,
          deliveryAddress: (tripDoc?.destination as string | null) ?? (a.deliveryAddress as string | null) ?? null,
          cargoDetails:
            (tripDoc?.cargo_details as string | null) ??
            (reqId
              ? buildCargoDetails({
                  requestCode: resolveEntityCode(a.requestCode, 'TLP', reqId),
                  title: (a.loadTitle as string | null) ?? null,
                  vehicleType: (a.vehicleType as string | null) ?? null,
                  weightKg: typeof a.weightKg === 'number' ? a.weightKg : null,
                })
              : null),
          weightKg: typeof a.weightKg === 'number' ? a.weightKg : null,
          vehicleType: (a.vehicleType as string | null) ?? null,
          loadStatus:
            bridgeStatus === 'tamamlandı'
              ? 'completed'
              : bridgeStatus === 'aktif'
              ? 'in_transit'
              : bridgeStatus === 'rejected'
              ? 'rejected'
              : 'assigned',
          vehicleId: (a.vehicleId as string | null) ?? null,
          vehicleCode: a.vehicleId
            ? resolveEntityCode(a.vehicleCode ?? a.vehicle_id, 'VEH', String(a.vehicleId))
            : (a.vehicle_id as string | null) ?? null,
          vehiclePlate: (a.vehiclePlate as string | null) ?? null,
          vehicleBrandModel: (a.vehicleBrandModel as string | null) ?? null,
          driverCode: a.driverId
            ? resolveEntityCode(a.driverCode ?? a.driver_id, 'DRV', String(a.driverId))
            : (profile?.driverCode as string | null) ?? null,
          notes: (a.notes as string | null) ?? null,
        };
      });
    return items as unknown as T;
  }

  const driverRespondMatch = pathname.match(/^\/api\/driver\/assignments\/([^/]+)\/respond$/);
  if (driverRespondMatch && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const assignmentId = decodeURIComponent(driverRespondMatch[1]);
    const accept = Boolean(body.accept);
    const startTransit = body.startTransit !== false;

    const assignRef = doc(db, 'assignments', assignmentId);
    const assignSnap = await getDoc(assignRef);
    if (!assignSnap.exists()) throw new Error('Atama bulunamadı.');
    const assign = assignSnap.data();
    const requestId = assign.requestId ? String(assign.requestId) : null;
    const tripRef = requestId ? doc(db, 'trips', requestId) : null;
    const tripSnap = tripRef ? await getDoc(tripRef).catch(() => null) : null;

    const batch = writeBatch(db);
    const nextBridgeStatus = accept ? (startTransit ? 'aktif' : 'bekliyor') : 'rejected';

    if (accept) {
      batch.update(assignRef, {
        driverUserId: user.uid,
        driver_id: user.uid,
        status: nextBridgeStatus,
        acceptedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (requestId) {
        batch.update(doc(db, 'load_requests', requestId), {
          assignedDriverUserId: user.uid,
          driverAcceptedAt: serverTimestamp(),
          status: startTransit ? 'in_transit' : 'assigned',
          updatedAt: serverTimestamp(),
        });
      }
      if (tripRef && tripSnap?.exists()) {
        batch.update(tripRef, {
          driverUserId: user.uid,
          driver_id: user.uid,
          status: nextBridgeStatus,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      batch.update(assignRef, {
        driverUserId: user.uid,
        driver_id: user.uid,
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
      if (tripRef && tripSnap?.exists()) {
        batch.update(tripRef, {
          driverUserId: user.uid,
          driver_id: user.uid,
          status: 'bekliyor',
          updatedAt: serverTimestamp(),
        });
      }
    }

    try {
      await batch.commit();
      if (accept && startTransit && assign.vehicleId) {
        try {
          await updateDoc(doc(db, 'vehicles', String(assign.vehicleId)), {
            status: 'seferde',
            activeAssignmentId: assignmentId,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-fatal if vehicle record no longer exists
        }
      }
      if (assign.carrierId && String(assign.carrierId) !== user.uid) {
        const plateText = assign.vehiclePlate ? `${assign.vehiclePlate} plakalı araç` : 'Araç';
        await pushNotification(
          String(assign.carrierId),
          user.uid,
          accept ? 'Sürücü Atamayı Onayladı' : 'Sürücü Atamayı Reddetti',
          accept
            ? `${plateText} ataması onaylandı ve GPS konum paylaşımı başlatıldı.`
            : `${plateText} ataması sürücü tarafından reddedildi.`,
          '/panel'
        );
      }
      return {
        ok: true,
        status: nextBridgeStatus,
        vehiclePlate: (assign.vehiclePlate as string | null) ?? null,
        requestId,
      } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `assignments/${assignmentId}`, auth);
    }
  }

  const driverCompleteMatch = pathname.match(/^\/api\/driver\/assignments\/([^/]+)\/complete$/);
  if (driverCompleteMatch && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const assignmentId = decodeURIComponent(driverCompleteMatch[1]);
    const assignRef = doc(db, 'assignments', assignmentId);
    const assignSnap = await getDoc(assignRef);
    if (!assignSnap.exists()) throw new Error('Atama bulunamadı.');
    const assign = assignSnap.data();

    try {
      await updateDoc(assignRef, {
        driverUserId: user.uid,
        driver_id: user.uid,
        status: 'tamamlandı',
        updatedAt: serverTimestamp(),
      });
      if (assign.vehicleId) {
        try {
          await updateDoc(doc(db, 'vehicles', String(assign.vehicleId)), {
            status: 'boşta',
            activeAssignmentId: assignmentId,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // non-fatal
        }
      }
      if (assign.requestId) {
        try {
          const tripRef = doc(db, 'trips', String(assign.requestId));
          const tripSnap = await getDoc(tripRef);
          if (tripSnap.exists()) {
            await updateDoc(tripRef, {
              driverUserId: user.uid,
              driver_id: user.uid,
              status: 'tamamlandı',
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // non-fatal
        }
      }
      return { ok: true, status: 'tamamlandı' } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `assignments/${assignmentId}`, auth);
    }
  }

  // ---- LIVE LOCATION ----
  if (pathname === '/api/carrier/location' && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const uid = user.uid;
    const latitude = Number(body.latitude);
    const longitude = Number(body.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new Error('Geçerli enlem ve boylam bilgisi gereklidir.');
    }

    const [profile, loads, driverAssignSnap] = await Promise.all([
      getCurrentProfile(uid),
      fetchUserLoads(uid, user.email, false),
      getDocs(query(collection(db, 'assignments'), where('driver_id', '==', uid))).catch(() => null),
    ]);
    const activeLoads = loads.filter(
      (l) =>
        (l.status === 'assigned' || l.status === 'in_transit') &&
        (l.assignedCarrierId === uid ||
          l.assignedDriverUserId === uid ||
          (user.email && l.assignedDriverEmail === user.email.toLowerCase()))
    );
    const activeDirectAssigns = driverAssignSnap
      ? driverAssignSnap.docs
          .map((d) => d.data())
          .filter((a) => toAssignmentBridgeStatus(a.status as string | undefined) === 'aktif')
      : [];

    const activeCustomerIds = Array.from(
      new Set(activeLoads.map((l) => String(l.customerId)).filter(Boolean))
    ).slice(0, 50);
    const activeFleetCarrierIds = Array.from(
      new Set([
        ...activeLoads
          .map((l) => (l.assignedCarrierId ? String(l.assignedCarrierId) : ''))
          .filter((id) => id && id !== uid),
        ...activeDirectAssigns
          .map((a) => (a.carrierId ? String(a.carrierId) : ''))
          .filter((id) => id && id !== uid),
      ])
    ).slice(0, 50);

    const displayName =
      cleanString(profile?.fullName, 120) ||
      cleanString(user.displayName, 120) ||
      'Taşıyıcı';
    const isDriver = isDriverRole(profile?.role as string | undefined);
    const speedKmh = Number(body.speedKmh);
    const heading = Number(body.heading);

    const locRef = doc(db, 'live_locations', uid);
    const existing = await getDoc(locRef).catch(() => null);
    const primaryCarrierId =
      isDriver && activeLoads[0]?.assignedCarrierId
        ? String(activeLoads[0].assignedCarrierId)
        : isDriver && activeDirectAssigns[0]?.carrierId
        ? String(activeDirectAssigns[0].carrierId)
        : uid;

    const payload = omitUndefined({
      carrierId: primaryCarrierId,
      carrierName: displayName,
      driverUserId: isDriver ? uid : undefined,
      driverName: isDriver ? displayName : undefined,
      vehiclePlate: cleanString(
        body.vehiclePlate ??
          activeDirectAssigns[0]?.vehiclePlate ??
          activeLoads[0]?.assignedVehiclePlate,
        30
      ),
      activeRequestId: cleanString(body.activeRequestId ?? activeLoads[0]?.id, 128),
      latitude,
      longitude,
      speedKmh: Number.isFinite(speedKmh) && speedKmh >= 0 ? speedKmh : undefined,
      heading: Number.isFinite(heading) && heading >= 0 ? heading : undefined,
      activeCustomerIds,
      activeFleetCarrierIds,
      updatedAt: serverTimestamp(),
    });

    try {
      if (existing?.exists()) {
        await updateDoc(locRef, payload);
      } else {
        await setDoc(locRef, { ...payload, createdAt: serverTimestamp() });
      }
      return { ok: true } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `live_locations/${uid}`, auth);
    }
  }

  // ---- FINANCE CENTER (FINANCE CARDS, ROAD EXPENSES & P&L) ----
  const sanitizeFinanceId = (raw: string, prefix: string): string => {
    const cleaned = String(raw ?? '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .slice(0, 72);
    return `${prefix}_${cleaned || Date.now().toString(36)}`;
  };

  const serializeFinanceCard = (id: string, d: DocumentData): FinanceCard => ({
    cardId: String(d.cardId ?? id),
    ownerId: String(d.ownerId ?? ''),
    parentCardId: (d.parentCardId as string | null) ?? null,
    cardType: (d.cardType as FinanceCardType) ?? 'VEHICLE',
    title: String(d.title ?? 'Finans Kartı'),
    plateNumber: (d.plateNumber as string | null) ?? null,
    driverId: (d.driverId as string | null) ?? null,
    currency: normalizeCurrency(d.currency, 'TRY'),
    totalIncome: round2(Number(d.totalIncome ?? 0)),
    totalExpense: round2(Number(d.totalExpense ?? 0)),
    netBalance: round2(Number(d.netBalance ?? 0)),
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt ?? d.createdAt),
  });

  const serializeFinanceTransaction = (id: string, d: DocumentData): FinanceTransaction => ({
    txId: String(d.txId ?? id),
    ownerId: String(d.ownerId ?? ''),
    cardId: String(d.cardId ?? ''),
    vehicleCardId: (d.vehicleCardId as string | null) ?? null,
    driverCardId: (d.driverCardId as string | null) ?? null,
    shipmentId: (d.shipmentId as string | null) ?? null,
    type: (d.type as FinanceTransactionType) ?? 'EXPENSE',
    source: (d.source as FinanceTransactionSource) ?? 'MANUAL_ENTRY',
    category: String(d.category ?? 'Diğer Giderler'),
    currency: normalizeCurrency(d.currency, 'TRY'),
    amount: round2(Number(d.amount ?? 0)),
    vatRate: (Number(d.vatRate) === 10 ? 10 : Number(d.vatRate) === 20 ? 20 : 0) as VatRate,
    vatAmount: round2(Number(d.vatAmount ?? 0)),
    netAmount: round2(Number(d.netAmount ?? 0)),
    transactionDate: toIso(d.transactionDate ?? d.createdAt),
    odometerKm: typeof d.odometerKm === 'number' && Number.isFinite(d.odometerKm) ? d.odometerKm : null,
    receiptUrl: (d.receiptUrl as string | null) ?? null,
    status: (d.status as FinanceTransactionStatus) ?? 'APPROVED',
    description: String(d.description ?? ''),
    submittedByUid: (d.submittedByUid as string | null) ?? null,
    submittedByName: (d.submittedByName as string | null) ?? null,
    approvedAt: toIsoOrNull(d.approvedAt),
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt ?? d.createdAt),
  });

  const recalculateFinanceCardsForOwner = async (
    dbInst: ReturnType<typeof getFirestoreDb>,
    ownerId: string
  ): Promise<void> => {
    const [cardsSnap, txsSnap] = await Promise.all([
      getDocs(query(collection(dbInst, 'finance_cards'), where('ownerId', '==', ownerId))),
      getDocs(query(collection(dbInst, 'finance_transactions'), where('ownerId', '==', ownerId))),
    ]);
    const approvedTxs = txsSnap.docs
      .map((d) => serializeFinanceTransaction(d.id, d.data()))
      .filter((t) => t.status === 'APPROVED');

    for (const cardDoc of cardsSnap.docs) {
      const card = serializeFinanceCard(cardDoc.id, cardDoc.data());
      let totalIncome = 0;
      let totalExpense = 0;

      if (card.cardType === 'COMPANY_MASTER' || card.cardType === 'SOLO_DRIVER') {
        for (const tx of approvedTxs) {
          if (tx.type === 'INCOME') totalIncome += tx.amount;
          else if (tx.type === 'EXPENSE') totalExpense += tx.amount;
        }
      } else if (card.cardType === 'VEHICLE') {
        for (const tx of approvedTxs) {
          if (tx.cardId !== card.cardId && tx.vehicleCardId !== card.cardId) continue;
          if (tx.type === 'INCOME') totalIncome += tx.amount;
          else if (tx.type === 'EXPENSE') totalExpense += tx.amount;
        }
      } else if (card.cardType === 'DRIVER') {
        for (const tx of approvedTxs) {
          if (tx.cardId !== card.cardId && tx.driverCardId !== card.cardId) continue;
          if (tx.type === 'INCOME') totalIncome += tx.amount;
          else if (tx.type === 'EXPENSE' || tx.type === 'ADVANCE') totalExpense += tx.amount;
        }
      }

      totalIncome = round2(totalIncome);
      totalExpense = round2(totalExpense);
      const netBalance = round2(totalIncome - totalExpense);

      if (
        Math.abs(card.totalIncome - totalIncome) > 0.005 ||
        Math.abs(card.totalExpense - totalExpense) > 0.005 ||
        Math.abs(card.netBalance - netBalance) > 0.005
      ) {
        await updateDoc(doc(dbInst, 'finance_cards', cardDoc.id), {
          totalIncome,
          totalExpense,
          netBalance,
          updatedAt: serverTimestamp(),
        });
      }
    }
  };

  const ensureOwnerMasterCard = async (
    dbInst: ReturnType<typeof getFirestoreDb>,
    ownerId: string,
    isCompanyOwner: boolean,
    ownerDisplayTitle: string
  ): Promise<string> => {
    const masterCardId = sanitizeFinanceId(ownerId, 'master');
    const masterRef = doc(dbInst, 'finance_cards', masterCardId);
    const masterSnap = await getDoc(masterRef);
    if (!masterSnap.exists()) {
      await setDoc(masterRef, {
        cardId: masterCardId,
        ownerId,
        parentCardId: null,
        cardType: isCompanyOwner ? 'COMPANY_MASTER' : 'SOLO_DRIVER',
        title: ownerDisplayTitle.slice(0, 160),
        plateNumber: null,
        driverId: isCompanyOwner ? null : ownerId,
        currency: getActiveCurrency(),
        totalIncome: 0,
        totalExpense: 0,
        netBalance: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return masterCardId;
  };

  const syncSingleSettlementToFinance = async (
    dbInst: ReturnType<typeof getFirestoreDb>,
    settlementId: string,
    stl: DocumentData
  ): Promise<boolean> => {
    const carrierId = String(stl.carrierId ?? '').trim();
    const netPayoutAmount = round2(Number(stl.netPayoutAmount ?? 0));
    if (!carrierId || netPayoutAmount <= 0) return false;

    const txId = sanitizeFinanceId(settlementId, 'stl');
    const txRef = doc(dbInst, 'finance_transactions', txId);
    const existingTx = await getDoc(txRef);
    if (existingTx.exists()) return false;

    const carrierProfileSnap = await getDoc(doc(dbInst, 'users', carrierId)).catch(() => null);
    const carrierData = carrierProfileSnap?.exists() ? carrierProfileSnap.data() : {};
    const carrierRole = String(carrierData.role ?? 'tasiyici');
    const isCompanyOwner = isCompanyRole(carrierRole) || carrierRole === 'admin';
    const ownerTitle = isCompanyOwner
      ? `${String(carrierData.companyName ?? carrierData.fullName ?? 'Lojistik Şirketi')} — Ana Finans Kartı`
      : `${String(carrierData.fullName ?? 'Bireysel Sürücü')} — Bireysel Finans Kartı`;

    const masterCardId = await ensureOwnerMasterCard(dbInst, carrierId, isCompanyOwner, ownerTitle);

    let vehicleCardId: string | null = null;
    let driverCardId: string | null = null;
    let routeNote = '';

    const requestId = stl.requestId ? String(stl.requestId) : null;
    if (requestId) {
      const reqSnap = await getDoc(doc(dbInst, 'load_requests', requestId)).catch(() => null);
      if (reqSnap?.exists()) {
        const reqData = reqSnap.data();
        const plate = cleanString(reqData.assignedVehiclePlate, 32);
        const drvId = cleanString(reqData.assignedDriverId ?? reqData.assignedDriverUserId, 128);
        routeNote = [
          cleanString(reqData.requestCode, 40),
          cleanString(reqData.title, 100),
        ]
          .filter(Boolean)
          .join(' — ');

        if (isCompanyOwner && (plate || drvId)) {
          const cardsSnap = await getDocs(
            query(collection(dbInst, 'finance_cards'), where('ownerId', '==', carrierId))
          );
          if (plate) {
            const normPlate = plate.replace(/\s+/g, '').toUpperCase();
            const matchedVeh = cardsSnap.docs.find((c) => {
              const cd = c.data();
              return (
                cd.cardType === 'VEHICLE' &&
                typeof cd.plateNumber === 'string' &&
                cd.plateNumber.replace(/\s+/g, '').toUpperCase() === normPlate
              );
            });
            if (matchedVeh) {
              vehicleCardId = matchedVeh.id;
            } else {
              const newVehCardId = sanitizeFinanceId(`${carrierId.slice(0, 8)}_${normPlate}`, 'veh');
              await setDoc(doc(dbInst, 'finance_cards', newVehCardId), {
                cardId: newVehCardId,
                ownerId: carrierId,
                parentCardId: masterCardId,
                cardType: 'VEHICLE',
                title: `${plate} — Araç Finans Kartı`,
                plateNumber: plate,
                driverId: null,
                totalIncome: 0,
                totalExpense: 0,
                netBalance: 0,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              vehicleCardId = newVehCardId;
            }
          }
          if (drvId) {
            const matchedDrv = cardsSnap.docs.find((c) => {
              const cd = c.data();
              return cd.cardType === 'DRIVER' && String(cd.driverId ?? '') === drvId;
            });
            if (matchedDrv) driverCardId = matchedDrv.id;
          }
        }
      }
    }

    const vat = calculateVatBreakdown(netPayoutAmount, 20);
    const paidIso = toIso(stl.paidAt ?? stl.updatedAt ?? stl.createdAt);
    const paidDate = new Date(paidIso);
    const txTimestamp = Timestamp.fromDate(
      Number.isNaN(paidDate.getTime()) ? new Date() : paidDate
    );
    const settlementCode = String(stl.settlementCode ?? settlementId);
    const desc = routeNote
      ? `${settlementCode} hakediş ödemesi (${routeNote})`
      : `${settlementCode} platform ihale hakediş ödemesi`;

    await setDoc(txRef, {
      txId,
      ownerId: carrierId,
      cardId: vehicleCardId ?? masterCardId,
      vehicleCardId,
      driverCardId,
      shipmentId: requestId,
      type: 'INCOME',
      source: 'PLATFORM_SETTLEMENT',
      category: 'Platform İhale Geliri (Net)',
      currency: normalizeCurrency(stl.currency, 'TRY'),
      amount: vat.amount,
      vatRate: vat.vatRate,
      vatAmount: vat.vatAmount,
      netAmount: vat.netAmount,
      transactionDate: txTimestamp,
      odometerKm: null,
      receiptUrl: null,
      status: 'APPROVED',
      description: desc.slice(0, 600),
      submittedByUid: carrierId,
      submittedByName: 'Yük Deposu Otomatik Mutabakat',
      approvedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await recalculateFinanceCardsForOwner(dbInst, carrierId);
    return true;
  };

  if (pathname === '/api/finance/dashboard' && method === 'GET') {
    const { auth, db, user } = await requireSignedIn();
    const profile = await getCurrentProfile(user.uid);
    const profileRole = String(profile?.role ?? 'musteri');
    const isCompDriver = isCompanyDriverProfile(profile);
    const companyId = isCompDriver && profile?.companyId ? String(profile.companyId) : null;

    if (isCompDriver && companyId) {
      try {
        const [cardsSnap, txsSnap] = await Promise.all([
          getDocs(query(collection(db, 'finance_cards'), where('ownerId', '==', companyId))),
          getDocs(query(collection(db, 'finance_transactions'), where('ownerId', '==', companyId))),
        ]);
        const cards = cardsSnap.docs.map((d) => serializeFinanceCard(d.id, d.data()));
        const masterCard = cards.find((c) => c.cardType === 'COMPANY_MASTER') ?? null;
        const vehicleCards = cards
          .filter((c) => c.cardType === 'VEHICLE')
          .sort((a, b) => (a.plateNumber ?? a.title).localeCompare(b.plateNumber ?? b.title, 'tr'));
        const driverCards = cards.filter((c) => c.cardType === 'DRIVER');
        const linkedDriverId = profile?.linkedDriverId ? String(profile.linkedDriverId) : null;
        const matchedDriverCard =
          driverCards.find(
            (c) => c.driverId === user.uid || (linkedDriverId && c.driverId === linkedDriverId)
          ) ?? null;

        const ownTxs = txsSnap.docs
          .map((d) => serializeFinanceTransaction(d.id, d.data()))
          .filter(
            (tx) =>
              tx.submittedByUid === user.uid ||
              (matchedDriverCard && tx.driverCardId === matchedDriverCard.cardId)
          )
          .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));

        const payload: FinanceDashboardResponse = {
          mode: 'company_driver',
          ownerId: companyId,
          ownerName: String(profile?.fullName ?? user.email ?? 'Şirket Şoförü'),
          companyName: masterCard?.title ?? null,
          masterCard,
          cards,
          vehicleCards,
          driverCards,
          transactions: ownTxs,
          pendingApprovals: ownTxs.filter((t) => t.status === 'PENDING_APPROVAL'),
          syncedSettlementCount: 0,
          linkedDriverCardId: matchedDriverCard?.cardId ?? null,
        };
        return payload as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'finance_cards', auth);
      }
    }

    const isCompanyOwner = isCompanyRole(profileRole) || profileRole === 'admin';
    const ownerId = user.uid;
    const ownerName = String(profile?.companyName ?? profile?.fullName ?? user.email ?? 'Hesap');
    const masterTitle = isCompanyOwner
      ? `${ownerName} — Şirket Ana Finans Kartı`
      : `${String(profile?.fullName ?? user.email ?? 'Sürücü')} — Bireysel Ana Finans Kartı`;

    try {
      const masterCardId = await ensureOwnerMasterCard(db, ownerId, isCompanyOwner, masterTitle);

      const [existingCardsSnap, vehiclesSnap, driversSnap, paidStlSnap] = await Promise.all([
        getDocs(query(collection(db, 'finance_cards'), where('ownerId', '==', ownerId))),
        isCompanyOwner
          ? getDocs(query(collection(db, 'vehicles'), where('carrierId', '==', ownerId)))
          : Promise.resolve(null),
        isCompanyOwner
          ? getDocs(query(collection(db, 'drivers'), where('carrierId', '==', ownerId)))
          : Promise.resolve(null),
        getDocs(query(collection(db, 'settlements'), where('carrierId', '==', ownerId))).catch(
          () => null
        ),
      ]);

      const existingCards = existingCardsSnap.docs.map((d) => serializeFinanceCard(d.id, d.data()));

      // Auto-provision Vehicle sub-cards for fleet plates
      if (isCompanyOwner && vehiclesSnap) {
        for (const vDoc of vehiclesSnap.docs) {
          const vd = vDoc.data();
          const plate = cleanString(vd.plate_number ?? vd.plate, 32);
          if (!plate) continue;
          const normPlate = plate.replace(/\s+/g, '').toUpperCase();
          const existsPlate = existingCards.some(
            (c) =>
              c.cardType === 'VEHICLE' &&
              c.plateNumber &&
              c.plateNumber.replace(/\s+/g, '').toUpperCase() === normPlate
          );
          if (!existsPlate) {
            const cardId = sanitizeFinanceId(vDoc.id, 'veh');
            const modelText = cleanString(vd.model ?? vd.brandModel, 80);
            await setDoc(doc(db, 'finance_cards', cardId), {
              cardId,
              ownerId,
              parentCardId: masterCardId,
              cardType: 'VEHICLE',
              title: modelText ? `${plate} (${modelText})` : `${plate} — Araç Kartı`,
              plateNumber: plate,
              driverId: null,
              totalIncome: 0,
              totalExpense: 0,
              netBalance: 0,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      // Auto-provision Driver sub-cards for fleet drivers
      if (isCompanyOwner && driversSnap) {
        for (const dDoc of driversSnap.docs) {
          const dd = dDoc.data();
          const drvName = cleanString(dd.fullName, 120);
          if (!drvName) continue;
          const driverRefKey = String(dd.driverUserId ?? dDoc.id);
          const existsDrv = existingCards.some(
            (c) =>
              c.cardType === 'DRIVER' &&
              (c.driverId === driverRefKey || c.driverId === dDoc.id)
          );
          if (!existsDrv) {
            const cardId = sanitizeFinanceId(dDoc.id, 'drv');
            await setDoc(doc(db, 'finance_cards', cardId), {
              cardId,
              ownerId,
              parentCardId: masterCardId,
              cardType: 'DRIVER',
              title: `${drvName} — Sürücü Kartı`,
              plateNumber: null,
              driverId: driverRefKey,
              totalIncome: 0,
              totalExpense: 0,
              netBalance: 0,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      // Auto-sync any already-paid platform settlements idempotently
      let syncedSettlementCount = 0;
      if (paidStlSnap) {
        for (const sDoc of paidStlSnap.docs) {
          const sd = sDoc.data();
          if (sd.status === 'paid') {
            const added = await syncSingleSettlementToFinance(db, sDoc.id, sd).catch(() => false);
            if (added) syncedSettlementCount += 1;
          }
        }
      }

      await recalculateFinanceCardsForOwner(db, ownerId);

      const [freshCardsSnap, freshTxsSnap] = await Promise.all([
        getDocs(query(collection(db, 'finance_cards'), where('ownerId', '==', ownerId))),
        getDocs(query(collection(db, 'finance_transactions'), where('ownerId', '==', ownerId))),
      ]);

      const cards = freshCardsSnap.docs.map((d) => serializeFinanceCard(d.id, d.data()));
      const masterCard =
        cards.find((c) => c.cardType === 'COMPANY_MASTER' || c.cardType === 'SOLO_DRIVER') ?? null;
      const vehicleCards = cards
        .filter((c) => c.cardType === 'VEHICLE')
        .sort((a, b) => (a.plateNumber ?? a.title).localeCompare(b.plateNumber ?? b.title, 'tr'));
      const driverCards = cards
        .filter((c) => c.cardType === 'DRIVER')
        .sort((a, b) => a.title.localeCompare(b.title, 'tr'));

      const transactions = freshTxsSnap.docs
        .map((d) => serializeFinanceTransaction(d.id, d.data()))
        .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));

      const payload: FinanceDashboardResponse = {
        mode: isCompanyOwner ? 'company' : 'solo',
        ownerId,
        ownerName,
        companyName: (profile?.companyName as string | null) ?? null,
        masterCard,
        cards,
        vehicleCards,
        driverCards,
        transactions,
        pendingApprovals: transactions.filter((t) => t.status === 'PENDING_APPROVAL'),
        syncedSettlementCount,
        linkedDriverCardId: null,
      };
      return payload as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'finance_cards', auth);
    }
  }

  if (pathname === '/api/finance/cards' && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const cardType = String(body.cardType ?? 'VEHICLE') as FinanceCardType;
    if (!['VEHICLE', 'DRIVER'].includes(cardType)) {
      throw new Error('Alt kart türü Araç (VEHICLE) veya Sürücü (DRIVER) olmalıdır.');
    }
    const title = cleanString(body.title, 160);
    const plateNumber = cleanString(body.plateNumber, 32)?.toUpperCase() ?? null;
    const driverId = cleanString(body.driverId, 128) ?? null;

    if (!title || title.length < 2) {
      throw new Error('Kart başlığı en az 2 karakter olmalıdır.');
    }
    if (cardType === 'VEHICLE' && !plateNumber) {
      throw new Error('Araç alt kartı için plaka bilgisi zorunludur.');
    }

    const masterCardId = sanitizeFinanceId(user.uid, 'master');
    const cardId = sanitizeFinanceId(
      `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      cardType === 'VEHICLE' ? 'veh' : 'drv'
    );

    try {
      await setDoc(doc(db, 'finance_cards', cardId), {
        cardId,
        ownerId: user.uid,
        parentCardId: masterCardId,
        cardType,
        title,
        plateNumber,
        driverId,
        currency: normalizeCurrency(body.currency, getActiveCurrency()),
        totalIncome: 0,
        totalExpense: 0,
        netBalance: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { ok: true, cardId } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `finance_cards/${cardId}`, auth);
    }
  }

  if (pathname === '/api/finance/transactions' && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const profile = await getCurrentProfile(user.uid);
    const isCompDriver = isCompanyDriverProfile(profile);
    const companyId = isCompDriver && profile?.companyId ? String(profile.companyId) : null;

    const ownerId = isCompDriver && companyId ? companyId : user.uid;
    const rawType = String(body.type ?? 'EXPENSE') as FinanceTransactionType;
    const type: FinanceTransactionType = isCompDriver
      ? 'EXPENSE'
      : rawType === 'INCOME' || rawType === 'ADVANCE'
        ? rawType
        : 'EXPENSE';

    const rawSource = String(body.source ?? 'MANUAL_ENTRY') as FinanceTransactionSource;
    const source: FinanceTransactionSource =
      type === 'INCOME' && rawSource === 'EXTERNAL_FREIGHT'
        ? 'EXTERNAL_FREIGHT'
        : rawSource === 'PLATFORM_SETTLEMENT'
          ? 'PLATFORM_SETTLEMENT'
          : 'MANUAL_ENTRY';

    const category = cleanString(body.category, 120);
    if (!category || category.length < 2) {
      throw new Error('Kategori seçimi zorunludur.');
    }

    const grossAmount = Number(body.amount);
    if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
      throw new Error('Geçerli ve sıfırdan büyük bir tutar girin.');
    }

    const rawVat = Number(body.vatRate ?? 20);
    const vatRate: VatRate = rawVat === 0 ? 0 : rawVat === 10 ? 10 : 20;
    const vat = calculateVatBreakdown(grossAmount, vatRate);

    const masterCardId = sanitizeFinanceId(ownerId, 'master');
    const vehicleCardId = cleanString(body.vehicleCardId, 128) ?? null;
    const driverCardId = cleanString(body.driverCardId, 128) ?? null;
    const explicitCardId = cleanString(body.cardId, 128);
    const cardId = explicitCardId ?? vehicleCardId ?? driverCardId ?? masterCardId;

    const shipmentId = cleanString(body.shipmentId, 128) ?? null;
    const odometerNum =
      body.odometerKm !== undefined && body.odometerKm !== null && body.odometerKm !== ''
        ? Number(body.odometerKm)
        : null;
    const odometerKm =
      odometerNum !== null && Number.isFinite(odometerNum) && odometerNum >= 0
        ? Math.round(odometerNum)
        : null;

    const receiptUrl = cleanString(body.receiptUrl, 900000) ?? null;
    const description = cleanString(body.description, 600) ?? '';

    const rawTxDate = typeof body.transactionDate === 'string' ? new Date(body.transactionDate) : new Date();
    const txTimestamp = Timestamp.fromDate(
      Number.isNaN(rawTxDate.getTime()) ? new Date() : rawTxDate
    );

    const txId =
      cleanString(body.txId, 96)?.replace(/[^a-zA-Z0-9_-]/g, '_') ||
      sanitizeFinanceId(`${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`, 'tx');

    const status: FinanceTransactionStatus = isCompDriver ? 'PENDING_APPROVAL' : 'APPROVED';
    const submitterName = cleanString(profile?.fullName ?? user.email, 120) ?? 'Kullanıcı';

    try {
      await setDoc(doc(db, 'finance_transactions', txId), {
        txId,
        ownerId,
        cardId,
        vehicleCardId,
        driverCardId,
        shipmentId,
        type,
        source,
        category,
        currency: normalizeCurrency(body.currency, getActiveCurrency()),
        amount: vat.amount,
        vatRate: vat.vatRate,
        vatAmount: vat.vatAmount,
        netAmount: vat.netAmount,
        transactionDate: txTimestamp,
        odometerKm,
        receiptUrl,
        status,
        description,
        submittedByUid: user.uid,
        submittedByName: submitterName,
        approvedAt: status === 'APPROVED' ? serverTimestamp() : null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (status === 'APPROVED') {
        await recalculateFinanceCardsForOwner(db, ownerId);
      } else if (companyId) {
        await pushNotification(
          companyId,
          user.uid,
          'Yeni Şoför Masraf Fişi Onay Bekliyor',
          `${submitterName}, ${category} için ₺${vat.amount.toLocaleString('tr-TR')} tutarında masraf fişi yükledi.`,
          '/finans'
        );
      }

      return { ok: true, txId, status } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `finance_transactions/${txId}`, auth);
    }
  }

  const financeApproveMatch = pathname.match(/^\/api\/finance\/transactions\/([^/]+)\/approve$/);
  if (financeApproveMatch && method === 'PATCH') {
    const { auth, db, user } = await requireSignedIn();
    const txId = decodeURIComponent(financeApproveMatch[1]);
    const action = String(body.action ?? 'approve');
    const txRef = doc(db, 'finance_transactions', txId);
    const txSnap = await getDoc(txRef);
    if (!txSnap.exists()) throw new Error('Finans kaydı bulunamadı.');
    const txData = txSnap.data();
    const ownerId = String(txData.ownerId ?? '');
    const isAdmin = await checkIsAdmin(user.uid);
    if (!isAdmin && ownerId !== user.uid) {
      throw new Error('Bu masraf kaydını onaylama yetkiniz yok.');
    }

    try {
      if (action === 'reject') {
        await deleteDoc(txRef);
        if (txData.submittedByUid && txData.submittedByUid !== user.uid) {
          await pushNotification(
            String(txData.submittedByUid),
            user.uid,
            'Yol Masrafı Kaydı Reddedildi',
            `${String(txData.category ?? 'Masraf')} (₺${Number(txData.amount ?? 0).toLocaleString('tr-TR')}) filo yöneticisi tarafından reddedildi.`,
            '/finans'
          );
        }
        return { ok: true, status: 'REJECTED' } as unknown as T;
      }

      await updateDoc(txRef, {
        status: 'APPROVED',
        approvedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await recalculateFinanceCardsForOwner(db, ownerId);

      if (txData.submittedByUid && txData.submittedByUid !== user.uid) {
        await pushNotification(
          String(txData.submittedByUid),
          user.uid,
          'Yol Masrafı Onaylandı',
          `${String(txData.category ?? 'Masraf')} (₺${Number(txData.amount ?? 0).toLocaleString('tr-TR')}) onaylanarak araç ve şirket finans kartına işlendi.`,
          '/finans'
        );
      }
      return { ok: true, status: 'APPROVED' } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `finance_transactions/${txId}`, auth);
    }
  }

  const financeDeleteMatch = pathname.match(/^\/api\/finance\/transactions\/([^/]+)$/);
  if (financeDeleteMatch && method === 'DELETE') {
    const { auth, db, user } = await requireSignedIn();
    const txId = decodeURIComponent(financeDeleteMatch[1]);
    const txRef = doc(db, 'finance_transactions', txId);
    const txSnap = await getDoc(txRef);
    if (!txSnap.exists()) throw new Error('Finans kaydı bulunamadı.');
    const txData = txSnap.data();
    if (txData.source === 'PLATFORM_SETTLEMENT') {
      throw new Error('Otomatik platform hakediş kayıtları silinemez.');
    }
    const ownerId = String(txData.ownerId ?? '');
    const isAdmin = await checkIsAdmin(user.uid);
    if (!isAdmin && ownerId !== user.uid) {
      throw new Error('Bu kaydı silme yetkiniz yok.');
    }
    try {
      await deleteDoc(txRef);
      await recalculateFinanceCardsForOwner(db, ownerId);
      return { ok: true } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `finance_transactions/${txId}`, auth);
    }
  }

  // ---- ADMIN ROUTES ----
  if (pathname.startsWith('/api/admin/')) {
    const { auth, db, user } = await requireSignedIn();
    const isAdmin = await checkIsAdmin(user.uid);
    if (!isAdmin) throw new Error('Bu işlem için yönetici (admin) yetkisi gerekir.');

    if (pathname === '/api/admin/overview' && method === 'GET') {
      const [usersSnap, loadsSnap, leadsSnap, invoicesSnap, ledgerSnap] = await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'load_requests')),
        getDocs(collection(db, 'leads')),
        getDocs(collection(db, 'invoices')),
        getDocs(collection(db, 'admin_ledger')),
      ]);

      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      const yearStart = new Date(now.getFullYear(), 0, 1).getTime();

      const users = usersSnap.docs.map((d) => d.data());
      const loads = loadsSnap.docs.map((d) => d.data());
      const leads = leadsSnap.docs.map((d) => d.data());
      const invoices = invoicesSnap.docs.map((d) => d.data());
      const ledger = ledgerSnap.docs.map((d) => d.data());

      let revenueMonth = 0;
      let revenueYear = 0;
      for (const inv of invoices) {
        const amt = Number(inv.amount ?? 0);
        const ts = new Date(toIso(inv.issuedAt ?? inv.createdAt)).getTime();
        if (ts >= monthStart) revenueMonth += amt;
        if (ts >= yearStart) revenueYear += amt;
      }

      let cashTotal = 0;
      let cashMonth = 0;
      for (const entry of ledger) {
        const amt = Number(entry.amount ?? 0);
        const ts = new Date(toIso(entry.createdAt)).getTime();
        cashTotal += amt;
        if (ts >= monthStart) cashMonth += amt;
      }

      return {
        carriers: users.filter((u) => u.role === 'tasiyici').length,
        customers: users.filter((u) => u.role === 'musteri').length,
        admins: users.filter((u) => u.role === 'admin').length,
        open_requests: loads.filter((l) => l.status === 'open').length,
        active_requests: loads.filter((l) => l.status === 'assigned' || l.status === 'in_transit').length,
        completed_requests: loads.filter((l) => l.status === 'completed').length,
        new_leads: leads.filter((l) => l.status === 'yeni').length,
        revenue_month: revenueMonth,
        revenue_year: revenueYear,
        cash_total: cashTotal,
        cash_month: cashMonth,
      } as unknown as T;
    }

    if (pathname === '/api/admin/users' && method === 'GET') {
      const snap = await getDocs(collection(db, 'users'));
      return snap.docs
        .map((d) => ({
          id: d.id,
          email: String(d.data().email ?? ''),
          fullName: (d.data().fullName as string | null) ?? null,
          companyName: (d.data().companyName as string | null) ?? null,
          taxNo: (d.data().taxNo as string | null) ?? null,
          role: (d.data().role as AppRole) ?? 'musteri',
          department: (d.data().department as string | null) ?? null,
          phone: (d.data().phone as string | null) ?? null,
          documentsVerified: Boolean(d.data().documentsVerified),
          srcApproved: Boolean(d.data().srcApproved),
          psikoteknikApproved: Boolean(d.data().psikoteknikApproved),
          ruhsatK1K2Approved: Boolean(d.data().ruhsatK1K2Approved),
          isCorporateVerified: Boolean(d.data().isCorporateVerified),
          taxCertificateFileName: (d.data().taxCertificateFileName as string | null) ?? null,
          bankAccountHolder: (d.data().bankAccountHolder as string | null) ?? null,
          bankName: (d.data().bankName as string | null) ?? null,
          iban: (d.data().iban as string | null) ?? null,
          createdAt: toIso(d.data().createdAt),
        }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)) as unknown as T;
    }

    const adminDocsMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/documents$/);
    if (adminDocsMatch && method === 'PATCH') {
      const targetUid = decodeURIComponent(adminDocsMatch[1]);
      const userRef = doc(db, 'users', targetUid);
      const targetSnap = await getDoc(userRef);
      if (!targetSnap.exists()) throw new Error('Kullanıcı bulunamadı.');
      const target = targetSnap.data();

      const approveAll = typeof body.documentsVerified === 'boolean' ? body.documentsVerified : undefined;
      const srcApproved =
        typeof body.srcApproved === 'boolean'
          ? body.srcApproved
          : approveAll !== undefined
          ? approveAll
          : Boolean(target.srcApproved);
      const psikoteknikApproved =
        typeof body.psikoteknikApproved === 'boolean'
          ? body.psikoteknikApproved
          : approveAll !== undefined
          ? approveAll
          : Boolean(target.psikoteknikApproved);
      const ruhsatK1K2Approved =
        typeof body.ruhsatK1K2Approved === 'boolean'
          ? body.ruhsatK1K2Approved
          : approveAll !== undefined
          ? approveAll
          : Boolean(target.ruhsatK1K2Approved);
      const documentsVerified = srcApproved && psikoteknikApproved && ruhsatK1K2Approved;
      const isCorporateVerified =
        typeof body.isCorporateVerified === 'boolean'
          ? body.isCorporateVerified
          : Boolean(target.isCorporateVerified);
      const corporateChanged =
        typeof body.isCorporateVerified === 'boolean' &&
        body.isCorporateVerified !== Boolean(target.isCorporateVerified);

      try {
        await updateDoc(userRef, {
          srcApproved,
          psikoteknikApproved,
          ruhsatK1K2Approved,
          documentsVerified,
          isCorporateVerified,
          documentsVerifiedBy: user.uid,
          documentsVerifiedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (corporateChanged) {
          await pushNotification(
            targetUid,
            user.uid,
            isCorporateVerified
              ? 'Kurumsal Vergi Levhanız Onaylandı'
              : 'Kurumsal Onay Durumu Güncellendi',
            isCorporateVerified
              ? 'Vergi levhanız onaylandı. Artık Fatura +15 Gün ve Fatura +30 Gün vadeli Havale/EFT ilanları açabilirsiniz.'
              : 'Kurumsal vergi levhası onay durumunuz yönetici tarafından güncellendi.',
            '/panel'
          );
        } else {
          await pushNotification(
            targetUid,
            user.uid,
            documentsVerified ? 'Sürücü Evraklarınız Onaylandı' : 'Evrak Onay Durumu Güncellendi',
            documentsVerified
              ? 'SRC, Psikoteknik ve Ruhsat/K1-K2 belgeleriniz onaylandı. Artık ters ihalelere teklif verebilirsiniz.'
              : 'Evrak onay durumunuz yönetici tarafından güncellendi.',
            '/panel'
          );
        }
        return {
          ok: true,
          srcApproved,
          psikoteknikApproved,
          ruhsatK1K2Approved,
          documentsVerified,
          isCorporateVerified,
        } as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`, auth);
      }
    }

    if (pathname === '/api/admin/settlements' && method === 'GET') {
      const [stlSnap, usersSnap, loadsSnap] = await Promise.all([
        getDocs(collection(db, 'settlements')),
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'load_requests')),
      ]);
      const userMap = new Map(usersSnap.docs.map((d) => [d.id, d.data()]));
      const loadMap = new Map(loadsSnap.docs.map((d) => [d.id, d.data()]));
      const rows = stlSnap.docs
        .map((d) => {
          const s = d.data();
          const loadDoc = loadMap.get(String(s.requestId ?? ''));
          const carrierUser = s.carrierId ? userMap.get(String(s.carrierId)) : undefined;
          const deliveredIso = toIsoOrNull(s.deliveredAt) ?? toIso(s.createdAt);
          const dueMs = new Date(deliveredIso).getTime() + 40 * 24 * 60 * 60 * 1000;
          const daysLeft = Math.max(0, Math.ceil((dueMs - Date.now()) / (24 * 60 * 60 * 1000)));
          return {
            id: d.id,
            settlementCode: String(s.settlementCode ?? ''),
            requestId: String(s.requestId ?? ''),
            requestCode: (s.requestCode as string | null) ?? null,
            loadTitle: loadDoc ? String(loadDoc.title ?? '') : String(s.requestCode ?? d.id),
            customerId: String(s.customerId ?? ''),
            customerName: s.customerId
              ? String(userMap.get(String(s.customerId))?.fullName ?? s.customerId)
              : null,
            carrierId: String(s.carrierId ?? ''),
            carrierName: s.carrierId
              ? String(carrierUser?.fullName ?? s.carrierId)
              : null,
            carrierCompanyName: (carrierUser?.companyName as string | null) ?? null,
            carrierTaxNo: (carrierUser?.taxNo as string | null) ?? null,
            carrierEmail: (carrierUser?.email as string | null) ?? null,
            carrierPhone: (carrierUser?.phone as string | null) ?? null,
            finalPrice: Number(s.finalPrice ?? 0),
            commissionRate: Number(s.commissionRate ?? 0.05),
            commissionAmount: Number(s.commissionAmount ?? 0),
            netPayoutAmount: Number(s.netPayoutAmount ?? 0),
            status: String(s.status ?? 'pending_reconciliation'),
            deliveredAt: toIsoOrNull(s.deliveredAt),
            reconciliationDueAt: new Date(dueMs).toISOString(),
            reconciliationDaysLeft: daysLeft,
            paidAt: toIsoOrNull(s.paidAt),
            notes: (s.notes as string | null) ?? null,
            createdAt: toIso(s.createdAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      const totalVolume = rows.reduce((sum, r) => sum + r.finalPrice, 0);
      const totalCommission = rows.reduce((sum, r) => sum + r.commissionAmount, 0);
      const totalNetPayout = rows.reduce((sum, r) => sum + r.netPayoutAmount, 0);
      const pendingPayoutTotal = rows
        .filter((r) => r.status === 'pending_payout' || r.status === 'pending_reconciliation')
        .reduce((sum, r) => sum + r.netPayoutAmount, 0);

      return {
        rows,
        summary: {
          count: rows.length,
          totalVolume,
          totalCommission,
          totalNetPayout,
          pendingPayoutTotal,
        },
      } as unknown as T;
    }

    const adminStlPatchMatch = pathname.match(/^\/api\/admin\/settlements\/([^/]+)\/status$/);
    if (adminStlPatchMatch && method === 'PATCH') {
      const settlementId = decodeURIComponent(adminStlPatchMatch[1]);
      const nextStatus = String(body.status ?? '');
      if (!['pending_payout', 'pending_reconciliation', 'paid', 'disputed'].includes(nextStatus)) {
        throw new Error('Geçersiz mutabakat durumu.');
      }
      const stlRef = doc(db, 'settlements', settlementId);
      const stlSnap = await getDoc(stlRef);
      if (!stlSnap.exists()) throw new Error('Mutabakat kaydı bulunamadı.');
      const stl = stlSnap.data();

      try {
        await updateDoc(
          stlRef,
          omitUndefined({
            status: nextStatus,
            paidAt: nextStatus === 'paid' ? serverTimestamp() : undefined,
            notes: cleanString(body.notes, 500) ?? (stl.notes as string | undefined),
            updatedAt: serverTimestamp(),
          })
        );
        if (nextStatus === 'paid' && stl.carrierId) {
          await syncSingleSettlementToFinance(db, settlementId, {
            ...stl,
            status: 'paid',
          }).catch((syncErr) => {
            console.warn('Auto finance settlement sync skipped:', syncErr);
          });
          await pushNotification(
            String(stl.carrierId),
            user.uid,
            'Hakediş Ödemeniz Tamamlandı',
            `${String(stl.settlementCode ?? settlementId)} numaralı seferinizin net ₺${Number(stl.netPayoutAmount ?? 0).toLocaleString('tr-TR')} hakediş ödemesi tamamlandı ve Finans Kartınıza işlendi.`,
            '/finans'
          );
        }
        return { ok: true, status: nextStatus } as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `settlements/${settlementId}`, auth);
      }
    }

    const adminRoleMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/role$/);
    if (adminRoleMatch && method === 'PATCH') {
      const targetUid = decodeURIComponent(adminRoleMatch[1]);
      const nextRole = String(body.role ?? 'musteri') as AppRole;
      const nextDept = cleanString(body.department, 80);

      const userRef = doc(db, 'users', targetUid);
      const targetSnap = await getDoc(userRef);
      if (!targetSnap.exists()) throw new Error('Kullanıcı bulunamadı.');
      const target = targetSnap.data();

      const batch = writeBatch(db);
      batch.update(userRef, {
        role: nextRole,
        department: nextDept ?? deleteField(),
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'public_profiles', targetUid),
        omitUndefined({
          userId: targetUid,
          displayName: cleanString(target.fullName, 100) ?? 'Kullanıcı',
          companyName: cleanString(target.companyName, 140),
          role: nextRole,
          createdAt: target.createdAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        { merge: true }
      );
      if (nextRole === 'admin') {
        batch.set(doc(db, 'admins', targetUid), {
          userId: targetUid,
          email: String(target.email ?? ''),
          createdAt: serverTimestamp(),
        });
      }
      const auditRef = doc(collection(db, 'role_audit_log'));
      batch.set(auditRef, {
        userId: targetUid,
        userName: cleanString(target.fullName, 120) ?? String(target.email ?? targetUid),
        action: 'UPDATE',
        role: nextRole,
        changedBy: user.uid,
        changedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        return { ok: true } as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`, auth);
      }
    }

    if (pathname === '/api/admin/carriers' && method === 'GET') {
      const [usersSnap, loadsSnap, vehiclesSnap, invoicesSnap] = await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'load_requests')),
        getDocs(collection(db, 'vehicles')),
        getDocs(collection(db, 'invoices')),
      ]);
      const carriers = usersSnap.docs.filter((d) => d.data().role === 'tasiyici');
      return carriers.map((c) => {
        const cid = c.id;
        const cInvs = invoicesSnap.docs.filter((i) => i.data().carrierId === cid);
        return {
          id: cid,
          fullName: (c.data().fullName as string | null) ?? null,
          email: String(c.data().email ?? ''),
          phone: (c.data().phone as string | null) ?? null,
          shipments: loadsSnap.docs.filter((l) => l.data().assignedCarrierId === cid).length,
          vehicle_count: vehiclesSnap.docs.filter((v) => v.data().carrierId === cid).length,
          invoice_count: cInvs.length,
          total_amount: cInvs.reduce((sum, i) => sum + Number(i.data().amount ?? 0), 0),
        };
      }) as unknown as T;
    }

    const carrierDetailMatch = pathname.match(/^\/api\/admin\/carriers\/([^/]+)$/);
    if (carrierDetailMatch && method === 'GET') {
      const cid = decodeURIComponent(carrierDetailMatch[1]);
      const [userSnap, vehiclesSnap, driversSnap, invoicesSnap] = await Promise.all([
        getDoc(doc(db, 'users', cid)),
        getDocs(query(collection(db, 'vehicles'), where('carrierId', '==', cid))),
        getDocs(query(collection(db, 'drivers'), where('carrierId', '==', cid))),
        getDocs(query(collection(db, 'invoices'), where('carrierId', '==', cid))),
      ]);
      const u = userSnap.data() ?? {};
      return {
        profile: {
          fullName: (u.fullName as string | null) ?? null,
          email: String(u.email ?? ''),
          phone: (u.phone as string | null) ?? null,
        },
        vehicles: vehiclesSnap.docs.map((d) => ({
          id: d.id,
          plate: String(d.data().plate ?? ''),
          brandModel: (d.data().brandModel as string | null) ?? null,
        })),
        drivers: driversSnap.docs.map((d) => ({
          id: d.id,
          fullName: String(d.data().fullName ?? ''),
          phone: (d.data().phone as string | null) ?? null,
          licenseNo: (d.data().licenseNo as string | null) ?? null,
          licensePhotoUrl: (d.data().licenseImageUri as string | null) ?? null,
        })),
        grand_total: invoicesSnap.docs.reduce((s, d) => s + Number(d.data().amount ?? 0), 0),
      } as unknown as T;
    }

    if (pathname === '/api/admin/customers' && method === 'GET') {
      const [usersSnap, loadsSnap, invoicesSnap] = await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'load_requests')),
        getDocs(collection(db, 'invoices')),
      ]);
      return usersSnap.docs
        .filter((d) => d.data().role === 'musteri')
        .map((c) => {
          const cid = c.id;
          const cLoads = loadsSnap.docs.filter((l) => l.data().customerId === cid);
          const cInvs = invoicesSnap.docs.filter((i) => i.data().customerId === cid);
          return {
            id: cid,
            fullName: (c.data().fullName as string | null) ?? null,
            email: String(c.data().email ?? ''),
            phone: (c.data().phone as string | null) ?? null,
            requests: cLoads.length,
            completed: cLoads.filter((l) => l.data().status === 'completed').length,
            total_spend: cInvs.reduce((s, i) => s + Number(i.data().amount ?? 0), 0),
          };
        }) as unknown as T;
    }

    if (pathname === '/api/admin/loads' && method === 'GET') {
      const snap = await getDocs(collection(db, 'load_requests'));
      return snap.docs
        .map((d) => ({
          id: d.id,
          title: String(d.data().title ?? ''),
          vehicleType: String(d.data().vehicleType ?? 'minibus'),
          pickupAddress: String(d.data().pickupAddress ?? ''),
          deliveryAddress: String(d.data().deliveryAddress ?? ''),
          status: String(d.data().status ?? 'open'),
          customerName: String(d.data().customerName ?? 'Müşteri'),
          carrierName: (d.data().assignedCarrierName as string | null) ?? null,
          createdAt: toIso(d.data().createdAt),
        }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)) as unknown as T;
    }

    if (pathname === '/api/admin/invoices' && method === 'GET') {
      const [invSnap, usersSnap] = await Promise.all([
        getDocs(collection(db, 'invoices')),
        getDocs(collection(db, 'users')),
      ]);
      const userMap = new Map(usersSnap.docs.map((d) => [d.id, d.data()]));
      return invSnap.docs
        .map((d) => {
          const inv = d.data();
          return {
            id: d.id,
            amount: Number(inv.amount ?? 0),
            source: String(inv.source ?? 'manual'),
            notes: (inv.notes as string | null) ?? null,
            issuedAt: toIso(inv.issuedAt ?? inv.createdAt),
            carrierName: inv.carrierId
              ? String(userMap.get(String(inv.carrierId))?.fullName ?? inv.carrierId)
              : null,
            customerName: inv.customerId
              ? String(userMap.get(String(inv.customerId))?.fullName ?? inv.customerId)
              : null,
          };
        })
        .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)) as unknown as T;
    }

    if (pathname === '/api/admin/invoices' && method === 'POST') {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Geçerli tutar girin.');
      const batch = writeBatch(db);
      const invRef = doc(collection(db, 'invoices'));
      batch.set(
        invRef,
        omitUndefined({
          amount,
          source: 'manual',
          notes: cleanString(body.notes, 500),
          issuedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        })
      );
      if (body.addToLedger) {
        const ledgerRef = doc(collection(db, 'admin_ledger'));
        batch.set(ledgerRef, {
          invoiceId: invRef.id,
          amount: Math.max(1, Math.round(amount * 0.1)),
          createdAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
        return { id: invRef.id } as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `invoices/${invRef.id}`, auth);
      }
    }

    if (pathname === '/api/admin/ledger' && method === 'GET') {
      const [ledgerSnap, usersSnap] = await Promise.all([
        getDocs(collection(db, 'admin_ledger')),
        getDocs(collection(db, 'users')),
      ]);
      const userMap = new Map(usersSnap.docs.map((d) => [d.id, d.data()]));
      const rows = ledgerSnap.docs
        .map((d) => {
          const e = d.data();
          return {
            id: d.id,
            amount: Number(e.amount ?? 0),
            description: e.invoiceId ? `Fatura #${String(e.invoiceId).slice(0, 8)}` : null,
            carrierName: e.carrierId
              ? String(userMap.get(String(e.carrierId))?.fullName ?? e.carrierId)
              : null,
            createdAt: toIso(e.createdAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const total = rows.reduce((s, r) => s + r.amount, 0);
      return { rows, total } as unknown as T;
    }

    if (pathname === '/api/admin/ledger' && method === 'POST') {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Geçerli tutar girin.');
      const ref = doc(collection(db, 'admin_ledger'));
      try {
        await setDoc(ref, {
          amount,
          createdAt: serverTimestamp(),
        });
        return { id: ref.id } as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `admin_ledger/${ref.id}`, auth);
      }
    }

    if (pathname === '/api/admin/live-map' && method === 'GET') {
      const [locSnap, loadsSnap] = await Promise.all([
        getDocs(collection(db, 'live_locations')),
        getDocs(collection(db, 'load_requests')),
      ]);
      return {
        carriers: locSnap.docs.map((d) => ({
          carrierId: String(d.data().carrierId ?? d.id),
          carrierName: String(d.data().carrierName ?? 'Taşıyıcı'),
          latitude: Number(d.data().latitude ?? 0),
          longitude: Number(d.data().longitude ?? 0),
          speedKmh: typeof d.data().speedKmh === 'number' ? d.data().speedKmh : null,
          updatedAt: toIso(d.data().updatedAt),
        })),
        loads: loadsSnap.docs
          .filter((d) => d.data().status === 'assigned' || d.data().status === 'in_transit')
          .map((d) => ({
            id: d.id,
            title: String(d.data().title ?? ''),
            pickupAddress: String(d.data().pickupAddress ?? ''),
            deliveryAddress: String(d.data().deliveryAddress ?? ''),
            status: String(d.data().status ?? 'assigned'),
          })),
      } as unknown as T;
    }

    if (pathname === '/api/admin/leads' && method === 'GET') {
      const snap = await getDocs(collection(db, 'leads'));
      return snap.docs
        .map((d) => ({
          id: d.id,
          fullName: String(d.data().fullName ?? ''),
          email: (d.data().email as string | null) ?? null,
          phone: (d.data().phone as string | null) ?? null,
          message: (d.data().message as string | null) ?? null,
          status: String(d.data().status ?? 'yeni'),
          createdAt: toIso(d.data().createdAt),
        }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)) as unknown as T;
    }

    const leadPatchMatch = pathname.match(/^\/api\/admin\/leads\/([^/]+)$/);
    if (leadPatchMatch && method === 'PATCH') {
      const leadId = decodeURIComponent(leadPatchMatch[1]);
      const status = String(body.status ?? 'yeni');
      try {
        await updateDoc(doc(db, 'leads', leadId), {
          status,
          updatedAt: serverTimestamp(),
        });
        return { ok: true } as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `leads/${leadId}`, auth);
      }
    }

    if (pathname === '/api/admin/audit' && method === 'GET') {
      const [auditSnap, usersSnap] = await Promise.all([
        getDocs(collection(db, 'role_audit_log')),
        getDocs(collection(db, 'users')),
      ]);
      const userMap = new Map(usersSnap.docs.map((d) => [d.id, d.data()]));
      return auditSnap.docs
        .map((d) => {
          const a = d.data();
          const changer = a.changedBy ? userMap.get(String(a.changedBy)) : null;
          return {
            id: d.id,
            userName: String(a.userName ?? a.userId ?? ''),
            changedByName: String(changer?.fullName ?? a.changedBy ?? 'Sistem'),
            action: String(a.action ?? ''),
            role: String(a.role ?? ''),
            department: null,
            changedAt: toIso(a.changedAt ?? a.createdAt),
          };
        })
        .sort((a, b) => b.changedAt.localeCompare(a.changedAt)) as unknown as T;
    }
  }

  throw new Error(`Desteklenmeyen Firestore API yolu: ${method} ${pathname}`);
}
