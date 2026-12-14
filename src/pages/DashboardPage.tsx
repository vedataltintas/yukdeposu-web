import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Package,
  Truck,
  FileSignature,
  Shield,
  Save,
  Loader2,
  MapPin,
  User,
  X,
  ChevronRight,
  Gavel,
  Landmark,
  CheckCircle2,
  Building2,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MapTracker } from '@/components/MapTracker';
import { RoleDispatchPanel } from '@/components/RoleDispatchPanel';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { useCurrency } from '@/hooks/useCurrency';
import { apiFetch } from '@/lib/api';
import { statusLabel, vehicleLabel } from '@/lib/constants';
import {
  isCompanyDriverProfile,
  isCompanyRole,
  isCustomerRole,
  isDriverRole,
  isIndependentDriverProfile,
} from '@/lib/identifiers';
import {
  TURKISH_BANK_LIST,
  formatIbanSpaced,
  validateCarrierBankProfile,
} from '@/lib/payment-terms';
import { toast } from 'sonner';

const PROFILE_SAVED_KEY_PREFIX = 'yukdeposu_profile_saved_';

function hasCompletedProfile(
  dbUser: {
    id: string;
    companyName: string | null;
    taxNo: string | null;
    taxOffice: string | null;
    address: string | null;
  } | null
): boolean {
  if (!dbUser) return false;
  try {
    if (localStorage.getItem(`${PROFILE_SAVED_KEY_PREFIX}${dbUser.id}`) === '1') {
      return true;
    }
  } catch {
    // ignore storage errors
  }
  return Boolean(
    dbUser.companyName?.trim() ||
      dbUser.taxNo?.trim() ||
      dbUser.taxOffice?.trim() ||
      dbUser.address?.trim()
  );
}

interface DashboardSummary {
  kpis: {
    openLoads: number;
    myLoads: number;
    activeShipments: number;
    completedJobs: number;
    pendingOffers: number;
    unsignedContracts: number;
    vehicleCount: number;
    driverCount: number;
    totalVolume: number;
  };
  activeShipments: Array<{
    id: string;
    requestCode?: string;
    tripCode?: string | null;
    title: string;
    vehicleType: string;
    pickupAddress: string;
    deliveryAddress: string;
    status: string;
    liveLocation: {
      carrierId: string;
      latitude: number;
      longitude: number;
      speedKmh: number | null;
      updatedAt: string;
    } | null;
  }>;
}

export function DashboardPage() {
  const { dbUser, role, refreshProfile } = useAuth();
  const { lang, t } = useLanguage();
  const { formatWhole: formatMoneyWhole } = useCurrency();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [taxNo, setTaxNo] = useState('');
  const [taxOffice, setTaxOffice] = useState('');
  const [address, setAddress] = useState('');
  const [bankAccountHolder, setBankAccountHolder] = useState('');
  const [bankName, setBankName] = useState('');
  const [iban, setIban] = useState('');
  const [taxCertificateFileName, setTaxCertificateFileName] = useState('');
  const [selectedRole, setSelectedRole] = useState<'musteri' | 'tasiyici' | 'surucu'>('musteri');
  const [saving, setSaving] = useState(false);
  const [showProfileCard, setShowProfileCard] = useState(false);
  const initializedUserIdRef = useRef<string | null>(null);
  const profileCardRef = useRef<HTMLDivElement | null>(null);

  const { data: summary } = useQuery({
    queryKey: ['dashboard-summary', role],
    queryFn: () => apiFetch<DashboardSummary>('/api/dashboard/summary'),
    enabled: !!dbUser,
  });

  useEffect(() => {
    if (!dbUser) return;
    setFullName(dbUser.fullName ?? '');
    setPhone(dbUser.phone ?? '');
    setCompanyName(dbUser.companyName ?? '');
    setTaxNo(dbUser.taxNo ?? '');
    setTaxOffice(dbUser.taxOffice ?? '');
    setAddress(dbUser.address ?? '');
    setBankAccountHolder(dbUser.bankAccountHolder ?? dbUser.companyName ?? dbUser.fullName ?? '');
    setBankName(dbUser.bankName ?? '');
    setIban(dbUser.iban ?? '');
    setTaxCertificateFileName(dbUser.taxCertificateFileName ?? '');
    if (dbUser.role === 'musteri' || dbUser.role === 'tasiyici') {
      setSelectedRole(dbUser.role);
    } else if (isDriverRole(dbUser.role)) {
      setSelectedRole('surucu');
    }

    if (initializedUserIdRef.current !== dbUser.id) {
      initializedUserIdRef.current = dbUser.id;
      const requestedOpen =
        searchParams.get('profil') === '1' ||
        Boolean((location.state as { openProfileAt?: number } | null)?.openProfileAt);
      setShowProfileCard(requestedOpen || !hasCompletedProfile(dbUser));
    }
  }, [dbUser, location.state, searchParams]);

  const openProfileAt = (location.state as { openProfileAt?: number } | null)?.openProfileAt;
  const profileParam = searchParams.get('profil');
  const lastHandledOpenRef = useRef<number | null>(null);

  useEffect(() => {
    const hasNewStateTrigger =
      typeof openProfileAt === 'number' && lastHandledOpenRef.current !== openProfileAt;
    if (hasNewStateTrigger) {
      lastHandledOpenRef.current = openProfileAt;
    }
    if (profileParam === '1' || hasNewStateTrigger) {
      setShowProfileCard(true);
      requestAnimationFrame(() => {
        profileCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
  }, [profileParam, openProfileAt]);

  const handleToggleProfileCard = () => {
    setShowProfileCard((prev) => {
      const next = !prev;
      if (!next && searchParams.get('profil') === '1') {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete('profil');
        setSearchParams(nextParams, { replace: true });
      }
      if (next) {
        requestAnimationFrame(() => {
          profileCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      }
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: fullName.trim() || undefined,
          phone: phone.trim() || null,
          companyName: companyName.trim() || null,
          taxNo: taxNo.trim() || null,
          taxOffice: taxOffice.trim() || null,
          address: address.trim() || null,
          bankAccountHolder: bankAccountHolder.trim() || null,
          bankName: bankName.trim() || null,
          iban: iban.replace(/\s+/g, '').toUpperCase() || null,
          taxCertificateFileName: taxCertificateFileName.trim() || null,
          ...(role !== 'admin' ? { role: selectedRole } : {}),
        }),
      });
      if (dbUser?.id) {
        try {
          localStorage.setItem(`${PROFILE_SAVED_KEY_PREFIX}${dbUser.id}`, '1');
        } catch {
          // ignore storage errors
        }
      }
      await refreshProfile();
      setShowProfileCard(false);
      if (searchParams.get('profil') === '1') {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete('profil');
        setSearchParams(nextParams, { replace: true });
      }
      toast.success(t('Profil ve hesap ayarları kaydedildi.', 'Profile and account settings saved.'));
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : t('Profil güncellenemedi.', 'Could not update profile.')
      );
    } finally {
      setSaving(false);
    }
  };

  const kpis = summary?.kpis;
  const numLocale = lang === 'en' ? 'en-US' : 'tr-TR';
  const isDriver = isDriverRole(role);
  const isCompanyDriver = isCompanyDriverProfile(dbUser);
  const isIndependentDriver = isIndependentDriverProfile(dbUser);
  const roleCards =
    isCompanyDriver
      ? [
          {
            label: t('Açık Yük İhalesi', 'Open Tenders'),
            value: kpis?.openLoads ?? 0,
            to: '/talepler?scope=open',
          },
          {
            label: t('Aktif Sevkiyatım', 'My Active Shipments'),
            value: kpis?.activeShipments ?? 0,
            to: '/talepler?scope=active',
          },
          {
            label: t('Sürücü Görevlerim', 'My Driver Jobs'),
            value: kpis?.myLoads ?? 0,
            to: '/tasiyici',
          },
          {
            label: t('Canlı Konum', 'Live Location'),
            value: t('Paylaş', 'Share'),
            to: '/konum',
          },
        ]
      : isIndependentDriver
      ? [
          {
            label: t('Açık Yük İhalesi', 'Open Tenders'),
            value: kpis?.openLoads ?? 0,
            to: '/talepler?scope=open',
          },
          {
            label: t('Bekleyen Teklifim', 'My Pending Bids'),
            value: kpis?.pendingOffers ?? 0,
            to: '/tekliflerim',
          },
          {
            label: t('Aktif Sevkiyatım', 'My Active Shipments'),
            value: kpis?.activeShipments ?? 0,
            to: '/talepler?scope=active',
          },
          {
            label: t('Canlı Konum', 'Live Location'),
            value: t('Paylaş', 'Share'),
            to: '/konum',
          },
        ]
      : isCompanyRole(role)
      ? [
          {
            label: t('Açık Yük İhalesi', 'Open Tenders'),
            value: kpis?.openLoads ?? 0,
            to: '/talepler?scope=open',
          },
          {
            label: t('Aktif Sevkiyatım', 'My Active Shipments'),
            value: kpis?.activeShipments ?? 0,
            to: '/talepler?scope=active',
          },
          {
            label: t('Bekleyen Teklifim', 'My Pending Bids'),
            value: kpis?.pendingOffers ?? 0,
            to: '/tekliflerim',
          },
          {
            label: t('Filo (Araç / Sürücü)', 'Fleet (Vehicles / Drivers)'),
            value: `${kpis?.vehicleCount ?? 0} / ${kpis?.driverCount ?? 0}`,
            to: '/tasiyici',
          },
          {
            label: t('Onay Bekleyen Sözleşme', 'Pending Contracts'),
            value: kpis?.unsignedContracts ?? 0,
            to: '/sozlesmeler',
          },
          {
            label: t('Taşıma Hacmi', 'Freight Volume'),
            value: formatMoneyWhole(kpis?.totalVolume ?? 0),
            to: '/sozlesmeler',
          },
        ]
      : [
          {
            label: t('Yük Taleplerim', 'My Load Requests'),
            value: kpis?.myLoads ?? 0,
            to: '/talepler?scope=all',
          },
          {
            label: t('Aktif Sevkiyat', 'Active Shipments'),
            value: kpis?.activeShipments ?? 0,
            to: '/talepler?scope=active',
          },
          {
            label: t('Bekleyen Teklif', 'Pending Offers'),
            value: kpis?.pendingOffers ?? 0,
            to: '/gelen-teklifler',
          },
          {
            label: t('Tamamlanan Taşıma', 'Completed Shipments'),
            value: kpis?.completedJobs ?? 0,
            to: '/talepler?scope=completed',
          },
          {
            label: t('Onay Bekleyen Sözleşme', 'Pending Contracts'),
            value: kpis?.unsignedContracts ?? 0,
            to: '/sozlesmeler',
          },
          {
            label: t('Toplam İşlem Hacmi', 'Total Volume'),
            value: formatMoneyWhole(kpis?.totalVolume ?? 0),
            to: '/sozlesmeler',
          },
        ];

  const liveMarkers = (summary?.activeShipments ?? [])
    .filter((s) => s.liveLocation)
    .map((s) => ({
      lat: s.liveLocation!.latitude,
      lng: s.liveLocation!.longitude,
      label: s.title,
    }));

  return (
    <div className="container mx-auto px-4 py-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {t('Kontrol Paneli', 'Dashboard')}
          </h1>
          <p className="text-sm text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              {dbUser?.email || dbUser?.phone} · {t('Hesap Türü', 'Account Type')}:{' '}
              <span className="font-semibold text-foreground">
                {role === 'admin'
                  ? t('Sistem Yöneticisi', 'System Admin')
                  : role === 'tasiyici'
                  ? t('Taşıyıcı', 'Carrier')
                  : isDriver
                  ? t('Sürücü', 'Driver')
                  : t('Müşteri', 'Customer')}
              </span>
            </span>
            {dbUser?.driverCode && (
              <span className="inline-flex items-center gap-1.5 rounded-md border bg-muted/50 px-2 py-0.5 font-mono text-xs text-foreground">
                Driver_ID: {dbUser.driverCode}
                {dbUser.pairedDeviceId && (
                  <span className="font-sans text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    · {t('Cihaz Eşleşti', 'Device Paired')}
                  </span>
                )}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link to="/ihale">
              <Gavel className="h-4 w-4" /> {t('Ters İhale Merkezi', 'Reverse Auction Hub')}
            </Link>
          </Button>
          {role === 'admin' && (
            <Button variant="hero" asChild>
              <Link to="/admin">
                <Shield className="h-4 w-4" /> {t('Web Yönetim Panelini Aç', 'Open Admin Panel')}
              </Link>
            </Button>
          )}
          {(isCustomerRole(role) || role === 'admin') && (
            <Button variant="outline" asChild>
              <Link to="/yeni-ilan">
                <Package className="h-4 w-4" /> {t('Yeni Yük İlanı', 'New Load Request')}
              </Link>
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link to="/talepler">
              <Truck className="h-4 w-4" />{' '}
              {isCustomerRole(role) ? t('Taleplerim', 'My Loads') : t('Tüm Talepler', 'All Loads')}
            </Link>
          </Button>
          {(isCompanyRole(role) || isDriver || role === 'admin') && (
            <Button variant="outline" asChild>
              <Link to="/tasiyici">
                <Truck className="h-4 w-4" />{' '}
                {isDriver ? t('Sürücü Görevlerim', 'My Driver Jobs') : t('Filo & Görevler', 'Fleet & Jobs')}
              </Link>
            </Button>
          )}
          {!isCompanyDriver && (
            <Button variant="outline" asChild>
              <Link to="/sozlesmeler">
                <FileSignature className="h-4 w-4" /> {t('Sözleşmeler', 'Contracts')}
              </Link>
            </Button>
          )}
          <Button
            type="button"
            variant={showProfileCard ? 'default' : 'outline'}
            onClick={handleToggleProfileCard}
          >
            <User className="h-4 w-4" /> {t('Profil', 'Profile')}
          </Button>
        </div>
      </div>

      {(role === 'admin' || isDriver) && <RoleDispatchPanel />}

      <div
        className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 ${
          isDriver ? 'xl:grid-cols-4' : 'xl:grid-cols-6'
        }`}
      >
        {roleCards.map((c) => (
          <Link
            key={c.label}
            to={c.to}
            className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Card className="h-full transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-md cursor-pointer">
              <CardHeader className="pb-2 flex flex-row items-center justify-between gap-1 space-y-0">
                <CardTitle className="text-xs font-medium text-muted-foreground group-hover:text-foreground transition-colors">
                  {c.label}
                </CardTitle>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </CardHeader>
              <CardContent>
                <div className="text-xl font-bold tabular-nums">{c.value}</div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className={`${showProfileCard ? 'lg:col-span-6' : 'lg:col-span-12'} space-y-4`}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <MapPin className="h-4 w-4 text-primary" />{' '}
                {t('Canlı Sevkiyat Takibi', 'Live Shipment Tracking')}
              </CardTitle>
              <CardDescription>
                {t(
                  'Aktif taşımalarınızın anlık durumunu ve GPS konumunu izleyin.',
                  'Monitor live status and GPS coordinates of your active shipments.'
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {liveMarkers.length > 0 ? (
                <MapTracker
                  markers={liveMarkers}
                  className="h-[260px] w-full rounded-lg border border-border"
                />
              ) : (
                <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                  {t(
                    'Aktif GPS konumu paylaşan sevkiyat bulunduğunda harita burada görüntülenir.',
                    'The map will display here whenever an active shipment broadcasts GPS coordinates.'
                  )}
                </div>
              )}

              {(summary?.activeShipments ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t(
                    'Şu anda aktif devam eden sevkiyatınız bulunmuyor.',
                    'You currently have no active shipments in progress.'
                  )}
                </p>
              ) : (
                <div className="divide-y rounded-lg border">
                  {summary?.activeShipments.map((s) => (
                    <Link
                      key={s.id}
                      to={`/talepler?scope=active&load=${encodeURIComponent(s.id)}`}
                      className="block p-3 text-xs space-y-1 transition-colors hover:bg-muted/50"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-sm text-foreground">{s.title}</span>
                          {s.requestCode && (
                            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground">
                              {t('Talep', 'Req')}: {s.requestCode}
                            </span>
                          )}
                          {s.tripCode && (
                            <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                              Trip_ID: {s.tripCode}
                            </span>
                          )}
                        </div>
                        <span className="font-medium text-primary">
                          {statusLabel(s.status, lang)}
                        </span>
                      </div>
                      <div className="text-muted-foreground">
                        {vehicleLabel(s.vehicleType, lang)} · {s.pickupAddress} → {s.deliveryAddress}
                      </div>
                      {s.liveLocation && (
                        <div className="font-mono text-[11px] text-emerald-700 tabular-nums">
                          GPS: {s.liveLocation.latitude.toFixed(4)}, {s.liveLocation.longitude.toFixed(4)}
                        </div>
                      )}
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {showProfileCard && (
          <div ref={profileCardRef} className="lg:col-span-6">
            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
                <div className="space-y-1.5">
                  <CardTitle>{t('Profil ve Firma Bilgileri', 'Profile & Company Details')}</CardTitle>
                  <CardDescription>
                    {t(
                      'Hesap bilgileriniz ve rol tercihiniz merkezi olarak yönetilir.',
                      'Your account information and role preferences are managed centrally.'
                    )}
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 shrink-0"
                  aria-label={t('Profil kartını gizle', 'Hide profile card')}
                  onClick={handleToggleProfileCard}
                >
                  <X className="h-4 w-4" />
                </Button>
              </CardHeader>
              <CardContent>
              <form onSubmit={handleSave} className="space-y-4">
                {(isDriver || dbUser?.driverCode) && (
                  <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        {t('Sürücü Kimliği (Driver_ID)', 'Driver Identity (Driver_ID)')}
                      </span>
                      <span className="font-mono font-semibold text-primary">
                        {dbUser?.driverCode || t('Oluşturuluyor', 'Pending')}
                      </span>
                    </div>
                    <div className="text-muted-foreground">
                      {t('Eşleşen Cihaz', 'Paired Device')}:{' '}
                      <span className="font-mono text-foreground">
                        {dbUser?.pairedDeviceId || t('Telefon girişi ile eşleşir', 'Pairs on phone sign-in')}
                      </span>
                    </div>
                  </div>
                )}

                {role !== 'admin' && (
                  <div className="space-y-1.5">
                    <Label>{t('Hesap Rolü', 'Account Role')}</Label>
                    <div className="grid gap-2.5 sm:grid-cols-3">
                      <button
                        type="button"
                        onClick={() => setSelectedRole('musteri')}
                        className={`rounded-lg border p-3 text-left text-sm transition-colors ${
                          selectedRole === 'musteri'
                            ? 'border-primary bg-primary/5 font-semibold text-primary'
                            : 'border-border hover:bg-muted'
                        }`}
                      >
                        {t('Müşteri (Yük Sahibi)', 'Customer (Shipper)')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedRole('tasiyici')}
                        className={`rounded-lg border p-3 text-left text-sm transition-colors ${
                          selectedRole === 'tasiyici'
                            ? 'border-primary bg-primary/5 font-semibold text-primary'
                            : 'border-border hover:bg-muted'
                        }`}
                      >
                        {t('Taşıyıcı (Lojistik)', 'Carrier (Logistics)')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedRole('surucu')}
                        className={`rounded-lg border p-3 text-left text-sm transition-colors ${
                          selectedRole === 'surucu'
                            ? 'border-primary bg-primary/5 font-semibold text-primary'
                            : 'border-border hover:bg-muted'
                        }`}
                      >
                        {t('Sürücü (Şoför)', 'Driver')}
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="prof-name">{t('Ad Soyad', 'Full Name')}</Label>
                    <Input
                      id="prof-name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={t('Adınız Soyadınız', 'Your Full Name')}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="prof-phone">{t('Telefon', 'Phone')}</Label>
                    <Input
                      id="prof-phone"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+90 555 555 55 55"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="prof-company">{t('Firma Ünvanı', 'Company Name')}</Label>
                    <Input
                      id="prof-company"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder={t('Şirket A.Ş.', 'Company Inc.')}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="prof-tax">{t('Vergi No / Daire', 'Tax ID / Office')}</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        id="prof-tax"
                        value={taxNo}
                        onChange={(e) => setTaxNo(e.target.value)}
                        placeholder={t('Vergi No', 'Tax ID')}
                      />
                      <Input
                        value={taxOffice}
                        onChange={(e) => setTaxOffice(e.target.value)}
                        placeholder={t('Vergi Dairesi', 'Tax Office')}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="prof-address">{t('Adres', 'Address')}</Label>
                  <Input
                    id="prof-address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={t('Merkez adresi', 'Headquarters address')}
                  />
                </div>

                {/* Corporate Tax Certificate Section (For Deferred Payment Eligibility) */}
                {(selectedRole === 'musteri' || role === 'admin') && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                        <Building2 className="h-4 w-4 text-primary" />
                        Müşteri Tipi &amp; Kurumsal Vergi Levhası Doğrulaması
                      </span>
                      {dbUser?.isCorporateVerified ? (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          Kurumsal Müşteri (Vergi Levhalı)
                        </span>
                      ) : (
                        <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {taxCertificateFileName
                            ? 'Bireysel Müşteri (T.C. Kimlikli) · Vergi Levhası Onay Bekliyor'
                            : 'Bireysel Müşteri (T.C. Kimlikli)'}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Tüm taşımalar resmi e-Fatura / e-Arşiv kayıtları üzerinden yürütülür. Bireysel Müşteri (T.C. Kimlikli) olarak peşin ilan açabilir; Fatura +15 Gün ve Fatura +30 Gün vadeli ilanlar için vergi levhanızı yükleyerek Kurumsal Müşteri (Vergi Levhalı) onayı alabilirsiniz.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                        <Upload className="h-3.5 w-3.5 text-primary" />
                        {taxCertificateFileName ? 'Vergi Levhasını Değiştir' : 'Vergi Levhası Seç (PDF / Görsel)'}
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) {
                              setTaxCertificateFileName(f.name);
                              toast.info(
                                `Vergi levhası seçildi (${f.name}). "Kaydet" butonuna basarak onaya gönderin.`
                              );
                            }
                          }}
                        />
                      </label>
                      {taxCertificateFileName && (
                        <span className="text-xs font-mono text-slate-700 truncate max-w-[240px]">
                          {taxCertificateFileName}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Carrier / Driver Bank & IBAN Details (Required for Bidding & Bank Transfer Contracts) */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <Landmark className="h-4 w-4 text-emerald-700" />
                      {selectedRole === 'musteri'
                        ? 'Banka & IBAN Bilgileri (Opsiyonel)'
                        : 'Banka & IBAN Bilgileri (Teklif Vermek İçin Zorunlu)'}
                    </span>
                    {validateCarrierBankProfile({
                      accountHolder: bankAccountHolder,
                      bankName,
                      iban,
                    }).valid ? (
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        IBAN Doğrulandı
                      </span>
                    ) : (
                      selectedRole !== 'musteri' && (
                        <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          Teklif İçin Eksik
                        </span>
                      )
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Hesaba Havale / EFT ile açılan ihaleleri kazandığınızda aşağıdaki hesap bilgileri Hizmet Sözleşmesi&apos;nin Ödeme Şekli ve Vade maddesine otomatik olarak yazılır.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="prof-bank-holder" className="text-xs">
                        Hesap Sahibi Unvanı / Adı Soyadı
                      </Label>
                      <Input
                        id="prof-bank-holder"
                        value={bankAccountHolder}
                        onChange={(e) => setBankAccountHolder(e.target.value)}
                        placeholder="Örn: Marmara Lojistik A.Ş. / Ad Soyad"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="prof-bank-name" className="text-xs">
                        Banka Adı
                      </Label>
                      <select
                        id="prof-bank-name"
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                      >
                        <option value="">Banka Seçiniz</option>
                        {TURKISH_BANK_LIST.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label htmlFor="prof-iban" className="text-xs">
                        IBAN Numarası (26 Hane TR IBAN)
                      </Label>
                      <Input
                        id="prof-iban"
                        value={iban ? formatIbanSpaced(iban) : ''}
                        onChange={(e) =>
                          setIban(e.target.value.replace(/\s+/g, '').toUpperCase().slice(0, 26))
                        }
                        placeholder="TR00 0000 0000 0000 0000 0000 00"
                        className="font-mono tracking-wide"
                      />
                    </div>
                  </div>
                </div>

                <Button type="submit" disabled={saving}>
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> {t('Kaydediliyor...', 'Saving...')}
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" /> {t('Kaydet', 'Save')}
                    </>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
        )}
      </div>
    </div>
  );
}
