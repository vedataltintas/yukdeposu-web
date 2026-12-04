import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Package,
  Truck,
  FileSignature,
  Shield,
  Save,
  Loader2,
  MapPin,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MapTracker } from '@/components/MapTracker';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { apiFetch } from '@/lib/api';
import { statusLabel, vehicleLabel } from '@/lib/constants';
import { toast } from 'sonner';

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
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [taxNo, setTaxNo] = useState('');
  const [taxOffice, setTaxOffice] = useState('');
  const [address, setAddress] = useState('');
  const [selectedRole, setSelectedRole] = useState<'musteri' | 'tasiyici' | 'surucu'>('musteri');
  const [saving, setSaving] = useState(false);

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
    if (dbUser.role === 'musteri' || dbUser.role === 'tasiyici' || dbUser.role === 'surucu') {
      setSelectedRole(dbUser.role);
    }
  }, [dbUser]);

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
          ...(role !== 'admin' ? { role: selectedRole } : {}),
        }),
      });
      await refreshProfile();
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
  const roleCards =
    role === 'tasiyici'
      ? [
          { label: t('Açık Yük İhalesi', 'Open Tenders'), value: kpis?.openLoads ?? 0 },
          { label: t('Aktif Sevkiyatım', 'My Active Shipments'), value: kpis?.activeShipments ?? 0 },
          { label: t('Bekleyen Teklifim', 'My Pending Bids'), value: kpis?.pendingOffers ?? 0 },
          {
            label: t('Filo (Araç / Sürücü)', 'Fleet (Vehicles / Drivers)'),
            value: `${kpis?.vehicleCount ?? 0} / ${kpis?.driverCount ?? 0}`,
          },
          { label: t('Onay Bekleyen Sözleşme', 'Pending Contracts'), value: kpis?.unsignedContracts ?? 0 },
          {
            label: t('Taşıma Hacmi', 'Freight Volume'),
            value: `${(kpis?.totalVolume ?? 0).toLocaleString(numLocale)} TL`,
          },
        ]
      : [
          { label: t('Yük Taleplerim', 'My Load Requests'), value: kpis?.myLoads ?? 0 },
          { label: t('Aktif Sevkiyat', 'Active Shipments'), value: kpis?.activeShipments ?? 0 },
          { label: t('Bekleyen Teklif', 'Pending Offers'), value: kpis?.pendingOffers ?? 0 },
          { label: t('Tamamlanan Taşıma', 'Completed Shipments'), value: kpis?.completedJobs ?? 0 },
          { label: t('Onay Bekleyen Sözleşme', 'Pending Contracts'), value: kpis?.unsignedContracts ?? 0 },
          {
            label: t('Toplam İşlem Hacmi', 'Total Volume'),
            value: `${(kpis?.totalVolume ?? 0).toLocaleString(numLocale)} TL`,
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
          <p className="text-sm text-muted-foreground">
            {dbUser?.email} · {t('Hesap Türü', 'Account Type')}:{' '}
            <span className="font-semibold text-foreground">
              {role === 'admin'
                ? t('Sistem Yöneticisi', 'System Admin')
                : role === 'tasiyici'
                ? t('Taşıyıcı', 'Carrier')
                : role === 'surucu'
                ? t('Sürücü', 'Driver')
                : t('Müşteri', 'Customer')}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {role === 'admin' && (
            <Button variant="hero" asChild>
              <Link to="/admin">
                <Shield className="h-4 w-4" /> {t('Web Yönetim Panelini Aç', 'Open Admin Panel')}
              </Link>
            </Button>
          )}
          {(role === 'musteri' || role === 'admin') && (
            <Button variant="outline" asChild>
              <Link to="/yeni-ilan">
                <Package className="h-4 w-4" /> {t('Yeni Yük İlanı', 'New Load Request')}
              </Link>
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link to="/talepler">
              <Truck className="h-4 w-4" /> {t('Tüm Talepler', 'All Loads')}
            </Link>
          </Button>
          {(role === 'tasiyici' || role === 'surucu' || role === 'admin') && (
            <Button variant="outline" asChild>
              <Link to="/tasiyici">
                <Truck className="h-4 w-4" />{' '}
                {role === 'surucu' ? t('Sürücü Görevlerim', 'My Driver Jobs') : t('Filo & Görevler', 'Fleet & Jobs')}
              </Link>
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link to="/sozlesmeler">
              <FileSignature className="h-4 w-4" /> {t('Sözleşmeler', 'Contracts')}
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {roleCards.map((c) => (
          <Card key={c.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                {c.label}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-xl font-bold tabular-nums">{c.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6 space-y-4">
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
                    <div key={s.id} className="p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-foreground">{s.title}</span>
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
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-6">
          <Card>
            <CardHeader>
              <CardTitle>{t('Profil ve Firma Bilgileri', 'Profile & Company Details')}</CardTitle>
              <CardDescription>
                {t(
                  'Hesap bilgileriniz ve rol tercihiniz merkezi olarak yönetilir.',
                  'Your account information and role preferences are managed centrally.'
                )}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSave} className="space-y-4">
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
      </div>
    </div>
  );
}
