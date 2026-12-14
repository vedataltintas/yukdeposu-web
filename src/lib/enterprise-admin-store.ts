/**
 * Kurumsal Süper Yönetici Paneli (Enterprise Admin Dashboard) Veri Modeli ve Durum Yönetimi
 * Tüm departmanlar, RBAC yetkileri, sözleşme versiyonları, uyuşmazlık/escrow kararları,
 * komisyon/hak ediş, KYC evrak süre takibi, CMS/Ticket ve değiştirilemez denetim günlüğü.
 */

import {
  DEFAULT_SERVICE_CONTRACT_HTML,
  computeContractSha256,
  formatTurkishDate,
  sanitizeContractHtml,
} from '@/lib/service-contract';
import {
  formatCurrencyWhole,
  getActiveCurrency,
  type AppCurrency,
} from '@/lib/currency';

export type AdminModuleKey =
  | 'executive'
  | 'rbac'
  | 'legal'
  | 'disputes'
  | 'finance'
  | 'kyc'
  | 'cms'
  | 'audit'
  | 'dispatch'
  | 'livemap'
  | 'loads'
  | 'carriers_customers';

export type PermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'approve';

export type PermissionScopeKey =
  | 'executive'
  | 'rbac'
  | 'legal'
  | 'disputes'
  | 'finance'
  | 'kyc'
  | 'marketing'
  | 'tech_support'
  | 'cms'
  | 'audit';

export type DepartmentKey =
  | 'super_admin'
  | 'muhasebe'
  | 'operasyon'
  | 'hukuk'
  | 'pazarlama'
  | 'yazilim'
  | string;

export interface DepartmentDefinition {
  id: string;
  key: DepartmentKey;
  name: string;
  description: string;
  headTitle: string;
  defaultPermissions: Record<PermissionScopeKey, Record<PermissionAction, boolean>>;
  createdAt: string;
}

export interface StaffMember {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  departmentKey: DepartmentKey;
  title: string;
  status: 'aktif' | 'donduruldu';
  twoFactorRequired: boolean;
  twoFactorEnabled: boolean;
  lastPasswordResetAt: string | null;
  lastLoginAt: string;
  permissions: Record<PermissionScopeKey, Record<PermissionAction, boolean>>;
  createdAt: string;
}

export type LegalDocType =
  | 'hizmet_sozlesmesi'
  | 'tasima_irsaliyesi'
  | 'kvkk'
  | 'uyelik_sozlesmesi'
  | 'iptal_iade';

export interface LegalTemplateVersion {
  version: string; // ör. v1.0, v1.1, v1.2
  title: string;
  contentHtml: string;
  changeNote: string;
  updatedBy: string;
  updatedAt: string;
  signedTenderCount: number;
}

export interface LegalDocumentRecord {
  docType: LegalDocType;
  label: string;
  description: string;
  currentVersion: string;
  versions: LegalTemplateVersion[];
}

export interface DisputeEvidenceItem {
  id: string;
  uploadedBy: 'musteri' | 'tasiyici' | 'yonetici';
  uploaderName: string;
  kind: 'hasarli_yuk' | 'gec_teslimat' | 'kantar_fisi' | 'teslim_fisi' | 'diger';
  title: string;
  description: string;
  fileCode: string;
  uploadedAt: string;
}

export interface DisputeMessageItem {
  id: string;
  senderRole: 'musteri' | 'tasiyici' | 'yonetici';
  senderName: string;
  content: string;
  createdAt: string;
}

export interface BackupBidderOption {
  bidId: string;
  carrierId: string;
  carrierName: string;
  plate: string;
  price: number;
  rating: number;
}

export interface DisputeCase {
  id: string;
  caseNo: string;
  requestCode: string;
  tripCode: string;
  loadTitle: string;
  route: string;
  customerName: string;
  carrierName: string;
  carrierPlate: string;
  agreedPrice: number;
  revisedPrice: number | null;
  escrowFrozen: boolean;
  escrowAmount: number;
  status:
    | 'uyusmazlik_incelemesinde'
    | 'ek_kanit_bekleniyor'
    | 'iptal_edildi'
    | 'revize_edildi'
    | 'yedek_tasiyiciya_devredildi'
    | 'manuel_tamamlandi';
  openedBy: 'musteri' | 'tasiyici';
  reasonCategory: 'hasar' | 'gecikme' | 'arac_arizasi' | 'bekleme_demuraj' | 'teslimat_onay_eksik';
  summary: string;
  penaltyRatePercent: number;
  appliedPenaltyAmount: number | null;
  faultyParty: 'musteri' | 'tasiyici' | null;
  resolutionNote: string | null;
  contractVersionAtSigning: string;
  signedDeliverySlipAvailable: boolean;
  backupBid: BackupBidderOption | null;
  evidences: DisputeEvidenceItem[];
  messages: DisputeMessageItem[];
  openedAt: string;
  resolvedAt: string | null;
}

export interface CommissionRule {
  id: string;
  name: string;
  scopeType: 'genel' | 'yuk_tipi' | 'uye_segmenti';
  targetKey: string;
  ratePercent: number;
  active: boolean;
}

export interface CarrierPayoutRecord {
  id: string;
  requestCode: string;
  loadTitle: string;
  carrierName: string;
  iban: string;
  grossAmount: number;
  commissionRate: number;
  commissionAmount: number;
  vatRate: number;
  vatAmount: number;
  withholdingAmount: number; // KDV Tevkifat (2/10)
  netPayable: number;
  status: 'emanette_bekliyor' | 'itiraz_kilitli' | 'onaylandi' | 'odendi';
  receiptNo: string | null;
  receiptFileName: string | null;
  accounted: boolean;
  approvedBy: string | null;
  approvedAt: string | null;
  disputeCaseNo: string | null;
  deliveredAt: string;
}

export interface KycDocumentEntry {
  id: string;
  docType:
    | 'vergi_levhasi'
    | 'yetki_belgesi'
    | 'src_belgesi'
    | 'psikoteknik'
    | 'arac_ruhsati'
    | 'sigorta_policesi';
  label: string;
  documentNo: string;
  expiresAt: string | null; // YYYY-MM-DD
  status: 'onayli' | 'bekliyor' | 'eksik' | 'suresi_doldu';
  lastNote: string | null;
}

export interface KycMemberRecord {
  id: string;
  memberName: string;
  memberType: 'lojistik_sirketi' | 'bireysel_surucu' | 'musteri';
  segment: 'VIP' | 'Standart';
  taxId: string;
  phone: string;
  vehiclePlate: string | null;
  rating: number;
  completedTrips: number;
  accountStatus: 'aktif' | 'gecici_kisitli' | 'kara_liste';
  biddingSuspended: boolean;
  suspensionReason: string | null;
  documents: KycDocumentEntry[];
  registeredAt: string;
}

export interface GrowthCampaign {
  id: string;
  name: string;
  kind: 'indirim_kuponu' | 'komisyon_muafiyeti' | 'referans_kodu';
  code: string;
  discountText: string;
  usageCount: number;
  maxUsage: number;
  validUntil: string;
  active: boolean;
}

export interface ScheduledAnnouncement {
  id: string;
  title: string;
  body: string;
  channels: Array<'push' | 'sms' | 'eposta'>;
  audience: 'tum_uyeler' | 'tasiyicilar' | 'musteriler' | 'vip_uyeler';
  scheduledFor: string;
  status: 'planlandi' | 'gonderildi';
}

export interface SystemHealthService {
  id: string;
  name: string;
  provider: string;
  status: 'aktif' | 'yavas' | 'kesinti';
  uptimePercent: number;
  lastCheckedAt: string;
}

export interface SystemErrorLog {
  id: string;
  code: string;
  service: string;
  severity: 'uyari' | 'hata' | 'kritik';
  message: string;
  occurredAt: string;
  resolved: boolean;
}

export interface VehicleTypeConfig {
  id: string;
  code: string;
  name: string;
  capacityRange: string;
  active: boolean;
}

export interface CargoCategoryConfig {
  id: string;
  code: string;
  name: string;
  requiresColdChain: boolean;
  active: boolean;
}

export interface SupportTicket {
  id: string;
  ticketNo: string;
  requesterName: string;
  requesterRole: 'Müşteri' | 'Lojistik Şirketi' | 'Bireysel Sürücü';
  subject: string;
  message: string;
  priority: 'dusuk' | 'orta' | 'yuksek' | 'acil';
  departmentKey: DepartmentKey;
  status: 'acik' | 'islemde' | 'cozuldu';
  replies: Array<{ id: string; author: string; text: string; createdAt: string }>;
  createdAt: string;
}

export interface ImmutableAuditEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorDepartment: string;
  module: string;
  actionSummary: string;
  targetRef: string;
  ipAddress: string;
  integrityHash: string;
}

export interface EnterpriseAdminState {
  activeStaffId: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  globalTwoFactorEnforced: boolean;
  defaultPenaltyRatePercent: number;
  departments: DepartmentDefinition[];
  staff: StaffMember[];
  legalDocuments: LegalDocumentRecord[];
  disputes: DisputeCase[];
  commissionRules: CommissionRule[];
  payouts: CarrierPayoutRecord[];
  kycMembers: KycMemberRecord[];
  campaigns: GrowthCampaign[];
  announcements: ScheduledAnnouncement[];
  apiServices: SystemHealthService[];
  errorLogs: SystemErrorLog[];
  vehicleTypes: VehicleTypeConfig[];
  cargoCategories: CargoCategoryConfig[];
  tickets: SupportTicket[];
  auditLogs: ImmutableAuditEntry[];
}

export const PERMISSION_SCOPES: Array<{ key: PermissionScopeKey; label: string }> = [
  { key: 'executive', label: 'Genel Bakış & Raporlar' },
  { key: 'rbac', label: 'Departman & Personel RBAC' },
  { key: 'legal', label: 'Sözleşme & Yasal Metinler' },
  { key: 'disputes', label: 'İtiraz & Uyuşmazlık Merkezi' },
  { key: 'finance', label: 'Finans, Escrow & Hak Ediş' },
  { key: 'kyc', label: 'Kullanıcı, Filo & KYC' },
  { key: 'marketing', label: 'Pazarlama & Kampanyalar' },
  { key: 'tech_support', label: 'Teknik Destek & API' },
  { key: 'cms', label: 'Sistem Tanımları & Ticket' },
  { key: 'audit', label: 'Güvenlik Günlüğü (Audit)' },
];

export const PERMISSION_ACTIONS: Array<{ key: PermissionAction; label: string }> = [
  { key: 'view', label: 'Görüntüle' },
  { key: 'create', label: 'Ekle' },
  { key: 'edit', label: 'Düzenle' },
  { key: 'delete', label: 'Sil' },
  { key: 'approve', label: 'Onayla' },
];

export const LEGAL_SHORTCODES: Array<{ token: string; label: string }> = [
  { token: '{{SOZLESME_TARIHI}}', label: 'Sözleşme Tarihi' },
  { token: '{{MUSTERI_UNVAN}}', label: 'Müşteri Unvanı' },
  { token: '{{MUSTERI_VERGI_DAIRESI_NO}}', label: 'Müşteri Vergi/TCKN' },
  { token: '{{MUSTERI_ADRES}}', label: 'Müşteri Adresi' },
  { token: '{{TASIYICI_UNVAN}}', label: 'Taşıyıcı Unvanı' },
  { token: '{{TASIYICI_VERGI_TCKN}}', label: 'Taşıyıcı Vergi/TCKN' },
  { token: '{{TASIYICI_PLAKA}}', label: 'Taşıyıcı Plakası' },
  { token: '{{IHALE_TUTARI}}', label: 'İhale Tutarı' },
  { token: '{{TEKLIF_TUTARI}}', label: 'Kabul Edilen Teklif Tutarı' },
  { token: '{{YUKLEME_ADRESI}}', label: 'Yükleme Adresi' },
  { token: '{{BOSALTMA_ADRESI}}', label: 'Boşaltma Adresi' },
  { token: '{{TESLIM_TARIHI}}', label: 'Teslim Tarihi' },
  { token: '{{YUK_CINSI}}', label: 'Yük Cinsi' },
  { token: '{{YUK_AGIRLIK}}', label: 'Yük Ağırlığı' },
  { token: '{{TALEP_ID}}', label: 'Talep ID' },
];

const ENTERPRISE_STORAGE_KEY = 'yukdeposu_enterprise_admin_state_v1';

function buildPermSet(
  config: Partial<Record<PermissionScopeKey, Partial<Record<PermissionAction, boolean>>>>
): Record<PermissionScopeKey, Record<PermissionAction, boolean>> {
  const out = {} as Record<PermissionScopeKey, Record<PermissionAction, boolean>>;
  for (const s of PERMISSION_SCOPES) {
    const partial = config[s.key] ?? {};
    out[s.key] = {
      view: Boolean(partial.view),
      create: Boolean(partial.create),
      edit: Boolean(partial.edit),
      delete: Boolean(partial.delete),
      approve: Boolean(partial.approve),
    };
  }
  return out;
}

function fullPermSet(): Record<PermissionScopeKey, Record<PermissionAction, boolean>> {
  const out = {} as Record<PermissionScopeKey, Record<PermissionAction, boolean>>;
  for (const s of PERMISSION_SCOPES) {
    out[s.key] = { view: true, create: true, edit: true, delete: true, approve: true };
  }
  return out;
}

export function isDocumentExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  const parsed = new Date(`${expiresAt}T23:59:59`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.getTime() < Date.now();
}

export function daysUntilExpiry(expiresAt: string | null): number | null {
  if (!expiresAt) return null;
  const parsed = new Date(`${expiresAt}T23:59:59`);
  if (Number.isNaN(parsed.getTime())) return null;
  return Math.ceil((parsed.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

export function createInitialEnterpriseAdminState(): EnterpriseAdminState {
  const departments: DepartmentDefinition[] = [
    {
      id: 'dept-super',
      key: 'super_admin',
      name: 'Süper Yönetici',
      description: 'Tüm operasyonel, finansal, hukuki ve teknik modüllerde tam kontrol yetkisi.',
      headTitle: 'Genel Müdür / Platform Sahibi',
      defaultPermissions: fullPermSet(),
      createdAt: '2026-01-10T09:00:00.000Z',
    },
    {
      id: 'dept-muhasebe',
      key: 'muhasebe',
      name: 'Muhasebe ve Finans Departmanı',
      description: 'Fatura kesimi, komisyon denetimi, taşıyıcı hak ediş onayları, KDV/tevkifat ve cari ekstreler.',
      headTitle: 'Finans Direktörü',
      defaultPermissions: buildPermSet({
        executive: { view: true },
        finance: { view: true, create: true, edit: true, approve: true },
        disputes: { view: true },
        audit: { view: true },
      }),
      createdAt: '2026-01-12T09:00:00.000Z',
    },
    {
      id: 'dept-operasyon',
      key: 'operasyon',
      name: 'Operasyon ve Saha Denetimi',
      description: 'Yük ilanı yayına alma denetimi, KYC/filo evrak inceleme, belge onayı ve eksik evrak bildirimi.',
      headTitle: 'Operasyon Müdürü',
      defaultPermissions: buildPermSet({
        executive: { view: true },
        kyc: { view: true, create: true, edit: true, approve: true },
        disputes: { view: true, edit: true },
        cms: { view: true, edit: true },
      }),
      createdAt: '2026-01-12T09:15:00.000Z',
    },
    {
      id: 'dept-hukuk',
      key: 'hukuk',
      name: 'Uyuşmazlık ve Hukuk Birimi',
      description: 'İtiraz dosyaları, ek kanıt talepleri, cayma bedeli kararları, sözleşme ve yasal metin güncellemeleri.',
      headTitle: 'Baş Hukuk Müşaviri',
      defaultPermissions: buildPermSet({
        executive: { view: true },
        legal: { view: true, create: true, edit: true, approve: true },
        disputes: { view: true, create: true, edit: true, approve: true },
        audit: { view: true },
      }),
      createdAt: '2026-01-12T09:30:00.000Z',
    },
    {
      id: 'dept-pazarlama',
      key: 'pazarlama',
      name: 'Pazarlama ve Büyüme (Growth)',
      description: 'İndirim kuponları, ilk yüklemeye özel komisyon muafiyeti, referans kodları ve push/SMS/e-posta duyuruları.',
      headTitle: 'Büyüme Lideri',
      defaultPermissions: buildPermSet({
        executive: { view: true },
        marketing: { view: true, create: true, edit: true, delete: true, approve: true },
        cms: { view: true, create: true, edit: true },
      }),
      createdAt: '2026-01-15T10:00:00.000Z',
    },
    {
      id: 'dept-yazilim',
      key: 'yazilim',
      name: 'Yazılım ve Teknik Destek',
      description: 'Sistem hata logları, API entegrasyon izleme, bakım modu yönetimi ve teknik destek ticket çözümü.',
      headTitle: 'Teknik Altyapı Lideri',
      defaultPermissions: buildPermSet({
        executive: { view: true },
        tech_support: { view: true, create: true, edit: true, approve: true },
        cms: { view: true, create: true, edit: true, delete: true },
        audit: { view: true },
      }),
      createdAt: '2026-01-15T10:30:00.000Z',
    },
  ];

  const staff: StaffMember[] = [
    {
      id: 'stf-super-1',
      fullName: 'Süper Yönetici (Merkez)',
      email: 'pedroalenzinho@gmail.com',
      phone: '+90 212 444 90 01',
      departmentKey: 'super_admin',
      title: 'Platform Süper Yöneticisi',
      status: 'aktif',
      twoFactorRequired: true,
      twoFactorEnabled: true,
      lastPasswordResetAt: null,
      lastLoginAt: '2026-12-07T02:10:00.000Z',
      permissions: fullPermSet(),
      createdAt: '2026-01-10T09:00:00.000Z',
    },
    {
      id: 'stf-fin-1',
      fullName: 'Ahmet Yılmaz',
      email: 'ahmet.yilmaz@yukdeposu.com.tr',
      phone: '+90 532 411 22 08',
      departmentKey: 'muhasebe',
      title: 'Kıdemli Finans ve Hak Ediş Uzmanı',
      status: 'aktif',
      twoFactorRequired: true,
      twoFactorEnabled: true,
      lastPasswordResetAt: null,
      lastLoginAt: '2026-12-07T01:40:00.000Z',
      permissions: departments[1].defaultPermissions,
      createdAt: '2026-02-04T10:00:00.000Z',
    },
    {
      id: 'stf-ops-1',
      fullName: 'Selin Kaya',
      email: 'selin.kaya@yukdeposu.com.tr',
      phone: '+90 533 618 44 19',
      departmentKey: 'operasyon',
      title: 'Saha Denetim ve KYC Sorumlusu',
      status: 'aktif',
      twoFactorRequired: true,
      twoFactorEnabled: true,
      lastPasswordResetAt: null,
      lastLoginAt: '2026-12-07T01:15:00.000Z',
      permissions: departments[2].defaultPermissions,
      createdAt: '2026-02-11T11:20:00.000Z',
    },
    {
      id: 'stf-law-1',
      fullName: 'Av. Burak Demir',
      email: 'burak.demir@yukdeposu.com.tr',
      phone: '+90 535 729 10 54',
      departmentKey: 'hukuk',
      title: 'Uyuşmazlık ve Sözleşme Hukukçusu',
      status: 'aktif',
      twoFactorRequired: true,
      twoFactorEnabled: true,
      lastPasswordResetAt: null,
      lastLoginAt: '2026-12-06T22:50:00.000Z',
      permissions: departments[3].defaultPermissions,
      createdAt: '2026-03-01T09:00:00.000Z',
    },
    {
      id: 'stf-mkt-1',
      fullName: 'Zeynep Arslan',
      email: 'zeynep.arslan@yukdeposu.com.tr',
      phone: '+90 542 809 31 66',
      departmentKey: 'pazarlama',
      title: 'Büyüme ve Kampanya Yöneticisi',
      status: 'aktif',
      twoFactorRequired: false,
      twoFactorEnabled: true,
      lastPasswordResetAt: null,
      lastLoginAt: '2026-12-06T18:30:00.000Z',
      permissions: departments[4].defaultPermissions,
      createdAt: '2026-04-18T14:00:00.000Z',
    },
    {
      id: 'stf-tech-1',
      fullName: 'Emre Çetin',
      email: 'emre.cetin@yukdeposu.com.tr',
      phone: '+90 538 905 71 23',
      departmentKey: 'yazilim',
      title: 'Sistem ve Entegrasyon Mühendisi',
      status: 'aktif',
      twoFactorRequired: true,
      twoFactorEnabled: true,
      lastPasswordResetAt: null,
      lastLoginAt: '2026-12-07T02:05:00.000Z',
      permissions: departments[5].defaultPermissions,
      createdAt: '2026-02-20T08:45:00.000Z',
    },
  ];

  const legalDocuments: LegalDocumentRecord[] = [
    {
      docType: 'hizmet_sozlesmesi',
      label: 'Hizmet Sözleşmesi',
      description: 'Kabul edilen ihalelerde taraflara otomatik oluşturulan 12 maddelik ana taşıma sözleşmesi.',
      currentVersion: 'v1.2',
      versions: [
        {
          version: 'v1.2',
          title: 'Lojistik ve Taşıma Hizmet Sözleşmesi',
          contentHtml: DEFAULT_SERVICE_CONTRACT_HTML,
          changeNote: 'Demuraj bekleme ve dijital onay zaman damgası hükümleri güncellendi.',
          updatedBy: 'Süper Yönetici (Merkez)',
          updatedAt: '2026-12-06T16:40:00.000Z',
          signedTenderCount: 18,
        },
        {
          version: 'v1.1',
          title: 'Lojistik ve Taşıma Hizmet Sözleşmesi',
          contentHtml: DEFAULT_SERVICE_CONTRACT_HTML,
          changeNote: 'K1/L1 yetki belgesi doğrulama ve CMR sigorta poliçesi ibraz maddesi eklendi.',
          updatedBy: 'Av. Burak Demir',
          updatedAt: '2026-11-12T11:20:00.000Z',
          signedTenderCount: 42,
        },
      ],
    },
    {
      docType: 'tasima_irsaliyesi',
      label: 'Taşıma İrsaliyesi / Teslim Tutanağı',
      description: 'Yükleme ve boşaltma noktalarında imzalanan dijital sevk ve teslim tesellüm belgesi şablonu.',
      currentVersion: 'v1.1',
      versions: [
        {
          version: 'v1.1',
          title: 'Dijital Taşıma İrsaliyesi ve Teslim Tesellüm Tutanağı',
          contentHtml: `<h1>TAŞIMA İRSALİYESİ VE TESLİM TESELLÜM TUTANAĞI</h1>
<p><strong>Düzenleme Tarihi:</strong> {{SOZLESME_TARIHI}} · <strong>Talep ID:</strong> {{TALEP_ID}}</p>
<h2>1. GÖNDERİCİ VE TAŞIYICI BİLGİLERİ</h2>
<ul>
  <li><strong>Yük Sahibi (Müşteri):</strong> {{MUSTERI_UNVAN}} ({{MUSTERI_VERGI_DAIRESI_NO}})</li>
  <li><strong>Taşıyıcı:</strong> {{TASIYICI_UNVAN}} · <strong>Araç Plakası:</strong> {{TASIYICI_PLAKA}}</li>
</ul>
<h2>2. SEVKİYAT VE YÜK BİLGİLERİ</h2>
<ul>
  <li><strong>Yükleme Noktası:</strong> {{YUKLEME_ADRESI}}</li>
  <li><strong>Teslim Noktası:</strong> {{BOSALTMA_ADRESI}}</li>
  <li><strong>Yük Cinsi ve Ağırlığı:</strong> {{YUK_CINSI}} — {{YUK_AGIRLIK}}</li>
  <li><strong>Teslim Tarihi:</strong> {{TESLIM_TARIHI}}</li>
</ul>
<h2>3. HASARSIZ TESLİM BEYANI</h2>
<p>Yukarıda detayları belirtilen emtia, taşıyıcı tarafından yükleme noktasından eksiksiz teslim alınmış ve varış noktasında alıcıya hasarsız olarak teslim edilmiştir.</p>`,
          changeNote: 'Kantar fişi ve alıcı teslim imzası alanı standartlaştırıldı.',
          updatedBy: 'Selin Kaya',
          updatedAt: '2026-11-28T09:15:00.000Z',
          signedTenderCount: 64,
        },
      ],
    },
    {
      docType: 'kvkk',
      label: 'KVKK Aydınlatma Metni',
      description: '6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında sürücü, müşteri ve GPS konum verisi aydınlatma metni.',
      currentVersion: 'v1.0',
      versions: [
        {
          version: 'v1.0',
          title: '6698 Sayılı KVKK Kapsamında Aydınlatma Metni',
          contentHtml: `<h1>KİŞİSEL VERİLERİN KORUNMASI (KVKK) AYDINLATMA METNİ</h1>
<p>YÜK DEPOSU Lojistik Teknolojileri A.Ş. olarak, 6698 sayılı Kişisel Verilerin Korunması Kanunu uyarınca müşterilerimizin, taşıyıcı şirket yetkililerinin ve sürücülerin kişisel verilerinin güvenliğine azami hassasiyet göstermekteyiz.</p>
<h2>1. İŞLENEN VERİ KATEGORİLERİ</h2>
<ul>
  <li>Kimlik ve iletişim bilgileri (Ad soyad, telefon, e-posta, TCKN/Vergi No)</li>
  <li>Mesleki yeterlilik ve filo belgeleri (SRC, Psikoteknik, Ehliyet, Ruhsat, K1/L1 Yetki Belgeleri)</li>
  <li>Aktif sefer süresince işlenen anlık GPS araç konum ve rota telemetri verileri</li>
</ul>
<h2>2. VERİ SAKLAMA VE HAKLARINIZ</h2>
<p>Kişisel verileriniz yalnızca taşıma sözleşmesinin ifası, yasal yükümlülüklerin yerine getirilmesi ve uyuşmazlık çözümü amaçlarıyla işlenir.</p>`,
          changeNote: 'İlk yürürlük sürümü yayınlandı.',
          updatedBy: 'Av. Burak Demir',
          updatedAt: '2026-10-01T08:00:00.000Z',
          signedTenderCount: 120,
        },
      ],
    },
    {
      docType: 'uyelik_sozlesmesi',
      label: 'Üyelik Sözleşmesi',
      description: 'Platforma kayıt olan Müşteri, Bireysel Sürücü ve Lojistik Şirketleri için genel kullanım şartları.',
      currentVersion: 'v1.0',
      versions: [
        {
          version: 'v1.0',
          title: 'YÜK DEPOSU Platform Üyelik ve Kullanım Sözleşmesi',
          contentHtml: `<h1>PLATFORM ÜYELİK VE KULLANIM SÖZLEŞMESİ</h1>
<p>İşbu sözleşme, YÜK DEPOSU dijital lojistik ve ters açık artırma platformuna üye olan <strong>{{MUSTERI_UNVAN}}</strong> / <strong>{{TASIYICI_UNVAN}}</strong> ile platform işletmecisi arasındaki hak ve yükümlülükleri düzenler.</p>
<h2>1. TERS AÇIK ARTIRMA VE TEKLİF BAĞLAYICILIĞI</h2>
<p>Platform üzerinden verilen tüm teklifler bağlayıcıdır. Müşteri tarafından kabul edilen teklif tutarı ({{IHALE_TUTARI}}) üzerinden dijital hizmet sözleşmesi otomatik olarak yürürlüğe girer.</p>
<h2>2. BELGE DOĞRULAMA VE KARA LİSTE</h2>
<p>Yetki belgesi, sigorta veya SRC süresi dolan araçların ihale teklif yetkisi otomatik olarak askıya alınır.</p>`,
          changeNote: 'Ters açık artırma bağlayıcılık maddesi eklendi.',
          updatedBy: 'Süper Yönetici (Merkez)',
          updatedAt: '2026-10-15T13:00:00.000Z',
          signedTenderCount: 95,
        },
      ],
    },
    {
      docType: 'iptal_iade',
      label: 'İptal ve İade Koşulları',
      description: 'İhale sonrası cayma bedeli, araç tedarik etmeme cezası ve emanet (Escrow) iade kuralları.',
      currentVersion: 'v1.1',
      versions: [
        {
          version: 'v1.1',
          title: 'İhale İptal, Cayma Bedeli ve Emanet (Escrow) İade Koşulları',
          contentHtml: `<h1>İPTAL, CAYMA BEDELİ VE İADE KOŞULLARI</h1>
<h2>1. EMANET (ESCROW) KORUMASI</h2>
<p>Kabul edilen ihale tutarı ({{IHALE_TUTARI}}) teslimat onaylanana kadar platform emanet hesabında tutulur. Herhangi bir itiraz durumunda ödeme transferi otomatik olarak dondurulur.</p>
<h2>2. CAYMA BEDELİ VE CEZAİ ŞART</h2>
<p>Yükleme saatine 12 saatten az kala haklı sebep olmaksızın iptal gerçekleştiren taraftan sistemde tanımlı cayma bedeli kesilerek mağdur tarafa aktarılır.</p>`,
          changeNote: 'Escrow otomatik dondurma prosedürü eklendi.',
          updatedBy: 'Av. Burak Demir',
          updatedAt: '2026-11-20T15:10:00.000Z',
          signedTenderCount: 31,
        },
      ],
    },
  ];

  const disputes: DisputeCase[] = [
    {
      id: 'dsp-1042',
      caseNo: 'ITR-2026-1042',
      requestCode: 'TLP-1042K8',
      tripCode: 'TRP-1042K8',
      loadTitle: '18 Palet Soğuk Zincir Süt Ürünleri · Komple Frigo',
      route: 'İstanbul (Tuzla) → İzmir (Kemalpaşa OSB)',
      customerName: 'Anadolu Gıda Sanayi A.Ş.',
      carrierName: 'Toros Nakliyat & Filo Ltd.',
      carrierPlate: '06 TRS 551',
      agreedPrice: 38500,
      revisedPrice: null,
      escrowFrozen: true,
      escrowAmount: 38500,
      status: 'uyusmazlik_incelemesinde',
      openedBy: 'musteri',
      reasonCategory: 'gecikme',
      summary: 'Müşteri, aracın yükleme noktasında 7 saat geciktiğini ve frigo ısı kayıt çizelgesinde sapma olduğunu belirterek itiraz açtı. Emanet ödeme otomatik donduruldu.',
      penaltyRatePercent: 15,
      appliedPenaltyAmount: null,
      faultyParty: null,
      resolutionNote: null,
      contractVersionAtSigning: 'v1.2',
      signedDeliverySlipAvailable: false,
      backupBid: {
        bidId: 'bid-bk-201',
        carrierId: 'usr-comp-1',
        carrierName: 'Marmara Ekspres Lojistik A.Ş.',
        plate: '34 MRM 104',
        price: 39800,
        rating: 4.9,
      },
      evidences: [
        {
          id: 'ev-1',
          uploadedBy: 'musteri',
          uploaderName: 'Anadolu Gıda Operasyon',
          kind: 'gec_teslimat',
          title: 'Depo Kapı Giriş Zaman Damgası Tutanağı',
          description: 'Planlanan yükleme: 08:00, Fiili araç girişi: 15:12 (7 saat 12 dk gecikme).',
          fileCode: 'KANIT-KAPI-1042.pdf',
          uploadedAt: '2026-12-06T16:05:00.000Z',
        },
        {
          id: 'ev-2',
          uploadedBy: 'tasiyici',
          uploaderName: 'Toros Nakliyat Dispeç',
          kind: 'diger',
          title: 'Osmangazi Köprüsü Trafik & Bakım Raporu',
          description: 'Araç lastik değişimi nedeniyle yol yardımı servis fişi eklendi.',
          fileCode: 'SERVIS-FISI-06TRS551.jpg',
          uploadedAt: '2026-12-06T17:20:00.000Z',
        },
      ],
      messages: [
        {
          id: 'dm-1',
          senderRole: 'musteri',
          senderName: 'Anadolu Gıda Sanayi A.Ş.',
          content: 'Soğuk zincir yükümüz rampada bekledi, alternatif araç veya gecikme kesintisi talep ediyoruz.',
          createdAt: '2026-12-06T16:10:00.000Z',
        },
        {
          id: 'dm-2',
          senderRole: 'tasiyici',
          senderName: 'Toros Nakliyat & Filo Ltd.',
          content: 'Yol yardım fişini yükledik, soğutucu ünite +4°C sabit kaldı. Ücret revizyonuna açığız.',
          createdAt: '2026-12-06T17:25:00.000Z',
        },
      ],
      openedAt: '2026-12-06T16:00:00.000Z',
      resolvedAt: null,
    },
    {
      id: 'dsp-1045',
      caseNo: 'ITR-2026-1045',
      requestCode: 'TLP-1045M3',
      tripCode: 'TRP-1045M3',
      loadTitle: '10 Palet CNC Torna Yedek Parça · Tenteli Kamyon',
      route: 'Bursa (Nilüfer) → Ankara (Ostim OSB)',
      customerName: 'Ege Makina İmalat Ltd.',
      carrierName: 'Murat Demir (Bireysel)',
      carrierPlate: '41 MRD 782',
      agreedPrice: 21400,
      revisedPrice: null,
      escrowFrozen: true,
      escrowAmount: 21400,
      status: 'ek_kanit_bekleniyor',
      openedBy: 'tasiyici',
      reasonCategory: 'teslimat_onay_eksik',
      summary: 'Sürücü yükü teslim etti ancak uygulama üzerinden teslimat onayını kapatmayı unuttu; alıcı kaşeli ve imzalı irsaliye sisteme yüklendi. Ayrıca yüklemede 4 saat bekleme (demuraj) bildirildi.',
      penaltyRatePercent: 15,
      appliedPenaltyAmount: null,
      faultyParty: null,
      resolutionNote: null,
      contractVersionAtSigning: 'v1.2',
      signedDeliverySlipAvailable: true,
      backupBid: {
        bidId: 'bid-bk-202',
        carrierId: 'usr-drv-ind-2',
        carrierName: 'Hasan Kaya (Bireysel)',
        plate: '16 HKY 409',
        price: 22900,
        rating: 4.6,
      },
      evidences: [
        {
          id: 'ev-3',
          uploadedBy: 'tasiyici',
          uploaderName: 'Murat Demir',
          kind: 'teslim_fisi',
          title: 'Alıcı Kaşeli ve İmzalı Teslim Tesellüm İrsaliyesi',
          description: 'Ostim OSB depo sorumlusu tarafından 06.12.2026 19:40 tarihinde eksiksiz teslim alındığı kaşelenmiştir.',
          fileCode: 'IRSALIYE-IMZALI-1045.jpg',
          uploadedAt: '2026-12-06T20:10:00.000Z',
        },
        {
          id: 'ev-4',
          uploadedBy: 'tasiyici',
          uploaderName: 'Murat Demir',
          kind: 'kantar_fisi',
          title: 'Çıkış Kantar Fişi (6.420 kg)',
          description: 'Beyan edilen ağırlıkla uyumlu kantar tartım belgesi.',
          fileCode: 'KANTAR-1045.pdf',
          uploadedAt: '2026-12-06T20:15:00.000Z',
        },
      ],
      messages: [
        {
          id: 'dm-3',
          senderRole: 'tasiyici',
          senderName: 'Murat Demir (Bireysel)',
          content: 'İmzalı teslim fişini yükledim. Telefon şarjım bittiği için uygulamadan kapatamadım, hak edişimin onaylanmasını rica ederim.',
          createdAt: '2026-12-06T20:18:00.000Z',
        },
      ],
      openedAt: '2026-12-06T20:05:00.000Z',
      resolvedAt: null,
    },
  ];

  const commissionRules: CommissionRule[] = [
    {
      id: 'com-genel',
      name: 'Genel Platform Komisyon Oranı',
      scopeType: 'genel',
      targetKey: 'Tümü',
      ratePercent: 8.0,
      active: true,
    },
    {
      id: 'com-parsiyel',
      name: 'Parsiyel Yük Komisyonu',
      scopeType: 'yuk_tipi',
      targetKey: 'Parsiyel',
      ratePercent: 9.5,
      active: true,
    },
    {
      id: 'com-komple',
      name: 'Komple Araç (FTL) Komisyonu',
      scopeType: 'yuk_tipi',
      targetKey: 'Komple',
      ratePercent: 7.5,
      active: true,
    },
    {
      id: 'com-soguk',
      name: 'Soğuk Zincir / Frigorifik Komisyonu',
      scopeType: 'yuk_tipi',
      targetKey: 'Soğuk Zincir',
      ratePercent: 8.5,
      active: true,
    },
    {
      id: 'com-agir',
      name: 'Ağır Nakliyat / Lowbed Komisyonu',
      scopeType: 'yuk_tipi',
      targetKey: 'Ağır Nakliyat',
      ratePercent: 6.5,
      active: true,
    },
    {
      id: 'com-vip',
      name: 'VIP Üye Segmenti İndirimli Oran',
      scopeType: 'uye_segmenti',
      targetKey: 'VIP',
      ratePercent: 5.5,
      active: true,
    },
    {
      id: 'com-std',
      name: 'Standart Üye Segmenti Oranı',
      scopeType: 'uye_segmenti',
      targetKey: 'Standart',
      ratePercent: 8.0,
      active: true,
    },
  ];

  const buildPayout = (p: {
    id: string;
    requestCode: string;
    loadTitle: string;
    carrierName: string;
    iban: string;
    grossAmount: number;
    commissionRate: number;
    status: CarrierPayoutRecord['status'];
    receiptNo?: string | null;
    accounted?: boolean;
    approvedBy?: string | null;
    approvedAt?: string | null;
    disputeCaseNo?: string | null;
    deliveredAt: string;
  }): CarrierPayoutRecord => {
    const commissionAmount = Math.round((p.grossAmount * p.commissionRate) / 100);
    const vatRate = 20;
    const vatAmount = Math.round((p.grossAmount * vatRate) / 100);
    // Karayolu yük taşımacılığında KDV tevkifatı (2/10)
    const withholdingAmount = Math.round(vatAmount * 0.2);
    const netPayable = p.grossAmount - commissionAmount;
    return {
      id: p.id,
      requestCode: p.requestCode,
      loadTitle: p.loadTitle,
      carrierName: p.carrierName,
      iban: p.iban,
      grossAmount: p.grossAmount,
      commissionRate: p.commissionRate,
      commissionAmount,
      vatRate,
      vatAmount,
      withholdingAmount,
      netPayable,
      status: p.status,
      receiptNo: p.receiptNo ?? null,
      receiptFileName: p.receiptNo ? `${p.receiptNo}.pdf` : null,
      accounted: Boolean(p.accounted),
      approvedBy: p.approvedBy ?? null,
      approvedAt: p.approvedAt ?? null,
      disputeCaseNo: p.disputeCaseNo ?? null,
      deliveredAt: p.deliveredAt,
    };
  };

  const payouts: CarrierPayoutRecord[] = [
    buildPayout({
      id: 'pay-1',
      requestCode: 'TLP-1039A4',
      loadTitle: 'İstanbul → Ankara 16 Palet Kuru Gıda',
      carrierName: 'Marmara Ekspres Lojistik A.Ş.',
      iban: 'TR44 0006 2001 4120 0006 2984 11',
      grossAmount: 29500,
      commissionRate: 5.5,
      status: 'emanette_bekliyor',
      deliveredAt: '2026-12-06T18:30:00.000Z',
    }),
    buildPayout({
      id: 'pay-2',
      requestCode: 'TLP-1041B9',
      loadTitle: 'Gebze → Bursa 12 Palet Otomotiv Parça',
      carrierName: 'Hasan Kaya (Bireysel)',
      iban: 'TR18 0001 0016 8451 2004 5001 02',
      grossAmount: 16800,
      commissionRate: 8.0,
      status: 'emanette_bekliyor',
      deliveredAt: '2026-12-06T21:10:00.000Z',
    }),
    buildPayout({
      id: 'pay-3',
      requestCode: 'TLP-1042K8',
      loadTitle: 'İstanbul → İzmir 18 Palet Soğuk Zincir',
      carrierName: 'Toros Nakliyat & Filo Ltd.',
      iban: 'TR72 0006 4000 0014 2180 9931 04',
      grossAmount: 38500,
      commissionRate: 8.5,
      status: 'itiraz_kilitli',
      disputeCaseNo: 'ITR-2026-1042',
      deliveredAt: '2026-12-06T16:00:00.000Z',
    }),
    buildPayout({
      id: 'pay-4',
      requestCode: 'TLP-1045M3',
      loadTitle: 'Bursa → Ankara 10 Palet CNC Parça',
      carrierName: 'Murat Demir (Bireysel)',
      iban: 'TR59 0004 6004 1288 8000 1842 90',
      grossAmount: 21400,
      commissionRate: 8.0,
      status: 'itiraz_kilitli',
      disputeCaseNo: 'ITR-2026-1045',
      deliveredAt: '2026-12-06T19:40:00.000Z',
    }),
    buildPayout({
      id: 'pay-5',
      requestCode: 'TLP-1033Z1',
      loadTitle: 'İzmir → Antalya 14 Palet Ambalaj',
      carrierName: 'Marmara Ekspres Lojistik A.Ş.',
      iban: 'TR44 0006 2001 4120 0006 2984 11',
      grossAmount: 34200,
      commissionRate: 5.5,
      status: 'odendi',
      receiptNo: 'DKT-2026-88412',
      accounted: true,
      approvedBy: 'Ahmet Yılmaz (Muhasebe)',
      approvedAt: '2026-12-05T15:10:00.000Z',
      deliveredAt: '2026-12-04T19:00:00.000Z',
    }),
  ];

  const kycMembers: KycMemberRecord[] = [
    {
      id: 'kyc-1',
      memberName: 'Marmara Ekspres Lojistik A.Ş.',
      memberType: 'lojistik_sirketi',
      segment: 'VIP',
      taxId: 'Pendik V.D. / 6120987450',
      phone: '+90 216 444 08 34',
      vehiclePlate: '34 MRM 104',
      rating: 4.9,
      completedTrips: 84,
      accountStatus: 'aktif',
      biddingSuspended: false,
      suspensionReason: null,
      registeredAt: '2026-03-14T10:00:00.000Z',
      documents: [
        {
          id: 'doc-1',
          docType: 'vergi_levhasi',
          label: 'Vergi Levhası (2026)',
          documentNo: 'VL-34-6120987450',
          expiresAt: '2027-05-31',
          status: 'onayli',
          lastNote: null,
        },
        {
          id: 'doc-2',
          docType: 'yetki_belgesi',
          label: 'K1 / L1 Yetki Belgesi',
          documentNo: 'U-NET-340981',
          expiresAt: '2028-03-20',
          status: 'onayli',
          lastNote: null,
        },
        {
          id: 'doc-3',
          docType: 'sigorta_policesi',
          label: 'Taşıyıcı Mali Sorumluluk (FFL/CMR) Poliçesi',
          documentNo: 'POL-8812409',
          expiresAt: '2026-12-22',
          status: 'onayli',
          lastNote: '15 gün içinde yenilenmeli',
        },
      ],
    },
    {
      id: 'kyc-2',
      memberName: 'Karadeniz Ağır Nakliyat Ltd.',
      memberType: 'lojistik_sirketi',
      segment: 'Standart',
      taxId: 'Samsun V.D. / 4480192831',
      phone: '+90 362 412 88 55',
      vehiclePlate: '55 KRD 318',
      rating: 4.4,
      completedTrips: 27,
      accountStatus: 'aktif',
      biddingSuspended: true,
      suspensionReason: 'Sigorta Poliçesi son geçerlilik tarihi dolduğu için teklif verme otomatik durduruldu.',
      registeredAt: '2026-05-22T09:30:00.000Z',
      documents: [
        {
          id: 'doc-4',
          docType: 'yetki_belgesi',
          label: 'K1 Yetki Belgesi',
          documentNo: 'U-NET-551902',
          expiresAt: '2027-08-10',
          status: 'onayli',
          lastNote: null,
        },
        {
          id: 'doc-5',
          docType: 'sigorta_policesi',
          label: 'Trafik & FFL Taşıyıcı Sigorta Poliçesi',
          documentNo: 'POL-5501928',
          expiresAt: '2026-11-30',
          status: 'suresi_doldu',
          lastNote: 'Süresi doldu — otomatik teklif engeli aktif',
        },
        {
          id: 'doc-6',
          docType: 'arac_ruhsati',
          label: 'Araç Ruhsatı & Muayene',
          documentNo: 'RUH-55KRD318',
          expiresAt: '2026-12-18',
          status: 'bekliyor',
          lastNote: 'Yeni muayene görseli yüklendi, onay bekliyor',
        },
      ],
    },
    {
      id: 'kyc-3',
      memberName: 'Murat Demir (Bireysel)',
      memberType: 'bireysel_surucu',
      segment: 'Standart',
      taxId: 'TCKN: 28491035612',
      phone: '+90 542 331 18 44',
      vehiclePlate: '41 MRD 782',
      rating: 4.8,
      completedTrips: 41,
      accountStatus: 'aktif',
      biddingSuspended: false,
      suspensionReason: null,
      registeredAt: '2026-06-08T14:15:00.000Z',
      documents: [
        {
          id: 'doc-7',
          docType: 'src_belgesi',
          label: 'SRC-4 Mesleki Yeterlilik Belgesi',
          documentNo: 'SRC4-418829',
          expiresAt: '2028-01-15',
          status: 'onayli',
          lastNote: null,
        },
        {
          id: 'doc-8',
          docType: 'psikoteknik',
          label: 'Psikoteknik Değerlendirme Raporu',
          documentNo: 'PSK-419022',
          expiresAt: '2027-06-01',
          status: 'bekliyor',
          lastNote: 'E-Devlet doğrulama onayı bekliyor',
        },
      ],
    },
    {
      id: 'kyc-4',
      memberName: 'Anadolu Gıda Sanayi A.Ş.',
      memberType: 'musteri',
      segment: 'VIP',
      taxId: 'Tuzla V.D. / 0680412901',
      phone: '+90 532 410 20 10',
      vehiclePlate: null,
      rating: 4.9,
      completedTrips: 63,
      accountStatus: 'aktif',
      biddingSuspended: false,
      suspensionReason: null,
      registeredAt: '2026-02-01T08:00:00.000Z',
      documents: [
        {
          id: 'doc-9',
          docType: 'vergi_levhasi',
          label: 'Kurumsal Vergi Levhası',
          documentNo: 'VL-34-0680412901',
          expiresAt: '2027-05-31',
          status: 'onayli',
          lastNote: null,
        },
      ],
    },
  ];

  const campaigns: GrowthCampaign[] = [
    {
      id: 'cmp-1',
      name: 'İlk Yüklemeye %0 Komisyon Muafiyeti',
      kind: 'komisyon_muafiyeti',
      code: 'ILKYUK0',
      discountText: '%100 Komisyon Muafiyeti (İlk Sefer)',
      usageCount: 38,
      maxUsage: 200,
      validUntil: '2027-01-31',
      active: true,
    },
    {
      id: 'cmp-2',
      name: 'Soğuk Zincir Kış İndirimi',
      kind: 'indirim_kuponu',
      code: 'FRIGO1500',
      discountText: '1.500 TL Navlun İndirimi',
      usageCount: 14,
      maxUsage: 100,
      validUntil: '2026-12-31',
      active: true,
    },
    {
      id: 'cmp-3',
      name: 'Filo Referans Programı',
      kind: 'referans_kodu',
      code: 'FILODAVET26',
      discountText: 'Her Davette 750 TL Komisyon Kredisi',
      usageCount: 22,
      maxUsage: 500,
      validUntil: '2027-06-30',
      active: true,
    },
  ];

  const announcements: ScheduledAnnouncement[] = [
    {
      id: 'ann-1',
      title: 'Yeni Hizmet Sözleşmesi v1.2 Yürürlükte',
      body: 'Tüm yeni ihalelerde çift taraflı dijital zaman damgalı PDF sözleşme uygulaması devreye alınmıştır.',
      channels: ['push', 'eposta'],
      audience: 'tum_uyeler',
      scheduledFor: '2026-12-07 10:00',
      status: 'gonderildi',
    },
    {
      id: 'ann-2',
      title: 'Yıl Sonu Evrak Yenileme Hatırlatması',
      body: 'Sigorta ve SRC belgelerinin geçerlilik süresi dolmadan güncel belgelerinizi yüklemeyi unutmayın.',
      channels: ['push', 'sms'],
      audience: 'tasiyicilar',
      scheduledFor: '2026-12-10 09:00',
      status: 'planlandi',
    },
  ];

  const apiServices: SystemHealthService[] = [
    {
      id: 'srv-maps',
      name: 'Harita ve Rota Servisi',
      provider: 'Google Maps Platform',
      status: 'aktif',
      uptimePercent: 99.98,
      lastCheckedAt: '2026-12-07T02:30:00.000Z',
    },
    {
      id: 'srv-escrow',
      name: 'Ödeme ve Emanet (Escrow) Altyapısı',
      provider: 'Kurumsal Sanal POS & Havuz',
      status: 'aktif',
      uptimePercent: 99.95,
      lastCheckedAt: '2026-12-07T02:30:00.000Z',
    },
    {
      id: 'srv-sms',
      name: 'OTP / SMS Bildirim Ağ Geçidi',
      provider: 'İleti Merkezi / Netgsm',
      status: 'aktif',
      uptimePercent: 99.82,
      lastCheckedAt: '2026-12-07T02:30:00.000Z',
    },
    {
      id: 'srv-efatura',
      name: 'E-Fatura & E-İrsaliye Entegratörü',
      provider: 'GİB Özel Entegratör API',
      status: 'yavas',
      uptimePercent: 98.91,
      lastCheckedAt: '2026-12-07T02:28:00.000Z',
    },
  ];

  const errorLogs: SystemErrorLog[] = [
    {
      id: 'err-1',
      code: 'EFATURA_TIMEOUT_504',
      service: 'E-Fatura API',
      severity: 'uyari',
      message: 'GİB yanıt süresi 4.2 saniyeyi aştı, otomatik yeniden deneme kuyruğuna alındı.',
      occurredAt: '2026-12-07T01:48:00.000Z',
      resolved: false,
    },
    {
      id: 'err-2',
      code: 'GPS_PING_RETRY_408',
      service: 'Canlı Konum Servisi',
      severity: 'uyari',
      message: '06 TRS 551 plakalı araç tünel geçişinde 90 sn konum kesintisi sonrası yeniden bağlandı.',
      occurredAt: '2026-12-06T23:12:00.000Z',
      resolved: true,
    },
  ];

  const vehicleTypes: VehicleTypeConfig[] = [
    { id: 'vt-1', code: 'tir', name: 'Tır (13.60 Tenteli / Açık)', capacityRange: '20.000 – 26.000 kg', active: true },
    { id: 'vt-2', code: 'kirkayak', name: 'Kırkayak (12 Teker)', capacityRange: '15.000 – 20.000 kg', active: true },
    { id: 'vt-3', code: 'kamyon', name: 'Kamyon (10 Teker)', capacityRange: '8.000 – 15.000 kg', active: true },
    { id: 'vt-4', code: 'kamyonet', name: 'Kamyonet / Panelvan', capacityRange: '1.000 – 3.500 kg', active: true },
    { id: 'vt-5', code: 'frigorifik', name: 'Frigorifik (Soğuk Zincir)', capacityRange: '3.500 – 22.000 kg', active: true },
  ];

  const cargoCategories: CargoCategoryConfig[] = [
    { id: 'cc-1', code: 'komple', name: 'Komple Araç (FTL) Kuru Yük', requiresColdChain: false, active: true },
    { id: 'cc-2', code: 'parsiyel', name: 'Parsiyel / Paletli Yük', requiresColdChain: false, active: true },
    { id: 'cc-3', code: 'soguk_zincir', name: 'Soğuk Zincir & Gıda', requiresColdChain: true, active: true },
    { id: 'cc-4', code: 'agir_nakliyat', name: 'Ağır Nakliyat & İş Makinesi', requiresColdChain: false, active: true },
    { id: 'cc-5', code: 'kimyasal_adr', name: 'ADR / Tehlikeli Madde', requiresColdChain: false, active: true },
  ];

  const tickets: SupportTicket[] = [
    {
      id: 'tck-1',
      ticketNo: 'DST-2026-408',
      requesterName: 'Marmara Ekspres Lojistik A.Ş.',
      requesterRole: 'Lojistik Şirketi',
      subject: 'TLP-1039A4 nolu sefer hak ediş dekont talebi',
      message: 'Teslimatı dün akşam tamamladık, hak ediş onayının ve KDV tevkifatlı faturanın kesilmesini rica ederiz.',
      priority: 'yuksek',
      departmentKey: 'muhasebe',
      status: 'acik',
      replies: [],
      createdAt: '2026-12-07T00:45:00.000Z',
    },
    {
      id: 'tck-2',
      ticketNo: 'DST-2026-409',
      requesterName: 'Karadeniz Ağır Nakliyat Ltd.',
      requesterRole: 'Lojistik Şirketi',
      subject: 'Yeni sigorta poliçemiz yüklendi, teklif engeli kaldırılabilir mi?',
      message: '55 KRD 318 plakalı aracımızın güncel poliçesini ilettik, saha onayından sonra teklif ekranımızın açılmasını bekliyoruz.',
      priority: 'acil',
      departmentKey: 'operasyon',
      status: 'islemde',
      replies: [
        {
          id: 'rep-1',
          author: 'Selin Kaya (Operasyon)',
          text: 'Poliçeniz inceleme kuyruğuna alındı, SBM doğrulaması tamamlanınca bugün içinde aktif edilecektir.',
          createdAt: '2026-12-07T01:20:00.000Z',
        },
      ],
      createdAt: '2026-12-06T22:15:00.000Z',
    },
  ];

  const auditLogs: ImmutableAuditEntry[] = [
    {
      id: 'aud-1',
      timestamp: '2026-12-07T01:40:00.000Z',
      actorName: 'Ahmet Yılmaz',
      actorDepartment: 'Muhasebe ve Finans Departmanı',
      module: 'Finans & Escrow',
      actionSummary: 'Ahmet Yılmaz (Muhasebe) TLP-1033Z1 nolu ihalenin 32.319 TL tutarındaki taşıyıcı hak ediş ödemesini onayladı (Dekont: DKT-2026-88412).',
      targetRef: 'TLP-1033Z1',
      ipAddress: '185.124.88.42',
      integrityHash: 'A8F21C94E7B0314D',
    },
    {
      id: 'aud-2',
      timestamp: '2026-12-06T16:40:00.000Z',
      actorName: 'Süper Yönetici (Merkez)',
      actorDepartment: 'Süper Yönetici',
      module: 'Sözleşme Yönetimi',
      actionSummary: 'Süper Yönetici hizmet sözleşmesi ana şablonunu v1.2 sürümüne güncelledi.',
      targetRef: 'hizmet_sozlesmesi@v1.2',
      ipAddress: '185.124.88.10',
      integrityHash: '91D04E72C6F84B21',
    },
    {
      id: 'aud-3',
      timestamp: '2026-12-06T16:00:00.000Z',
      actorName: 'Sistem (Escrow Koruması)',
      actorDepartment: 'Otomatik Güvenlik Motoru',
      module: 'Uyuşmazlık Merkezi',
      actionSummary: 'ITR-2026-1042 itiraz kaydı açıldığı için TLP-1042K8 nolu ihalenin 38.500 TL emanet ödemesi otomatik olarak donduruldu.',
      targetRef: 'ITR-2026-1042',
      ipAddress: '10.0.0.1',
      integrityHash: '73BC890F22AA1904',
    },
    {
      id: 'aud-4',
      timestamp: '2026-12-06T09:15:00.000Z',
      actorName: 'Sistem (KYC Otomasyonu)',
      actorDepartment: 'Operasyon ve Saha Denetimi',
      module: 'KYC & Filo',
      actionSummary: '55 KRD 318 (Karadeniz Ağır Nakliyat Ltd.) aracının sigorta poliçesi süresi dolduğu için teklif verme yetkisi otomatik durduruldu.',
      targetRef: '55 KRD 318',
      ipAddress: '10.0.0.1',
      integrityHash: '4F1029AA90D18E63',
    },
  ];

  return {
    activeStaffId: 'stf-super-1',
    maintenanceMode: false,
    maintenanceMessage: 'Planlı sistem bakımı devam etmektedir. Kısa süre içinde tekrar hizmetinizdeyiz.',
    globalTwoFactorEnforced: true,
    defaultPenaltyRatePercent: 15,
    departments,
    staff,
    legalDocuments,
    disputes,
    commissionRules,
    payouts,
    kycMembers,
    campaigns,
    announcements,
    apiServices,
    errorLogs,
    vehicleTypes,
    cargoCategories,
    tickets,
    auditLogs,
  };
}

export function loadEnterpriseAdminState(): EnterpriseAdminState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createInitialEnterpriseAdminState();
  }
  try {
    const raw = window.localStorage.getItem(ENTERPRISE_STORAGE_KEY);
    if (!raw) return createInitialEnterpriseAdminState();
    const parsed = JSON.parse(raw) as Partial<EnterpriseAdminState>;
    const fallback = createInitialEnterpriseAdminState();
    if (!parsed || !Array.isArray(parsed.departments) || !Array.isArray(parsed.disputes)) {
      return fallback;
    }
    return {
      ...fallback,
      ...parsed,
      departments: parsed.departments,
      staff: Array.isArray(parsed.staff) ? parsed.staff : fallback.staff,
      legalDocuments: Array.isArray(parsed.legalDocuments) ? parsed.legalDocuments : fallback.legalDocuments,
      disputes: parsed.disputes,
      commissionRules: Array.isArray(parsed.commissionRules) ? parsed.commissionRules : fallback.commissionRules,
      payouts: Array.isArray(parsed.payouts) ? parsed.payouts : fallback.payouts,
      kycMembers: Array.isArray(parsed.kycMembers) ? parsed.kycMembers : fallback.kycMembers,
      campaigns: Array.isArray(parsed.campaigns) ? parsed.campaigns : fallback.campaigns,
      announcements: Array.isArray(parsed.announcements) ? parsed.announcements : fallback.announcements,
      apiServices: Array.isArray(parsed.apiServices) ? parsed.apiServices : fallback.apiServices,
      errorLogs: Array.isArray(parsed.errorLogs) ? parsed.errorLogs : fallback.errorLogs,
      vehicleTypes: Array.isArray(parsed.vehicleTypes) ? parsed.vehicleTypes : fallback.vehicleTypes,
      cargoCategories: Array.isArray(parsed.cargoCategories) ? parsed.cargoCategories : fallback.cargoCategories,
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets : fallback.tickets,
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : fallback.auditLogs,
    };
  } catch {
    return createInitialEnterpriseAdminState();
  }
}

export function saveEnterpriseAdminState(state: EnterpriseAdminState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(ENTERPRISE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota
  }
}

export function resetEnterpriseAdminState(): EnterpriseAdminState {
  const initial = createInitialEnterpriseAdminState();
  saveEnterpriseAdminState(initial);
  return initial;
}

export function bumpMinorVersion(currentVersion: string): string {
  const m = currentVersion.match(/^v(\d+)\.(\d+)$/i);
  if (!m) return 'v1.1';
  const major = Number(m[1]);
  const minor = Number(m[2]) + 1;
  return `v${major}.${minor}`;
}

export async function createImmutableAuditEntry(params: {
  actorName: string;
  actorDepartment: string;
  module: string;
  actionSummary: string;
  targetRef: string;
  ipAddress: string;
  previousHash?: string;
}): Promise<ImmutableAuditEntry> {
  const timestamp = new Date().toISOString();
  const digest = await computeContractSha256(
    [
      timestamp,
      params.actorName,
      params.actorDepartment,
      params.module,
      params.actionSummary,
      params.targetRef,
      params.ipAddress,
      params.previousHash ?? 'GENESIS',
    ].join('|')
  );
  return {
    id: `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp,
    actorName: params.actorName,
    actorDepartment: params.actorDepartment,
    module: params.module,
    actionSummary: params.actionSummary,
    targetRef: params.targetRef,
    ipAddress: params.ipAddress,
    integrityHash: digest.slice(0, 16),
  };
}

export function staffHasPermission(
  staff: StaffMember | undefined,
  scope: PermissionScopeKey,
  action: PermissionAction
): boolean {
  if (!staff) return true;
  if (staff.departmentKey === 'super_admin') return true;
  if (staff.status !== 'aktif') return false;
  return Boolean(staff.permissions?.[scope]?.[action]);
}

export function sanitizeLegalHtmlForSave(html: string): string {
  return sanitizeContractHtml(html);
}

export function formatTrMoney(amount: number, currency?: AppCurrency): string {
  return formatCurrencyWhole(amount, currency ?? getActiveCurrency());
}

export function formatTrDate(iso: string | null | undefined): string {
  if (!iso) return '-';
  return formatTurkishDate(iso);
}
