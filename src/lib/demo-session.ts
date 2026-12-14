import type { User } from 'firebase/auth';
import type { DbUserProfile } from '@/hooks/useAuth';

export type DemoPersona = 'shipper' | 'carrier' | 'fleet';

export interface DemoSessionRecord {
  isDemo: true;
  persona: DemoPersona;
  profile: DbUserProfile;
  demoBalanceTry: number;
  createdAt: string;
}

export interface DemoPersonaDescriptor {
  persona: DemoPersona;
  badgeTr: string;
  badgeEn: string;
  buttonTitleTr: string;
  buttonTitleEn: string;
  shortTitleTr: string;
  shortTitleEn: string;
  descriptionTr: string;
  descriptionEn: string;
  landingRoute: string;
  demoBalanceTry: number;
  profile: DbUserProfile;
}

const DEMO_SESSION_STORAGE_KEY = 'yukdeposu_demo_session_v1';
export const DEMO_SANDBOX_STORAGE_KEY = 'yukdeposu_demo_sandbox_v1';

export const DEMO_PERSONAS: Record<DemoPersona, DemoPersonaDescriptor> = {
  shipper: {
    persona: 'shipper',
    badgeTr: 'Demo Yük Veren',
    badgeEn: 'Demo Shipper',
    buttonTitleTr: 'Demo Yük Veren (Müşteri) Olarak Gir',
    buttonTitleEn: 'Enter as Demo Shipper (Customer)',
    shortTitleTr: 'Demo Yük Veren (Müşteri)',
    shortTitleEn: 'Demo Shipper (Customer)',
    descriptionTr:
      'Örnek kurumsal yük ilanı açın, gelen ters ihale tekliflerini karşılaştırın ve akıllı asistanı test edin.',
    descriptionEn:
      'Post sample freight requests, compare incoming reverse-auction bids, and test the AI assistant.',
    landingRoute: '/panel',
    demoBalanceTry: 125000,
    profile: {
      id: 'demo-shipper',
      uid: 'demo-shipper',
      email: 'demo.musteri@yukdeposu.demo',
      role: 'musteri',
      companyId: null,
      rating: 4.9,
      department: null,
      fullName: 'Ahmet Yılmaz (Demo)',
      phone: '+90 532 100 20 30',
      companyName: 'Anadolu Sanayi ve Ticaret A.Ş. (Demo)',
      taxNo: '1234567890',
      taxOffice: 'İstanbul Büyük Mükellefler',
      address: 'İkitelli OSB Mah. Atatürk Bulvarı No:42 Başakşehir / İstanbul',
      driverCode: null,
      linkedDriverId: null,
      pairedDeviceId: null,
      fcmToken: null,
      documentsVerified: true,
      srcApproved: false,
      psikoteknikApproved: false,
      ruhsatK1K2Approved: false,
      isCorporateVerified: true,
      taxCertificateFileName: 'anadolu_sanayi_vergi_levhasi_demo.pdf',
      taxCertificateUploadedAt: '2026-01-15T09:00:00.000Z',
      bankAccountHolder: 'Anadolu Sanayi ve Ticaret A.Ş.',
      bankName: 'Türkiye Garanti Bankası',
      iban: 'TR440006200012300006298765',
    },
  },
  carrier: {
    persona: 'carrier',
    badgeTr: 'Demo Taşıyıcı / Sürücü',
    badgeEn: 'Demo Carrier / Driver',
    buttonTitleTr: 'Demo Taşıyıcı / Sürücü Olarak Gir',
    buttonTitleEn: 'Enter as Demo Carrier / Driver',
    shortTitleTr: 'Demo Taşıyıcı / Sürücü',
    shortTitleEn: 'Demo Carrier / Driver',
    descriptionTr:
      'Belgeleri onaylı taşıyıcı profiliyle ihale havuzuna girin, teklif verin ve güzergaha uygun dönüş yükü arayın.',
    descriptionEn:
      'Browse the load pool with verified carrier credentials, place bids, and search matching return loads.',
    landingRoute: '/talepler?scope=open',
    demoBalanceTry: 48750,
    profile: {
      id: 'demo-carrier',
      uid: 'demo-carrier',
      email: 'demo.tasiyici@yukdeposu.demo',
      role: 'surucu',
      companyId: null,
      rating: 4.92,
      department: null,
      fullName: 'Mehmet Kaya (Demo)',
      phone: '+90 533 410 55 80',
      companyName: 'Kaya Nakliyat — Bağımsız Taşıyıcı (Demo)',
      taxNo: '3456789012',
      taxOffice: 'Gebze Vergi Dairesi',
      address: 'GOSB Lojistik Merkezi Gebze / Kocaeli',
      driverCode: 'DRV-DEMO01',
      linkedDriverId: null,
      pairedDeviceId: null,
      fcmToken: null,
      documentsVerified: true,
      srcApproved: true,
      psikoteknikApproved: true,
      ruhsatK1K2Approved: true,
      isCorporateVerified: true,
      taxCertificateFileName: 'kaya_nakliyat_k1_vergi_demo.pdf',
      taxCertificateUploadedAt: '2026-01-12T10:30:00.000Z',
      bankAccountHolder: 'Mehmet Kaya',
      bankName: 'T.C. Ziraat Bankası',
      iban: 'TR330001001234567890123456',
    },
  },
  fleet: {
    persona: 'fleet',
    badgeTr: 'Demo Lojistik Şirketi (Filo)',
    badgeEn: 'Demo Logistics Company (Fleet)',
    buttonTitleTr: 'Demo Lojistik Şirketi (Filo) Olarak Gir',
    buttonTitleEn: 'Enter as Demo Logistics Fleet',
    shortTitleTr: 'Demo Lojistik Şirketi (Filo)',
    shortTitleEn: 'Demo Logistics Fleet',
    descriptionTr:
      'Filo araçlarını ve alt sürücü atamalarını yönetin; araç bazlı finans kartları ve Kar/Zarar raporlarını inceleyin.',
    descriptionEn:
      'Manage fleet vehicles, sub-driver assignments, vehicle finance cards, and live P&L reports.',
    landingRoute: '/tasiyici',
    demoBalanceTry: 342800,
    profile: {
      id: 'demo-fleet',
      uid: 'demo-fleet',
      email: 'demo.filo@yukdeposu.demo',
      role: 'tasiyici',
      companyId: null,
      rating: 4.96,
      department: null,
      fullName: 'Selin Demir (Demo)',
      phone: '+90 530 920 11 40',
      companyName: 'Marmara Ekspres Lojistik A.Ş. (Demo)',
      taxNo: '8901234567',
      taxOffice: 'Kozyatağı Vergi Dairesi',
      address: 'Orhanlı Lojistik Üssü Tuzla / İstanbul',
      driverCode: null,
      linkedDriverId: null,
      pairedDeviceId: null,
      fcmToken: null,
      documentsVerified: true,
      srcApproved: true,
      psikoteknikApproved: true,
      ruhsatK1K2Approved: true,
      isCorporateVerified: true,
      taxCertificateFileName: 'marmara_ekspres_vergi_k1_demo.pdf',
      taxCertificateUploadedAt: '2026-01-10T08:15:00.000Z',
      bankAccountHolder: 'Marmara Ekspres Lojistik A.Ş.',
      bankName: 'Türkiye İş Bankası',
      iban: 'TR640006400000112345678901',
    },
  },
};

export const DEMO_PERSONA_LIST: DemoPersonaDescriptor[] = [
  DEMO_PERSONAS.shipper,
  DEMO_PERSONAS.carrier,
  DEMO_PERSONAS.fleet,
];

export function getDemoLandingRoute(persona: DemoPersona): string {
  return DEMO_PERSONAS[persona].landingRoute;
}

export function getStoredDemoSession(): DemoSessionRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(DEMO_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DemoSessionRecord>;
    if (
      parsed &&
      parsed.isDemo === true &&
      (parsed.persona === 'shipper' || parsed.persona === 'carrier' || parsed.persona === 'fleet') &&
      parsed.profile &&
      typeof parsed.profile.uid === 'string'
    ) {
      return parsed as DemoSessionRecord;
    }
    return null;
  } catch {
    return null;
  }
}

export function isDemoSessionActive(): boolean {
  return getStoredDemoSession() !== null;
}

export function createDemoSession(persona: DemoPersona): DemoSessionRecord {
  const cfg = DEMO_PERSONAS[persona];
  const record: DemoSessionRecord = {
    isDemo: true,
    persona,
    profile: { ...cfg.profile },
    demoBalanceTry: cfg.demoBalanceTry,
    createdAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(DEMO_SESSION_STORAGE_KEY, JSON.stringify(record));
    } catch {
      // ignore storage errors
    }
  }
  return record;
}

export function updateStoredDemoProfile(
  patch: Partial<DbUserProfile>
): DemoSessionRecord | null {
  const current = getStoredDemoSession();
  if (!current) return null;
  const updated: DemoSessionRecord = {
    ...current,
    profile: {
      ...current.profile,
      ...patch,
      // Never allow demo users to escalate to admin or change synthetic uid
      id: current.profile.id,
      uid: current.profile.uid,
      role: current.profile.role,
    },
  };
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(DEMO_SESSION_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore storage errors
    }
  }
  return updated;
}

export function clearStoredDemoSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(DEMO_SESSION_STORAGE_KEY);
    window.sessionStorage.removeItem(DEMO_SANDBOX_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function createSyntheticDemoFirebaseUser(profile: DbUserProfile): User {
  const synthetic = {
    uid: profile.uid,
    email: profile.email,
    displayName: profile.fullName,
    phoneNumber: profile.phone,
    photoURL: null,
    emailVerified: true,
    isAnonymous: true,
    tenantId: null,
    providerId: 'demo',
    providerData: [],
    metadata: {
      creationTime: new Date().toISOString(),
      lastSignInTime: new Date().toISOString(),
    },
    refreshToken: '',
    delete: async () => {},
    getIdToken: async () => 'demo-session-token',
    getIdTokenResult: async () => ({
      token: 'demo-session-token',
      authTime: new Date().toISOString(),
      issuedAtTime: new Date().toISOString(),
      expirationTime: new Date(Date.now() + 3600_000).toISOString(),
      signInProvider: 'anonymous',
      signInSecondFactor: null,
      claims: { demo: true },
    }),
    reload: async () => {},
    toJSON: () => ({ uid: profile.uid, email: profile.email, isAnonymous: true }),
  };
  return synthetic as unknown as User;
}
