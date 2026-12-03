import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  MapPin,
  Plus,
  Trash2,
  Truck,
  UserCheck,
  CheckCircle2,
  ClipboardCheck,
  ImagePlus,
  Navigation,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MapTracker } from '@/components/MapTracker';
import { apiFetch } from '@/lib/api';
import { statusLabel, vehicleLabel } from '@/lib/constants';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { toast } from 'sonner';

interface FleetResponse {
  vehicles: Array<{
    id: string;
    plate: string;
    brandModel: string | null;
    loadCapacityKg: number | null;
  }>;
  drivers: Array<{
    id: string;
    fullName: string;
    phone: string | null;
    licenseNo: string | null;
    driverEmail: string | null;
    licensePhotoUrl: string | null;
    vehicleId: string | null;
  }>;
  jobs: Array<{
    id: string;
    title: string;
    pickupAddress: string;
    deliveryAddress: string;
    status: string;
  }>;
  assignments: Array<{
    id: string;
    requestId: string;
    vehicleId: string | null;
    driverId: string | null;
    status: string | null;
    notes: string | null;
  }>;
}

interface DriverAssignmentItem {
  id: string;
  requestId: string;
  status: string;
  loadTitle: string | null;
  pickupAddress: string | null;
  deliveryAddress: string | null;
  weightKg: number | null;
  vehicleType: string | null;
  loadStatus: string | null;
  vehiclePlate: string | null;
  vehicleBrandModel: string | null;
}

async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Image unreadable'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const maxDim = 640;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Processing error'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function CarrierFleetPage({ mode = 'fleet' }: { mode?: 'fleet' | 'location' }) {
  const { role } = useAuth();
  const { lang, t } = useLanguage();
  const qc = useQueryClient();

  const [plate, setPlate] = useState('');
  const [brandModel, setBrandModel] = useState('');
  const [capacityKg, setCapacityKg] = useState('');

  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [driverLicense, setDriverLicense] = useState('');
  const [driverEmail, setDriverEmail] = useState('');
  const [driverLicensePhoto, setDriverLicensePhoto] = useState<string | null>(null);

  const [assignVehicle, setAssignVehicle] = useState<Record<string, string>>({});
  const [assignDriver, setAssignDriver] = useState<Record<string, string>>({});
  const [completingJobId, setCompletingJobId] = useState<string | null>(null);
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [recipientRole, setRecipientRole] = useState('Depo Sorumlusu');

  const [lat, setLat] = useState('41.0082');
  const [lng, setLng] = useState('28.9784');
  const [gpsStatusNote, setGpsStatusNote] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['carrier-fleet'],
    queryFn: () => apiFetch<FleetResponse>('/api/carrier/fleet'),
    enabled: mode === 'fleet' && role !== 'surucu',
  });

  const { data: driverTasks = [], isLoading: driverTasksLoading } = useQuery({
    queryKey: ['driver-assignments'],
    queryFn: () => apiFetch<DriverAssignmentItem[]>('/api/driver/assignments'),
    enabled: mode === 'fleet' && role === 'surucu',
  });

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/carrier/vehicles', {
        method: 'POST',
        body: JSON.stringify({
          plate,
          brandModel,
          loadCapacityKg: capacityKg ? Number(capacityKg) : null,
        }),
      });
      setPlate('');
      setBrandModel('');
      setCapacityKg('');
      toast.success(t('Araç filoya eklendi.', 'Vehicle added to fleet.'));
      qc.invalidateQueries({ queryKey: ['carrier-fleet'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Araç eklenemedi.', 'Could not add vehicle.')
      );
    }
  };

  const handleDeleteVehicle = async (id: string) => {
    try {
      await apiFetch(`/api/carrier/vehicles/${id}`, { method: 'DELETE' });
      toast.success(t('Araç kaldırıldı.', 'Vehicle removed.'));
      qc.invalidateQueries({ queryKey: ['carrier-fleet'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Silinemedi.', 'Failed to delete.'));
    }
  };

  const handleLicenseFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setDriverLicensePhoto(dataUrl);
      toast.success(t('Ehliyet fotoğrafı eklendi.', 'Driver license photo attached.'));
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Fotoğraf yüklenemedi.', 'Photo upload failed.')
      );
    }
  };

  const handleAddDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/carrier/drivers', {
        method: 'POST',
        body: JSON.stringify({
          fullName: driverName,
          phone: driverPhone,
          licenseNo: driverLicense,
          driverEmail: driverEmail.trim() || null,
          licensePhotoUrl: driverLicensePhoto,
        }),
      });
      setDriverName('');
      setDriverPhone('');
      setDriverLicense('');
      setDriverEmail('');
      setDriverLicensePhoto(null);
      toast.success(t('Sürücü eklendi.', 'Driver added.'));
      qc.invalidateQueries({ queryKey: ['carrier-fleet'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Sürücü eklenemedi.', 'Could not add driver.')
      );
    }
  };

  const handleDriverRespond = async (assignmentId: string, accept: boolean) => {
    try {
      await apiFetch(`/api/driver/assignments/${assignmentId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ accept, startTransit: true }),
      });
      toast.success(
        accept
          ? t('Görev kabul edildi ve yola çıkıldı.', 'Job accepted and transit started.')
          : t('Görev reddedildi.', 'Job declined.')
      );
      qc.invalidateQueries({ queryKey: ['driver-assignments'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('İşlem başarısız.', 'Action failed.')
      );
    }
  };

  const handleDeleteDriver = async (id: string) => {
    try {
      await apiFetch(`/api/carrier/drivers/${id}`, { method: 'DELETE' });
      toast.success(t('Sürücü kaldırıldı.', 'Driver removed.'));
      qc.invalidateQueries({ queryKey: ['carrier-fleet'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Silinemedi.', 'Failed to delete.'));
    }
  };

  const handleAssignJob = async (requestId: string) => {
    const existing = data?.assignments.find((a) => a.requestId === requestId);
    const vehicleId = assignVehicle[requestId] ?? existing?.vehicleId ?? null;
    const driverId = assignDriver[requestId] ?? existing?.driverId ?? null;
    try {
      await apiFetch('/api/carrier/assignments', {
        method: 'POST',
        body: JSON.stringify({
          requestId,
          vehicleId: vehicleId || null,
          driverId: driverId || null,
        }),
      });
      toast.success(t('Araç ve sürücü göreve atandı.', 'Vehicle and driver assigned to job.'));
      qc.invalidateQueries({ queryKey: ['carrier-fleet'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Atama yapılamadı.', 'Assignment failed.')
      );
    }
  };

  const handleMarkTransit = async (requestId: string) => {
    try {
      await apiFetch(`/api/loads/${requestId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'in_transit' }),
      });
      toast.success(
        t('Sevkiyat yola çıktı olarak işaretlendi.', 'Shipment marked as in transit.')
      );
      qc.invalidateQueries({ queryKey: ['carrier-fleet'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Durum güncellenemedi.', 'Could not update status.')
      );
    }
  };

  const handleCompleteDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingJobId) return;
    try {
      await apiFetch(`/api/loads/${completingJobId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'completed',
          recipientName,
          recipientPhone,
          recipientRole,
        }),
      });
      toast.success(
        t(
          'Teslimat tamamlandı, otomatik fatura ve %10 komisyon kaydı oluşturuldu.',
          'Delivery completed; auto-invoice and 10% platform commission recorded.'
        )
      );
      setCompletingJobId(null);
      setRecipientName('');
      setRecipientPhone('');
      qc.invalidateQueries({ queryKey: ['carrier-fleet'] });
      qc.invalidateQueries({ queryKey: ['driver-assignments'] });
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : t('Teslimat tamamlanamadı.', 'Delivery completion failed.')
      );
    }
  };

  const handleSendLocation = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSharing(true);
    try {
      await apiFetch('/api/carrier/location', {
        method: 'POST',
        body: JSON.stringify({
          latitude: Number(lat),
          longitude: Number(lng),
        }),
      });
      toast.success(t('Canlı konum kaydedildi.', 'Live location saved.'));
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Konum güncellenemedi.', 'Could not update location.')
      );
    } finally {
      setSharing(false);
    }
  };

  const handleUseBrowserGps = () => {
    if (!navigator.geolocation) {
      setGpsStatusNote(
        t(
          'Tarayıcı konum desteği yok; manuel veya simülasyon koordinatı kullanabilirsiniz.',
          'Geolocation unsupported; you may use manual or simulated coordinates.'
        )
      );
      toast.error(t('Tarayıcı konum servisi desteklenmiyor.', 'Geolocation not supported.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextLat = pos.coords.latitude.toFixed(6);
        const nextLng = pos.coords.longitude.toFixed(6);
        setLat(nextLat);
        setLng(nextLng);
        setGpsStatusNote(null);
        await apiFetch('/api/carrier/location', {
          method: 'POST',
          body: JSON.stringify({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            speedKmh: pos.coords.speed ? pos.coords.speed * 3.6 : null,
          }),
        });
        toast.success(t('GPS konumu güncellendi.', 'GPS location updated.'));
      },
      () => {
        setGpsStatusNote(
          t(
            'Konum izni alınamadı; test için simülasyon veya manuel koordinat gönderebilirsiniz.',
            'Location permission denied; use simulation or manual coordinates.'
          )
        );
        toast.error(t('Konum izni alınamadı.', 'Location permission denied.'));
      }
    );
  };

  const handleSimulateRouteStep = async () => {
    const jitterLat = (39.92 + (Math.random() - 0.5) * 0.6).toFixed(6);
    const jitterLng = (32.85 + (Math.random() - 0.5) * 0.8).toFixed(6);
    setLat(jitterLat);
    setLng(jitterLng);
    setGpsStatusNote(
      t(
        'Simülasyon modu aktif: örnek güzergâh koordinatı bildirildi.',
        'Simulation mode active: sample route coordinate broadcasted.'
      )
    );
    try {
      await apiFetch('/api/carrier/location', {
        method: 'POST',
        body: JSON.stringify({
          latitude: Number(jitterLat),
          longitude: Number(jitterLng),
          speedKmh: 72,
        }),
      });
      toast.success(t('Simülasyon konumu gönderildi.', 'Simulated location sent.'));
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Konum güncellenemedi.', 'Could not update location.')
      );
    }
  };

  if (mode === 'location') {
    return (
      <div className="container mx-auto px-4 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {t('Canlı Konum Paylaşımı', 'Live Location Sharing')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t(
              'Yönetim paneli ve yük sahipleri için anlık GPS koordinatlarınızı yayınlayın.',
              'Broadcast real-time GPS coordinates for shippers and dispatch managers.'
            )}
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle>{t('Koordinat Bildir', 'Broadcast Coordinates')}</CardTitle>
              <CardDescription>
                {t(
                  'Cihaz GPS verisi veya manuel koordinat gönderin.',
                  'Send device GPS telemetry or enter coordinates manually.'
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-2 sm:grid-cols-2">
                <Button type="button" variant="hero" onClick={handleUseBrowserGps}>
                  <MapPin className="h-4 w-4" /> {t('Cihaz GPS Paylaş', 'Share Device GPS')}
                </Button>
                <Button type="button" variant="outline" onClick={handleSimulateRouteStep}>
                  <Navigation className="h-4 w-4" /> {t('Simülasyon Adımı', 'Simulate Route')}
                </Button>
              </div>
              {gpsStatusNote && (
                <p className="rounded-md border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                  {gpsStatusNote}
                </p>
              )}
              <form onSubmit={handleSendLocation} className="space-y-3 border-t pt-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="gps-lat">{t('Enlem (Lat)', 'Latitude')}</Label>
                    <Input id="gps-lat" value={lat} onChange={(e) => setLat(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="gps-lng">{t('Boylam (Lng)', 'Longitude')}</Label>
                    <Input id="gps-lng" value={lng} onChange={(e) => setLng(e.target.value)} />
                  </div>
                </div>
                <Button type="submit" variant="outline" disabled={sharing} className="w-full">
                  {t('Koordinatı Kaydet', 'Save Coordinates')}
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="lg:col-span-7">
            <MapTracker
              markers={[{ lat: Number(lat) || 41.0082, lng: Number(lng) || 28.9784 }]}
              center={[Number(lat) || 41.0082, Number(lng) || 28.9784]}
              className="h-[380px] w-full rounded-xl border border-border"
            />
          </div>
        </div>
      </div>
    );
  }

  if (role === 'surucu') {
    return (
      <div className="container mx-auto px-4 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {t('Sürücü Görevlerim', 'My Driver Assignments')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t(
              'Filo yöneticiniz tarafından atanan taşıma görevlerini kabul edin, sevkiyatı başlatın ve teslimatı tamamlayın.',
              'Accept assigned transport jobs from your carrier fleet, start transit, and confirm delivery.'
            )}
          </p>
        </div>

        {driverTasksLoading ? (
          <div className="text-sm text-muted-foreground">{t('Yükleniyor...', 'Loading...')}</div>
        ) : driverTasks.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              {t('Henüz hesabınıza atanmış bir sürücü görevi yok.', 'No driver tasks assigned to your account yet.')}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {driverTasks.map((task) => (
              <Card key={task.id}>
                <CardContent className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-base">
                        {task.loadTitle || t('Taşıma Görevi', 'Transport Job')}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {task.pickupAddress} → {task.deliveryAddress}
                        {task.vehicleType ? ` · ${vehicleLabel(task.vehicleType, lang)}` : ''}
                        {task.vehiclePlate ? ` · ${task.vehiclePlate}` : ''}
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-primary">
                      {statusLabel(task.loadStatus || task.status, lang)}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(task.status === 'pending_driver' || task.status === 'auto_assigned') && (
                      <>
                        <Button size="sm" onClick={() => handleDriverRespond(task.id, true)}>
                          {t('Kabul Et & Yola Çık', 'Accept & Start Transit')}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDriverRespond(task.id, false)}
                        >
                          {t('Reddet', 'Decline')}
                        </Button>
                      </>
                    )}
                    {task.loadStatus === 'in_transit' && (
                      <Button size="sm" onClick={() => setCompletingJobId(task.requestId)}>
                        <CheckCircle2 className="h-4 w-4" />{' '}
                        {t('Teslimatı Tamamla', 'Complete Delivery')}
                      </Button>
                    )}
                  </div>

                  {completingJobId === task.requestId && (
                    <form
                      onSubmit={handleCompleteDelivery}
                      className="rounded-lg border bg-muted/20 p-3 space-y-3"
                    >
                      <div className="grid gap-2 sm:grid-cols-3">
                        <Input
                          required
                          value={recipientName}
                          onChange={(e) => setRecipientName(e.target.value)}
                          placeholder={t('Teslim Alan Ad Soyad', 'Recipient Full Name')}
                        />
                        <Input
                          value={recipientPhone}
                          onChange={(e) => setRecipientPhone(e.target.value)}
                          placeholder={t('Teslim Alan Telefon', 'Recipient Phone')}
                        />
                        <Input
                          value={recipientRole}
                          onChange={(e) => setRecipientRole(e.target.value)}
                          placeholder={t('Görevi', 'Role')}
                        />
                      </div>
                      <div className="flex gap-2">
                        <Button type="submit" size="sm">
                          {t('Teslimatı Onayla', 'Confirm Delivery')}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setCompletingJobId(null)}
                        >
                          {t('Vazgeç', 'Cancel')}
                        </Button>
                      </div>
                    </form>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8 space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {t('Taşıyıcı Filo & Görev Yönetimi', 'Carrier Fleet & Dispatch Management')}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t(
            'Araçlarınızı, sürücülerinizi (ehliyet fotoğrafı dahil) yönetin, işlere atama yapın ve teslimatları tamamlayın.',
            'Manage vehicles and drivers (including license photos), assign them to loads, and complete deliveries.'
          )}
        </p>
      </div>

      {isLoading ? (
        <div className="text-sm text-muted-foreground">{t('Yükleniyor...', 'Loading...')}</div>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Truck className="h-5 w-5 text-primary" /> {t('Araçlar', 'Vehicles')} (
                  {data?.vehicles.length ?? 0})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={handleAddVehicle} className="grid gap-2 sm:grid-cols-3">
                  <Input
                    required
                    value={plate}
                    onChange={(e) => setPlate(e.target.value)}
                    placeholder={t('Plaka (34 ABC 12)', 'Plate (34 ABC 12)')}
                  />
                  <Input
                    value={brandModel}
                    onChange={(e) => setBrandModel(e.target.value)}
                    placeholder={t('Marka / Model', 'Make / Model')}
                  />
                  <div className="flex gap-2">
                    <Input
                      type="number"
                      value={capacityKg}
                      onChange={(e) => setCapacityKg(e.target.value)}
                      placeholder={t('Kapasite (kg)', 'Capacity (kg)')}
                    />
                    <Button type="submit" size="icon">
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                </form>

                <div className="divide-y rounded-lg border">
                  {(data?.vehicles ?? []).length === 0 ? (
                    <p className="p-4 text-xs text-muted-foreground">
                      {t('Kayıtlı araç yok.', 'No registered vehicles.')}
                    </p>
                  ) : (
                    data?.vehicles.map((v) => (
                      <div key={v.id} className="flex items-center justify-between p-3 text-sm">
                        <div>
                          <span className="font-mono font-semibold">{v.plate}</span>
                          {v.brandModel && (
                            <span className="ml-2 text-muted-foreground">· {v.brandModel}</span>
                          )}
                          {v.loadCapacityKg && (
                            <span className="ml-2 text-xs text-muted-foreground tabular-nums">
                              · {v.loadCapacityKg} kg
                            </span>
                          )}
                        </div>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => handleDeleteVehicle(v.id)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <UserCheck className="h-5 w-5 text-primary" /> {t('Sürücüler', 'Drivers')} (
                  {data?.drivers.length ?? 0})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={handleAddDriver} className="space-y-2.5">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      required
                      value={driverName}
                      onChange={(e) => setDriverName(e.target.value)}
                      placeholder={t('Ad Soyad', 'Full Name')}
                    />
                    <Input
                      type="email"
                      value={driverEmail}
                      onChange={(e) => setDriverEmail(e.target.value)}
                      placeholder={t('Sürücü E-posta (Android/Web)', 'Driver Email (Android/Web)')}
                    />
                    <Input
                      value={driverPhone}
                      onChange={(e) => setDriverPhone(e.target.value)}
                      placeholder={t('Telefon', 'Phone')}
                    />
                    <Input
                      value={driverLicense}
                      onChange={(e) => setDriverLicense(e.target.value)}
                      placeholder={t('Ehliyet No', 'License No')}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted">
                      <ImagePlus className="h-3.5 w-3.5 text-primary" />
                      <span>
                        {driverLicensePhoto
                          ? t('Ehliyet Fotoğrafı Seçildi', 'License Photo Selected')
                          : t('Ehliyet Fotoğrafı Ekle', 'Add License Photo')}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={handleLicenseFileChange}
                      />
                    </label>
                    <Button type="submit" size="sm">
                      <Plus className="h-4 w-4" /> {t('Sürücü Ekle', 'Add Driver')}
                    </Button>
                  </div>
                </form>

                <div className="divide-y rounded-lg border">
                  {(data?.drivers ?? []).length === 0 ? (
                    <p className="p-4 text-xs text-muted-foreground">
                      {t('Kayıtlı sürücü yok.', 'No registered drivers.')}
                    </p>
                  ) : (
                    data?.drivers.map((d) => (
                      <div key={d.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                        <div className="flex items-center gap-3 min-w-0">
                          {d.licensePhotoUrl && (
                            <img
                              src={d.licensePhotoUrl}
                              alt={`${d.fullName} license`}
                              className="h-10 w-14 rounded border object-cover shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{d.fullName}</div>
                            <div className="text-xs text-muted-foreground truncate">
                              {d.phone || '-'}
                              {d.licenseNo ? ` · ${d.licenseNo}` : ''}
                              {d.driverEmail ? ` · ${d.driverEmail}` : ''}
                            </div>
                          </div>
                        </div>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => handleDeleteDriver(d.id)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ClipboardCheck className="h-5 w-5 text-primary" />{' '}
                {t('Atanan Görevler & Teslimat', 'Assigned Jobs & Delivery')} ({data?.jobs.length ?? 0})
              </CardTitle>
              <CardDescription>
                {t(
                  'Size atanan taşıma işlerine araç ve sürücü atayın, sevkiyatı başlatın ve teslimat tamamlandığında alıcı bilgileriyle faturayı otomatik oluşturun.',
                  'Assign vehicles and drivers to your jobs, start transit, and complete delivery with recipient details to trigger auto-invoicing.'
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {(data?.jobs ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t('Henüz size atanmış taşıma işi yok.', 'No jobs assigned to you yet.')}
                </p>
              ) : (
                <div className="divide-y rounded-lg border">
                  {data?.jobs.map((job) => {
                    const currentAssign = data.assignments.find((a) => a.requestId === job.id);
                    const selectedVeh = assignVehicle[job.id] ?? currentAssign?.vehicleId ?? '';
                    const selectedDrv = assignDriver[job.id] ?? currentAssign?.driverId ?? '';

                    return (
                      <div key={job.id} className="p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold">{job.title}</div>
                            <div className="text-xs text-muted-foreground">
                              {job.pickupAddress} → {job.deliveryAddress} ·{' '}
                              <span className="font-medium text-foreground">
                                {statusLabel(job.status, lang)}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {job.status === 'assigned' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleMarkTransit(job.id)}
                              >
                                {t('Yola Çıktı', 'Start Transit')}
                              </Button>
                            )}
                            {(job.status === 'assigned' || job.status === 'in_transit') && (
                              <Button size="sm" onClick={() => setCompletingJobId(job.id)}>
                                <CheckCircle2 className="h-4 w-4" />{' '}
                                {t('Teslimatı Tamamla', 'Complete Delivery')}
                              </Button>
                            )}
                          </div>
                        </div>

                        {job.status !== 'completed' && job.status !== 'cancelled' && (
                          <div className="grid gap-2 sm:grid-cols-3 items-center">
                            <select
                              value={selectedVeh}
                              onChange={(e) =>
                                setAssignVehicle((prev) => ({
                                  ...prev,
                                  [job.id]: e.target.value,
                                }))
                              }
                              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
                            >
                              <option value="">{t('Araç Seçin...', 'Select Vehicle...')}</option>
                              {data.vehicles.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.plate} {v.brandModel ? `(${v.brandModel})` : ''}
                                </option>
                              ))}
                            </select>

                            <select
                              value={selectedDrv}
                              onChange={(e) =>
                                setAssignDriver((prev) => ({
                                  ...prev,
                                  [job.id]: e.target.value,
                                }))
                              }
                              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
                            >
                              <option value="">{t('Sürücü Seçin...', 'Select Driver...')}</option>
                              {data.drivers.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.fullName}
                                </option>
                              ))}
                            </select>

                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleAssignJob(job.id)}
                            >
                              {t('Göreve Ata / Güncelle', 'Assign / Update')}
                            </Button>
                          </div>
                        )}

                        {completingJobId === job.id && (
                          <form
                            onSubmit={handleCompleteDelivery}
                            className="rounded-lg border bg-muted/20 p-3 space-y-3"
                          >
                            <div className="text-xs font-semibold">
                              {t(
                                'Teslimat Onayı (Alıcı Bilgileri + Otomatik Fatura & %10 Komisyon)',
                                'Delivery Confirmation (Recipient Info + Auto-Invoice & 10% Commission)'
                              )}
                            </div>
                            <div className="grid gap-2 sm:grid-cols-3">
                              <Input
                                required
                                value={recipientName}
                                onChange={(e) => setRecipientName(e.target.value)}
                                placeholder={t('Teslim Alan Ad Soyad', 'Recipient Full Name')}
                              />
                              <Input
                                value={recipientPhone}
                                onChange={(e) => setRecipientPhone(e.target.value)}
                                placeholder={t('Teslim Alan Telefon', 'Recipient Phone')}
                              />
                              <Input
                                value={recipientRole}
                                onChange={(e) => setRecipientRole(e.target.value)}
                                placeholder={t('Görevi (ör. Depo Sorumlusu)', 'Role (e.g. Warehouse Mgr)')}
                              />
                            </div>
                            <div className="flex gap-2">
                              <Button type="submit" size="sm">
                                {t('Teslimatı Onayla ve Faturalandır', 'Confirm & Issue Invoice')}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setCompletingJobId(null)}
                              >
                                {t('Vazgeç', 'Cancel')}
                              </Button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
