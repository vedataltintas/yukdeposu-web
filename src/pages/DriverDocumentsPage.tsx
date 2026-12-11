import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileCheck2,
  FileText,
  IdCard,
  Landmark,
  ShieldCheck,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { SeoHead } from '@/components/SeoHead';
import { SITE_ORIGIN, buildBreadcrumbJsonLd, buildServiceJsonLd } from '@/lib/seo-data';
import {
  loadUserDriverDocSubmission,
  saveUserDriverDocSubmission,
  type SubmittedDocumentFile,
} from '@/lib/driver-doc-submissions';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';

interface RequiredDocumentSpec {
  id: string;
  code: string;
  titleTr: string;
  titleEn: string;
  mandatory: boolean;
  adminGateKey?: 'srcApproved' | 'psikoteknikApproved' | 'ruhsatK1K2Approved';
  acceptedFormats: string;
  validityTr: string;
  validityEn: string;
  whereToGetTr: string;
  whereToGetEn: string;
  descriptionTr: string;
  descriptionEn: string;
  notesTr: string[];
  notesEn: string[];
}

const REQUIRED_DOCUMENTS: RequiredDocumentSpec[] = [
  {
    id: 'ehliyet',
    code: 'DOC-01',
    titleTr: 'Sürücü Belgesi (Ehliyet — Ön ve Arka Yüz)',
    titleEn: "Driver's License (Front & Back)",
    mandatory: true,
    acceptedFormats: 'JPG, PNG, PDF (Maks. 5 MB)',
    validityTr: 'Geçerlilik tarihi dolmamış güncel çipli ehliyet',
    validityEn: 'Valid, non-expired chipped license',
    whereToGetTr: 'Ön ve arka yüz net fotoğrafı veya taraması',
    whereToGetEn: 'Clear photo or scan of both front and back',
    descriptionTr:
      'Kullanacağınız aracın tonaj ve sınıfına uygun geçerli sürücü belgesi. Kamyonet/Panelvan için B sınıfı, kamyon için C / C1, tır (çekici) için CE sınıfı zorunludur.',
    descriptionEn:
      'Valid driving license matching your vehicle class: Class B for vans/pickups, C/C1 for rigid trucks, and CE for articulated semi-trucks.',
    notesTr: [
      'Belge üzerindeki T.C. kimlik numarası, sınıf kodları ve geçerlilik tarihi okunaklı olmalıdır.',
      'Filo yöneticileri sürücü ehliyet görselini doğrudan Filom (/tasiyici) ekranından da yükleyebilir.',
    ],
    notesEn: [
      'License classes, ID number, and expiration date must be clearly legible.',
      'Fleet managers can also upload driver license photos directly under My Fleet (/tasiyici).',
    ],
  },
  {
    id: 'src',
    code: 'DOC-02',
    titleTr: 'SRC Mesleki Yeterlilik Belgesi (SRC 3 veya SRC 4)',
    titleEn: 'SRC Professional Competence Certificate (SRC 3 / SRC 4)',
    mandatory: true,
    adminGateKey: 'srcApproved',
    acceptedFormats: 'e-Devlet Barkodlu PDF, JPG, PNG',
    validityTr: 'Ulaştırma Bakanlığı kayıtlı aktif belge',
    validityEn: 'Active Ministry of Transport registration',
    whereToGetTr: 'e-Devlet → Mesleki Yeterlilik Belgesi Sorgulama',
    whereToGetEn: 'e-Devlet → SRC Certificate Verification (PDF)',
    descriptionTr:
      'Ticari yük taşımacılığı yapan tüm sürücüler için yasal olarak zorunludur. Yurt içi yük taşımacılığında SRC 4, uluslararası taşımacılıkta SRC 3 belgesi geçerlidir.',
    descriptionEn:
      'Legally required for all commercial freight drivers in Turkey: SRC 4 for domestic freight and SRC 3 for international freight.',
    notesTr: [
      'Ters ihale sisteminde teklif verebilmek için Admin onayı zorunlu 3 temel belgeden biridir.',
      'Tehlikeli madde taşımacılığı yapacak sürücüler ek olarak SRC 5 (ADR) belgesi sunmalıdır.',
    ],
    notesEn: [
      'One of the 3 mandatory admin-verified documents required to bid in reverse auctions.',
      'Drivers carrying hazardous materials must also provide SRC 5 (ADR).',
    ],
  },
  {
    id: 'psikoteknik',
    code: 'DOC-03',
    titleTr: 'Psikoteknik Değerlendirme Raporu',
    titleEn: 'Psychotechnical Evaluation Report',
    mandatory: true,
    adminGateKey: 'psikoteknikApproved',
    acceptedFormats: 'e-Devlet / e-Nabız PDF, JPG, PNG',
    validityTr: '5 yıl geçerli (Sağlık Bakanlığı & Psikiyatri onaylı)',
    validityEn: 'Valid for 5 years (Ministry of Health approved)',
    whereToGetTr: 'e-Devlet → Psikoteknik Değerlendirme Raporu Sorgulama',
    whereToGetEn: 'e-Devlet → Psychotechnical Report Verification',
    descriptionTr:
      'Ticari araç sürücülerinin dikkat, refleks ve güvenli sürüş yeterliliğini belgeleyen resmi rapordur. Süresi dolmuş raporlar sistem tarafından reddedilir.',
    descriptionEn:
      'Official report certifying commercial driver cognitive, reflex, and safe-driving fitness. Expired reports are rejected.',
    notesTr: [
      'Ters ihalelere teklif açılması için Admin onayı zorunludur.',
      'e-Nabız / e-Devlet üzerinden karekodlu PDF olarak indirip yüklemeniz onay sürecini hızlandırır.',
    ],
    notesEn: [
      'Admin approval is required before bidding on loads.',
      'Uploading the QR-coded PDF from e-Devlet speeds up approval.',
    ],
  },
  {
    id: 'ruhsat',
    code: 'DOC-04',
    titleTr: 'Araç Ruhsatı (Tescil Belgesi)',
    titleEn: 'Vehicle Registration Certificate (Ruhsat)',
    mandatory: true,
    adminGateKey: 'ruhsatK1K2Approved',
    acceptedFormats: 'JPG, PNG, PDF (Maks. 5 MB)',
    validityTr: 'Güncel muayeneli (TÜVTÜRK) araç tescil belgesi',
    validityEn: 'Current registration with valid vehicle inspection',
    whereToGetTr: 'Araç tescil belgesi tam sayfa fotoğrafı',
    whereToGetEn: 'Full-page photo of vehicle registration',
    descriptionTr:
      'Plaka, şasi numarası (VIN), kasa tipi (Panelvan, Kamyonet, Kamyon, Tır, Frigo) ve azami yüklü ağırlık bilgilerinin doğrulanması için istenir.',
    descriptionEn:
      'Required to verify plate number, chassis VIN, body type (van, pickup, truck, semi, reefer), and payload capacity.',
    notesTr: [
      'Sistem, yükün tonaj ve araç tipi kriterine yalnızca ruhsatta kayıtlı araç sınıfı uyan sürücülerin teklif vermesine izin verir.',
      'Kiralık araçlarda noter tasdikli kira sözleşmesi eklenmelidir.',
    ],
    notesEn: [
      'The bidding filter matches loads strictly to your registered vehicle class and tonnage.',
      'Leased vehicles must also include a notarized lease agreement.',
    ],
  },
  {
    id: 'yetki-belgesi',
    code: 'DOC-05',
    titleTr: 'Ulaştırma Yetki Belgesi (K1 / K2 / L1)',
    titleEn: 'Transport Authorization Certificate (K1 / K2 / L1)',
    mandatory: true,
    adminGateKey: 'ruhsatK1K2Approved',
    acceptedFormats: 'e-Devlet Barkodlu PDF, JPG, PNG',
    validityTr: 'U-ETDS kayıtlı aktif yetki belgesi ve taşıt kartı',
    validityEn: 'Active U-ETDS transport permit and vehicle card',
    whereToGetTr: 'e-Devlet → U-ETDS / Karayolu Yetki Belgesi Sorgulama',
    whereToGetEn: 'e-Devlet → Road Transport Permit & Vehicle Card',
    descriptionTr:
      'Ticari amaçla yurt içi yük taşımacılığı için K1 (veya K1* yıldızlı), özmal taşımacılık için K2, lojistik işletmeciliği için L1 yetki belgesi ve araca ait taşıt kartı gereklidir.',
    descriptionEn:
      'K1 (or K1*) permit for commercial domestic haulage, K2 for own-account transport, or L1 for logistics operators along with the vehicle card.',
    notesTr: [
      'Ruhsat belgesiyle birlikte Admin "Ruhsat / K1-K2" onay adımı kapsamında incelenir.',
      'Taşıt kartında aracın plakasının aktif olarak kayıtlı görünmesi gerekir.',
    ],
    notesEn: [
      'Reviewed together with Vehicle Registration under the Admin Ruhsat/K1-K2 gate.',
      'Your vehicle plate must appear as active on the vehicle card.',
    ],
  },
  {
    id: 'sigorta',
    code: 'DOC-06',
    titleTr: 'Zorunlu Trafik Sigortası ve Taşıyıcı Emtia (CMR) Poliçesi',
    titleEn: 'Compulsory Traffic Insurance & Cargo Liability (CMR) Policy',
    mandatory: false,
    acceptedFormats: 'PDF, JPG, PNG (Maks. 5 MB)',
    validityTr: 'Poliçe başlangıç/bitiş tarihleri güncel',
    validityEn: 'Active policy period',
    whereToGetTr: 'Sigorta acentesi veya e-Devlet SBM Poliçe Sorgulama',
    whereToGetEn: 'Insurance broker or e-Devlet SBM policy lookup',
    descriptionTr:
      'Zorunlu trafik sigortası tüm ticari araçlarda aktiftir; kurumsal ve yüksek değerli yük ihalelerinde öncelik kazanmak için Taşıyıcı Sorumluluk / Emtia (FFL/CMR) sigortası önerilir.',
    descriptionEn:
      'Compulsory traffic insurance is mandatory on all vehicles; Carrier Cargo Liability (CMR/FFL) insurance increases priority on high-value corporate tenders.',
    notesTr: [
      'Sigortalı taşıyıcı profili, yük sahiplerinin teklif seçiminde güven skorunu yükseltir.',
    ],
    notesEn: [
      'Insured carrier badges increase trust and win-rate with enterprise shippers.',
    ],
  },
  {
    id: 'mali-iban',
    code: 'DOC-07',
    titleTr: 'Mali Bilgiler, Vergi Levhası / Kimlik ve IBAN',
    titleEn: 'Tax Certificate / National ID & IBAN Settlement Info',
    mandatory: true,
    acceptedFormats: 'PDF, JPG, PNG + Panel Formu (/tasiyici)',
    validityTr: 'Son mali yıla ait barkodlu vergi levhası ve şahıs/firma IBAN',
    validityEn: 'Latest fiscal year tax certificate and matching IBAN',
    whereToGetTr: 'İnteraktif Vergi Dairesi (GİB) & Filom Finansı (/tasiyici)',
    whereToGetEn: 'Interactive Tax Office (GIB) & Fleet Finance (/tasiyici)',
    descriptionTr:
      'Teslimat doğrulaması (QR/PIN + POD) sonrası %95 net taşıyıcı hakedişinin otomatik aktarılması ve BDDK uyumlu ödeme kuruluşu (iyzico / PayTR) alt üye işyeri aktivasyonu için gereklidir.',
    descriptionEn:
      'Required for automated 95% net carrier payout after QR/PIN delivery verification and BDDK-compliant sub-merchant activation.',
    notesTr: [
      'IBAN hesap sahibi adı ile vergi levhası / T.C. kimlik bilgileri birebir eşleşmelidir.',
      'Giriş yaptıktan sonra Filom (/tasiyici) sayfasındaki Finansal Profil kartından anında doldurabilirsiniz.',
    ],
    notesEn: [
      'IBAN account holder name must match your tax certificate or national ID.',
      'Signed-in carriers can complete this directly inside the Finance Profile card on /tasiyici.',
    ],
  },
];

const VEHICLE_REQUIREMENTS_TABLE = [
  {
    vehicleTr: 'Panelvan / Kamyonet (≤ 3.5 Ton)',
    vehicleEn: 'Panel Van / Pickup (≤ 3.5t)',
    license: 'B Sınıfı',
    src: 'SRC 4 (Yurt İçi) / SRC 3',
    permit: 'K1* (Yıldızlı K1) veya K2*',
    psiko: 'Zorunlu (5 Yıl)',
  },
  {
    vehicleTr: 'Kamyon (3.5 Ton – 15 Ton)',
    vehicleEn: 'Rigid Truck (3.5t – 15t)',
    license: 'C1 veya C Sınıfı',
    src: 'SRC 4 veya SRC 3',
    permit: 'K1 / L1 Yetki Belgesi',
    psiko: 'Zorunlu (5 Yıl)',
  },
  {
    vehicleTr: 'Tır / Çekici (13.60 Tenteli / Frigo)',
    vehicleEn: 'Semi-Truck / 13.60 Trailer',
    license: 'CE Sınıfı',
    src: 'SRC 3 veya SRC 4 (+ SRC 5 ADR)',
    permit: 'K1 / C2 / L1 Yetki Belgesi',
    psiko: 'Zorunlu (5 Yıl)',
  },
];

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export function DriverDocumentsPage() {
  const { user, dbUser, role } = useAuth();
  const { lang, t } = useLanguage();
  const activeUid = user?.uid ?? 'guest';

  const [uploadedMap, setUploadedMap] = useState<Record<string, SubmittedDocumentFile>>({});

  useEffect(() => {
    const existing = loadUserDriverDocSubmission(activeUid);
    setUploadedMap(existing?.files ?? {});
  }, [activeUid]);

  const persistUploads = (nextFiles: Record<string, SubmittedDocumentFile>) => {
    setUploadedMap(nextFiles);
    saveUserDriverDocSubmission({
      uid: activeUid,
      email: dbUser?.email || user?.email || 'misafir@yukdeposu.com',
      fullName: dbUser?.fullName || user?.displayName || t('Misafir Sürücü Adayı', 'Guest Driver Applicant'),
      phone: dbUser?.phone || user?.phoneNumber || null,
      role: role || 'surucu',
      submittedAt: new Date().toISOString(),
      files: nextFiles,
    });
  };

  const handleSelectDocumentFile = (docSpec: RequiredDocumentSpec, file: File | null) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      toast.error(
        t(
          'Dosya boyutu en fazla 5 MB olabilir.',
          'File size must be at most 5 MB.'
        )
      );
      return;
    }

    const commitFile = (previewDataUrl?: string) => {
      const next: Record<string, SubmittedDocumentFile> = {
        ...uploadedMap,
        [docSpec.id]: {
          docId: docSpec.id,
          docCode: docSpec.code,
          docTitle: docSpec.titleTr,
          fileName: file.name,
          fileSizeKb: Math.max(1, Math.round(file.size / 1024)),
          mimeType: file.type || 'application/octet-stream',
          previewDataUrl,
          uploadedAt: new Date().toISOString(),
        },
      };
      persistUploads(next);
      toast.success(
        t(
          `"${docSpec.titleTr}" (${file.name}) yüklendi ve Admin evrak onay kuyruğuna iletildi.`,
          `"${docSpec.titleEn}" (${file.name}) uploaded and sent to the Admin review queue.`
        )
      );
    };

    if (file.type.startsWith('image/') && file.size <= 350 * 1024) {
      const reader = new FileReader();
      reader.onload = () => commitFile(typeof reader.result === 'string' ? reader.result : undefined);
      reader.onerror = () => commitFile();
      reader.readAsDataURL(file);
    } else {
      commitFile();
    }
  };

  const handleRemoveDocumentFile = (docId: string) => {
    const next = { ...uploadedMap };
    delete next[docId];
    persistUploads(next);
  };

  const srcApproved = Boolean(dbUser?.srcApproved || dbUser?.documentsVerified);
  const psikoteknikApproved = Boolean(dbUser?.psikoteknikApproved || dbUser?.documentsVerified);
  const ruhsatApproved = Boolean(dbUser?.ruhsatK1K2Approved || dbUser?.documentsVerified);
  const allAdminGatesApproved = srcApproved && psikoteknikApproved && ruhsatApproved;

  const mandatoryDocs = REQUIRED_DOCUMENTS.filter((d) => d.mandatory);
  const readyMandatoryCount = mandatoryDocs.filter((d) => Boolean(uploadedMap[d.id])).length;

  const getAdminStatusBadge = (gateKey?: RequiredDocumentSpec['adminGateKey']) => {
    if (!gateKey) return null;
    if (!user) {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
          <Clock className="h-3 w-3" aria-hidden="true" />
          {t('Admin Onayı Gerekir', 'Admin Approval Required')}
        </span>
      );
    }
    const approved =
      gateKey === 'srcApproved'
        ? srcApproved
        : gateKey === 'psikoteknikApproved'
        ? psikoteknikApproved
        : ruhsatApproved;

    if (approved) {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
          <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
          {t('Admin Onaylı', 'Admin Approved')}
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
        <Clock className="h-3 w-3" aria-hidden="true" />
        {t('Onay Bekliyor', 'Pending Approval')}
      </span>
    );
  };

  return (
    <div className="bg-background">
      <SeoHead
        title="Sürücü Kaydı İstenen Belgeler | SRC, Psikoteknik, Ruhsat ve K1-K2 - Yük Deposu"
        description="Yük Deposu sürücü ve nakliyeci kaydı için istenen zorunlu belgeler: Ehliyet, SRC 3/4, Psikoteknik raporu, Araç Ruhsatı, K1-K2 yetki belgesi, sigorta ve IBAN bilgileri."
        canonicalPath="/surucu-belgeleri"
        robots="index, follow"
        jsonLd={[
          buildServiceJsonLd({
            name: 'Sürücü Kaydı ve Nakliyeci Evrak Doğrulama',
            description:
              'Yük Deposu sürücü kaydı için zorunlu Ehliyet, SRC, Psikoteknik, Araç Ruhsatı ve K1-K2 yetki belgesi doğrulama rehberi.',
            url: `${SITE_ORIGIN}/surucu-belgeleri`,
          }),
          buildBreadcrumbJsonLd([
            { name: 'Ana Sayfa', path: '/' },
            { name: 'Sürücü Kaydı — İstenen Belgeler', path: '/surucu-belgeleri' },
          ]),
        ]}
      />

      {/* Hero Section */}
      <section className="gradient-hero text-brand-foreground">
        <div className="container mx-auto px-4 py-12 md:py-16">
          <nav
            aria-label="Breadcrumb"
            className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-white/75"
          >
            <Link to="/" className="hover:text-white">
              {t('Ana Sayfa', 'Home')}
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="font-medium text-white">
              {t('Sürücü Kaydı — İstenen Belgeler', 'Driver Registration — Required Documents')}
            </span>
          </nav>

          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-md border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-white">
                <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" />
                {t(
                  'U-ETDS & Kurumsal Lojistik Doğrulama Standardı',
                  'U-ETDS & Enterprise Logistics Verification Standard'
                )}
              </div>
              <h1 className="mt-4 text-3xl font-bold leading-tight md:text-5xl">
                {t(
                  'Sürücü Kaydı İçin İstenen Belgeler',
                  'Required Documents for Driver Registration'
                )}
              </h1>
              <p className="mt-3 text-base leading-relaxed text-white/90 md:text-lg">
                {t(
                  'Yük Deposu ters ihale ve yük borsasında teklif verebilmek için sürücü ve araç evraklarınızın eksiksiz olması ve Admin ekibimizce onaylanması gerekir.',
                  'To bid on loads in Yük Deposu reverse auctions, your driver and vehicle documents must be complete and approved by our Admin team.'
                )}
              </p>
            </div>

            <div className="flex flex-wrap gap-3 shrink-0">
              {user ? (
                <Button size="lg" variant="hero" asChild>
                  <Link to="/tasiyici">
                    <Truck className="h-4 w-4" />
                    {t('Filo & Sürücü Panelime Git', 'Open My Fleet & Driver Panel')}
                  </Link>
                </Button>
              ) : (
                <Button size="lg" variant="hero" asChild>
                  <Link to="/auth">
                    <IdCard className="h-4 w-4" />
                    {t('Sürücü / Nakliyeci Kaydı Oluştur', 'Register as Driver / Carrier')}
                  </Link>
                </Button>
              )}
              <Button
                size="lg"
                variant="outline"
                className="border-white/30 bg-[#010c1e]/55 text-white hover:bg-white/20"
                asChild
              >
                <Link to="/ihale">{t('Ters İhaleleri İncele', 'Browse Auctions')}</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Live Account Approval Status + Readiness Strip */}
      <section className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-6">
          <div className="grid gap-4 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-5 space-y-1">
              <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
                <FileCheck2 className="h-5 w-5 text-primary" aria-hidden="true" />
                {t('Ters İhale Teklif Yetkisi (3 Zorunlu Onay)', 'Bidding Eligibility (3 Mandatory Approvals)')}
              </h2>
              <p className="text-xs text-muted-foreground">
                {user
                  ? allAdminGatesApproved
                    ? t(
                        'Tüm zorunlu sürücü ve araç belgeleriniz onaylı. Araç tipinize uygun ters ihalelere hemen teklif verebilirsiniz.',
                        'All mandatory driver and vehicle documents are approved. You can bid on matching auctions immediately.'
                      )
                    : t(
                        'Aşağıdaki 3 ana belge grubu Admin tarafından onaylandığında canlı ters ihalelerde teklif butonunuz otomatik açılır.',
                        'Once all 3 core document groups below are approved by Admin, bidding unlocks automatically.'
                      )
                  : t(
                      'Hesabınızla giriş yaptığınızda SRC, Psikoteknik ve Ruhsat/K1-K2 onay durumunuzu bu alandan canlı takip edebilirsiniz.',
                      'Sign in to track your live SRC, Psychotechnical, and Registration/K1-K2 approval status here.'
                    )}
              </p>
            </div>

            <div className="lg:col-span-5 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[
                { label: t('SRC Belgesi', 'SRC Certificate'), ok: user ? srcApproved : false },
                { label: t('Psikoteknik', 'Psychotechnical'), ok: user ? psikoteknikApproved : false },
                { label: t('Ruhsat / K1-K2', 'Reg. / K1-K2'), ok: user ? ruhsatApproved : false },
              ].map((gate) => (
                <div
                  key={gate.label}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                    gate.ok
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                      : 'border-border bg-secondary/40 text-muted-foreground'
                  }`}
                >
                  {gate.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                  )}
                  <span className="truncate">{gate.label}</span>
                </div>
              ))}
            </div>

            <div className="lg:col-span-2 flex flex-col items-start lg:items-end justify-center">
              <div className="text-xs text-muted-foreground">
                {t('Hazırlanan Zorunlu Belge', 'Mandatory Docs Prepared')}
              </div>
              <div className="text-xl font-bold tabular-nums text-foreground">
                {readyMandatoryCount} / {mandatoryDocs.length}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Document Checklist */}
      <section aria-labelledby="documents-checklist-heading" className="container mx-auto px-4 py-12">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <h2 id="documents-checklist-heading" className="text-2xl font-bold tracking-tight">
              {t('İstenen Belgeler Listesi ve Kontrol Paneli', 'Required Documents Checklist')}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t(
                'Her belge için kabul edilen formatları inceleyebilir, dosyalarınızı seçerek başvuru öncesi eksiksiz hazırlık kontrolü yapabilirsiniz.',
                'Review accepted formats for each document and attach files to verify your registration package before submission.'
              )}
            </p>
          </div>
          {role === 'admin' && (
            <Button variant="outline" size="sm" asChild>
              <Link to="/admin/evrak-onay">
                <ShieldCheck className="h-4 w-4" />
                {t('Admin Evrak Onay Ekranına Git', 'Open Admin Verification Screen')}
              </Link>
            </Button>
          )}
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {REQUIRED_DOCUMENTS.map((docItem) => {
            const uploaded = uploadedMap[docItem.id];
            const title = lang === 'en' ? docItem.titleEn : docItem.titleTr;
            const description = lang === 'en' ? docItem.descriptionEn : docItem.descriptionTr;
            const validity = lang === 'en' ? docItem.validityEn : docItem.validityTr;
            const whereToGet = lang === 'en' ? docItem.whereToGetEn : docItem.whereToGetTr;
            const notes = lang === 'en' ? docItem.notesEn : docItem.notesTr;

            return (
              <article
                key={docItem.id}
                className="flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-card transition-colors hover:border-primary/40"
              >
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-primary/10 px-2 py-0.5 font-mono text-xs font-bold text-primary">
                        {docItem.code}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          docItem.mandatory
                            ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400'
                            : 'bg-secondary text-secondary-foreground'
                        }`}
                      >
                        {docItem.mandatory ? t('Zorunlu', 'Mandatory') : t('Önerilen', 'Recommended')}
                      </span>
                    </div>
                    {getAdminStatusBadge(docItem.adminGateKey)}
                  </div>

                  <div>
                    <h3 className="text-lg font-semibold text-foreground">{title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                      {description}
                    </p>
                  </div>

                  <dl className="grid gap-2 rounded-xl border border-border/70 bg-secondary/30 p-3.5 text-xs">
                    <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                      <dt className="font-medium text-muted-foreground">
                        {t('Geçerlilik Koşulu:', 'Validity:')}
                      </dt>
                      <dd className="font-medium text-foreground sm:text-right">{validity}</dd>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                      <dt className="font-medium text-muted-foreground">
                        {t('Temin / Kaynak:', 'Source:')}
                      </dt>
                      <dd className="text-foreground sm:text-right">{whereToGet}</dd>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                      <dt className="font-medium text-muted-foreground">
                        {t('Kabul Edilen Format:', 'Accepted Format:')}
                      </dt>
                      <dd className="font-mono text-foreground sm:text-right">
                        {docItem.acceptedFormats}
                      </dd>
                    </div>
                  </dl>

                  <ul className="space-y-1.5 text-xs text-muted-foreground">
                    {notes.map((note) => (
                      <li key={note} className="flex items-start gap-2">
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Interactive Upload / Readiness Footer */}
                <div className="mt-5 border-t border-border pt-4">
                  {uploaded ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-emerald-800 dark:text-emerald-300">
                            {uploaded.fileName}
                          </div>
                          <div className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80">
                            {uploaded.fileSizeKb} KB · {t('Hazırlandı', 'Prepared')}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveDocumentFile(docItem.id)}
                        aria-label={t('Belgeyi kaldır', 'Remove file')}
                        className="rounded p-1 text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-input bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:bg-secondary">
                        <Upload className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        <span>{t('Belge Seç (PDF / Fotoğraf)', 'Select File (PDF / Photo)')}</span>
                        <input
                          type="file"
                          accept=".pdf,image/*"
                          className="sr-only"
                          onChange={(e) => {
                            const file = e.target.files?.[0] ?? null;
                            handleSelectDocumentFile(docItem, file);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                      {docItem.id === 'mali-iban' && user && (
                        <Button size="sm" variant="ghost" asChild>
                          <Link to="/tasiyici">
                            <Landmark className="h-3.5 w-3.5" />
                            {t('IBAN & Vergi Formu', 'IBAN & Tax Form')}
                          </Link>
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Vehicle Class Document Matrix */}
      <section
        aria-labelledby="vehicle-matrix-heading"
        className="border-t border-border bg-secondary/40 py-12"
      >
        <div className="container mx-auto px-4">
          <div className="max-w-2xl mb-6">
            <h2 id="vehicle-matrix-heading" className="text-2xl font-bold tracking-tight">
              {t('Araç Tipine Göre Zorunlu Belge Özeti', 'Document Requirements by Vehicle Class')}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t(
                'Sisteme kaydedeceğiniz araç sınıfına göre talep edilen ehliyet, SRC ve yetki belgesi eşleştirmesi.',
                'Matching license, SRC, and transport permit classes required per vehicle type.'
              )}
            </p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-secondary/50 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">{t('Araç Sınıfı', 'Vehicle Class')}</th>
                  <th className="px-5 py-3.5 font-semibold">{t('Ehliyet', 'License')}</th>
                  <th className="px-5 py-3.5 font-semibold">{t('SRC Belgesi', 'SRC Cert.')}</th>
                  <th className="px-5 py-3.5 font-semibold">{t('Yetki Belgesi', 'Transport Permit')}</th>
                  <th className="px-5 py-3.5 font-semibold">{t('Psikoteknik', 'Psychotechnical')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {VEHICLE_REQUIREMENTS_TABLE.map((row) => (
                  <tr key={row.vehicleTr} className="hover:bg-secondary/20">
                    <td className="px-5 py-3.5 font-semibold text-foreground">
                      {lang === 'en' ? row.vehicleEn : row.vehicleTr}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-foreground">{row.license}</td>
                    <td className="px-5 py-3.5 text-foreground">{row.src}</td>
                    <td className="px-5 py-3.5 text-foreground">{row.permit}</td>
                    <td className="px-5 py-3.5 text-emerald-700 dark:text-emerald-400 font-medium">
                      {row.psiko}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Bottom Action Box */}
          <div className="mt-10 flex flex-col items-start justify-between gap-4 rounded-2xl border border-border bg-card p-6 shadow-card sm:flex-row sm:items-center">
            <div className="space-y-1">
              <h3 className="text-lg font-semibold text-foreground">
                {t('Belgeleriniz hazır mı? Hemen kaydınızı tamamlayın', 'Documents ready? Complete your registration now')}
              </h3>
              <p className="text-sm text-muted-foreground">
                {t(
                  'Kayıt sonrası belgeleriniz Admin ekibimizce incelenir; onaylandığında anında bildirim alarak teklif vermeye başlayabilirsiniz.',
                  'After signup our Admin team reviews your documents and notifies you immediately once bidding is unlocked.'
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <Button asChild>
                <Link to={user ? '/tasiyici' : '/auth'}>
                  {user
                    ? t('Filo & Sürücü Paneline Git', 'Go to Fleet Panel')
                    : t('Ücretsiz Sürücü Kaydı', 'Free Driver Signup')}
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link to="/iletisim">{t('Evrak Desteği Al', 'Document Support')}</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
