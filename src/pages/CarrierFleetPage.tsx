import { useState } from 'react';
import { Link } from 'react-router-dom';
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
  ChevronRight,
  Phone,
  Mail,
  IdCard,
  Route,
  Gauge,
  FileSignature,
  Wallet,
  BarChart3,
  Smartphone,
  Pencil,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MapTracker } from '@/components/MapTracker';
import { RoleDispatchPanel } from '@/components/RoleDispatchPanel';
import { CarrierFinanceProfileCard } from '@/components/CarrierFinanceProfileCard';
import { apiFetch } from '@/lib/api';
import { LOAD_VEHICLE_TYPES, statusLabel, vehicleLabel } from '@/lib/constants';
import { evaluateFleetAssignmentCompliance } from '@/lib/fleet-compliance';
import { isDriverRole } from '@/lib/identifiers';
import { getCurrentGpsPosition } from '@/lib/native-shell';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { toast } from 'sonner';

interface FleetVehicle {
  id: string;
  vehicleCode?: string;
  plate: string;
  brandModel: string | null;
  vehicleType?: string | null;
  status?: 'boşta' | 'seferde';
  loadCapacityKg: number | null;
  chassisNo?: string | null;
  trackerDeviceNo?: string | null;
}

interface FleetDriver {
  id: string;
  driverCode?: string;
  fullName: string;
  phone: string | null;
  phoneNormalized?: string | null;
  licenseNo: string | null;
  driverEmail: string | null;
  driverUserId?: string | null;
  pairedDeviceId?: string | null;
  pairedAt?: string | null;
  licensePhotoUrl: string | null;
  vehicleId: string | null;
  srcApproved?: boolean;
  psikoteknikApproved?: boolean;
  documentsVerified?: boolean;
}

interface FleetJob {
  id: string;
  requestCode?: string;
  tripCode?: string | null;
  title: string;
  pickupAddress: string;
  deliveryAddress: string;
  weightKg?: number | null;
  vehicleType?: string | null;
  paymentStatus?: string | null;
  status: string;
  assignedVehiclePlate?: string | null;
  assignedDriverId?: string | null;
  assignedDriverUserId?: string | null;
  assignedDriverEmail?: string | null;
  assignedDriverName?: string | null;
}

interface FleetAssignment {
  id: string;
  assignmentCode?: string | null;
  requestId: string;
  requestCode?: string;
  tripCode?: string | null;
  vehicleId: string | null;
  vehicleCode?: string | null;
  vehiclePlate?: string | null;
  vehicleBrandModel?: string | null;
  driverId: string | null;
  driverCode?: string | null;
  driverUserId?: string | null;
  driverEmail?: string | null;
  driverName?: string | null;
  pickupAddress?: string | null;
  deliveryAddress?: string | null;
  weightKg?: number | null;
  status: string | null;
  bridgeStatus?: 'bekliyor' | 'aktif' | 'tamamlandı';
  assignedAt?: string | null;
  notes: string | null;
}

interface FleetTrip {
  id: string;
  tripId: string;
  assignmentId: string;
  requestId: string;
  requestCode?: string | null;
  vehicleId?: string | null;
  driverId?: string | null;
  origin: string;
  destination: string;
  cargoDetails: string;
  status: string;
  createdAt?: string;
  updatedAt?: string;
}

interface FleetLiveLocation {
  id: string;
  carrierId: string;
  driverUserId: string | null;
  driverName: string | null;
  activeRequestId: string | null;
  latitude: number;
  longitude: number;
  speedKmh: number | null;
  updatedAt: string;
}

interface FleetContract {
  id: string;
  requestId: string;
  loadTitle: string;
  price: number;
  customerApprovedAt: string | null;
  carrierApprovedAt: string | null;
  fullySignedAt: string | null;
  createdAt: string;
}

interface FleetInvoice {
  id: string;
  requestId: string | null;
  amount: number;
  issuedAt: string;
}

interface FleetResponse {
  vehicles: FleetVehicle[];
  drivers: FleetDriver[];
  jobs: FleetJob[];
  assignments: FleetAssignment[];
  trips?: FleetTrip[];
  liveLocations?: FleetLiveLocation[];
  contracts?: FleetContract[];
  invoices?: FleetInvoice[];
}

interface DriverAssignmentItem {
  id: string;
  assignmentCode?: string | null;
  requestId: string;
  requestCode?: string;
  tripCode?: string | null;
  status: string;
  bridgeStatus?: 'bekliyor' | 'aktif' | 'tamamlandı';
  assignedAt?: string | null;
  loadTitle: string | null;
  pickupAddress: string | null;
  deliveryAddress: string | null;
  cargoDetails?: string | null;
  weightKg: number | null;
  vehicleType: string | null;
  loadStatus: string | null;
  vehicleCode?: string | null;
  vehiclePlate: string | null;
  vehicleBrandModel: string | null;
  driverCode?: string | null;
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

export function CarrierFleetPage({ mode = 'fleet' }: { mode?: 'fleet' | 'location' | 'assign' }) {
  const { role, dbUser } = useAuth();
  const { lang, t } = useLanguage();
  const qc = useQueryClient();

  const [plate, setPlate] = useState('');
  const [brandModel, setBrandModel] = useState('');
  const [vehicleType, setVehicleType] = useState('kamyon_orta');
  const [capacityKg, setCapacityKg] = useState('');
  const [chassisNo, setChassisNo] = useState('');
  const [trackerDeviceNo, setTrackerDeviceNo] = useState('');

  const [editingVehicleSpecs, setEditingVehicleSpecs] = useState(false);
  const [editChassisNo, setEditChassisNo] = useState('');
  const [editTrackerDeviceNo, setEditTrackerDeviceNo] = useState('');
  const [savingVehicleSpecs, setSavingVehicleSpecs] = useState(false);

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

  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);

  const isDriver = isDriverRole(role);
  const isFleetOrAssign = mode === 'fleet' || mode === 'assign';

  const { data, isLoading } = useQuery({
    queryKey: ['carrier-fleet'],
    queryFn: () => apiFetch<FleetResponse>('/api/carrier/fleet'),
    enabled: isFleetOrAssign && !isDriver,
  });

  const { data: driverTasks = [], isLoading: driverTasksLoading } = useQuery({
    queryKey: ['driver-assignments'],
    queryFn: () => apiFetch<DriverAssignmentItem[]>('/api/driver/assignments'),
    enabled: isFleetOrAssign && isDriver,
  });

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiFetch<{ id: string; vehicleCode?: string }>(
        '/api/carrier/vehicles',
        {
          method: 'POST',
          body: JSON.stringify({
            plate,
            brandModel,
            vehicleType,
            loadCapacityKg: capacityKg ? Number(capacityKg) : null,
            chassisNo: chassisNo.trim() || null,
            trackerDeviceNo: trackerDeviceNo.trim() || null,
          }),
        }
      );
      setPlate('');
      setBrandModel('');
      setCapacityKg('');
      setChassisNo('');
      setTrackerDeviceNo('');
      toast.success(
        created?.vehicleCode
          ? t(
              `Araç filoya kaydedildi (Vehicle_ID: ${created.vehicleCode}).`,
              `Vehicle registered to fleet (Vehicle_ID: ${created.vehicleCode}).`
            )
          : t('Araç filoya eklendi.', 'Vehicle added to fleet.')
      );
      qc.invalidateQueries({ queryKey: ['carrier-fleet'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Araç eklenemedi.', 'Could not add vehicle.')
      );
    }
  };

  const handleSaveVehicleSpecs = async (vehicleId: string) => {
    setSavingVehicleSpecs(true);
    try {
      await apiFetch(`/api/carrier/vehicles/${vehicleId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          chassisNo: editChassisNo.trim() || null,
          trackerDeviceNo: editTrackerDeviceNo.trim() || null,
        }),
      });
      toast.success(
        t('Şasi ve takip cihazı bilgileri güncellendi.', 'Chassis and tracker device updated.')
      );
      setEditingVehicleSpecs(false);
      qc.invalidateQueries({ queryKey: ['carrier-fleet'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Araç güncellenemedi.', 'Could not update vehicle.')
      );
    } finally {
      setSavingVehicleSpecs(false);
    }
  };

  const handleUpdateVehicleStatus = async (vehicleId: string, nextStatus: 'boşta' | 'seferde') => {
    try {
      await apiFetch(`/api/carrier/vehicles/${vehicleId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      toast.success(
        nextStatus === 'seferde'
          ? t('Araç durumu "Seferde" olarak güncellendi.', 'Vehicle status updated to "On Trip".')
          : t('Araç durumu "Boşta" olarak güncellendi.', 'Vehicle status updated to "Idle".')
      );
      qc.invalidateQueries({ queryKey: ['carrier-fleet'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Araç durumu güncellenemedi.', 'Could not update vehicle status.')
      );
    }
  };

  const handleDeleteVehicle = async (id: string) => {
    try {
      await apiFetch(`/api/carrier/vehicles/${id}`, { method: 'DELETE' });
      if (selectedVehicleId === id) setSelectedVehicleId(null);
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
      const created = await apiFetch<{ id: string; driverCode?: string }>('/api/carrier/drivers', {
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
      toast.success(
        created?.driverCode
          ? t(
              `Sürücü kaydedildi (Driver_ID: ${created.driverCode}).`,
              `Driver registered (Driver_ID: ${created.driverCode}).`
            )
          : t('Sürücü eklendi.', 'Driver added.')
      );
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
      if (selectedDriverId === id) setSelectedDriverId(null);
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

  const handleUseBrowserGps = async () => {
    try {
      const point = await getCurrentGpsPosition();
      const nextLat = point.latitude.toFixed(6);
      const nextLng = point.longitude.toFixed(6);
      setLat(nextLat);
      setLng(nextLng);
      setGpsStatusNote(null);
      await apiFetch('/api/carrier/location', {
        method: 'POST',
        body: JSON.stringify({
          latitude: point.latitude,
          longitude: point.longitude,
          speedKmh: point.speedKmh,
        }),
      });
      toast.success(t('GPS konumu güncellendi.', 'GPS location updated.'));
    } catch (err) {
      setGpsStatusNote(
        t(
          'Konum izni alınamadı; test için simülasyon veya manuel koordinat gönderebilirsiniz.',
          'Location permission denied; use simulation or manual coordinates.'
        )
      );
      toast.error(
        err instanceof Error
          ? err.message
          : t('Konum izni alınamadı.', 'Location permission denied.')
      );
    }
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

  if (isDriver) {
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

        <RoleDispatchPanel />

        <Card className="border-primary/25 bg-primary/5">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4 text-xs">
            <div className="flex items-start gap-3">
              <Smartphone className="h-5 w-5 text-primary shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="text-sm font-semibold text-foreground">
                  {t('Sürücü Profili & Cihaz Eşleştirmesi', 'Driver Profile & Device Pairing')}
                </div>
                <div className="text-muted-foreground">
                  {t('Telefon', 'Phone')}:{' '}
                  <span className="font-medium text-foreground">
                    {dbUser?.phone || t('Tanımlı değil', 'Not set')}
                  </span>
                  {' · '}
                  {t('Cihaz', 'Device')}:{' '}
                  <span className="font-mono text-foreground">
                    {dbUser?.pairedDeviceId || t('Eşleştirme bekleniyor', 'Pending pairing')}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border bg-background px-2.5 py-1 font-mono text-xs font-semibold text-primary">
                Driver_ID: {dbUser?.driverCode || 'DRV-PENDING'}
              </span>
              {dbUser?.pairedDeviceId && (
                <span className="rounded-md bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {t('Cihaz Eşleşti', 'Device Paired')}
                </span>
              )}
            </div>
          </CardContent>
        </Card>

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
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {task.tripCode && (
                          <span className="rounded bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary">
                            Trip_ID: {task.tripCode}
                          </span>
                        )}
                        {task.assignmentCode && (
                          <span className="rounded border bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                            Atama: {task.assignmentCode}
                          </span>
                        )}
                        {task.requestCode && (
                          <span className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] font-medium text-foreground">
                            {t('Talep ID', 'Request ID')}: {task.requestCode}
                          </span>
                        )}
                        {task.vehicleCode && (
                          <span className="rounded border bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                            Vehicle_ID: {task.vehicleCode}
                          </span>
                        )}
                      </div>
                      <div className="font-semibold text-base">
                        {task.loadTitle || t('Taşıma Görevi', 'Transport Job')}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {task.pickupAddress} → {task.deliveryAddress}
                        {task.vehicleType ? ` · ${vehicleLabel(task.vehicleType, lang)}` : ''}
                        {task.vehiclePlate ? ` · ${task.vehiclePlate}` : ''}
                      </div>
                      {task.cargoDetails && (
                        <div className="text-[11px] text-muted-foreground">
                          {task.cargoDetails}
                        </div>
                      )}
                    </div>
                    <span className="text-xs font-semibold text-primary">
                      {statusLabel(task.bridgeStatus || task.loadStatus || task.status, lang)}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(task.status === 'bekliyor' ||
                      task.status === 'pending_driver' ||
                      task.status === 'auto_assigned') && (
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
                    {(task.loadStatus === 'in_transit' || task.bridgeStatus === 'aktif') && (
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

        <CarrierFinanceProfileCard
          carrierUid={dbUser?.uid || dbUser?.id || 'driver-self'}
          carrierName={dbUser?.fullName || dbUser?.companyName || 'Bireysel Sürücü'}
          carrierEmail={dbUser?.email}
          carrierRole="driver"
        />
      </div>
    );
  }

  const handleSignContract = async (contractId: string) => {
    try {
      await apiFetch(`/api/contracts/${contractId}/sign`, { method: 'POST' });
      toast.success(t('Sözleşme dijital olarak onaylandı.', 'Contract digitally signed.'));
      qc.invalidateQueries({ queryKey: ['carrier-fleet'] });
      qc.invalidateQueries({ queryKey: ['contracts'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Onaylanamadı.', 'Approval failed.'));
    }
  };

  const numLocale = lang === 'en' ? 'en-US' : 'tr-TR';
  const vehicles = data?.vehicles ?? [];
  const drivers = data?.drivers ?? [];
  const jobs = data?.jobs ?? [];
  const assignments = data?.assignments ?? [];
  const tripsList = data?.trips ?? [];
  const liveLocations = data?.liveLocations ?? [];
  const fleetContracts = data?.contracts ?? [];
  const fleetInvoices = data?.invoices ?? [];
  const jobById = new Map(jobs.map((j) => [j.id, j]));
  const tripByRequestId = new Map(tripsList.map((tr) => [tr.requestId, tr]));
  const contractByRequestId = new Map(fleetContracts.map((c) => [c.requestId, c]));

  const formatUpdatedAt = (iso?: string | null) => {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-US', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getVehicleCardInfo = (vehicle: FleetVehicle) => {
    const matchingAssignments = assignments.filter((a) => a.vehicleId === vehicle.id);
    const activeAssignment =
      matchingAssignments.find((a) => {
        const j = jobById.get(a.requestId);
        return j && (j.status === 'in_transit' || j.status === 'assigned');
      }) ??
      matchingAssignments.find(
        (a) => a.status === 'aktif' || a.status === 'in_transit' || a.status === 'accepted'
      ) ??
      null;
    const activeJob = activeAssignment ? jobById.get(activeAssignment.requestId) ?? null : null;
    const isOnRoad =
      vehicle.status === 'seferde' ||
      Boolean(activeJob) ||
      Boolean(
        activeAssignment &&
          (activeAssignment.status === 'aktif' ||
            activeAssignment.status === 'in_transit' ||
            activeAssignment.status === 'accepted')
      );

    const linkedDriver =
      (activeAssignment?.driverId
        ? drivers.find((d) => d.id === activeAssignment.driverId)
        : null) ??
      drivers.find((d) => d.vehicleId === vehicle.id) ??
      (() => {
        const anyWithDriver = matchingAssignments.find((a) => a.driverId);
        return anyWithDriver ? drivers.find((d) => d.id === anyWithDriver.driverId) ?? null : null;
      })();

    const driverNameResolved =
      linkedDriver?.fullName ||
      activeAssignment?.driverName ||
      matchingAssignments.find((a) => a.driverName)?.driverName ||
      null;

    const liveLocation =
      (activeJob ? liveLocations.find((l) => l.activeRequestId === activeJob.id) : null) ??
      (linkedDriver?.driverUserId
        ? liveLocations.find((l) => l.driverUserId === linkedDriver.driverUserId)
        : null) ??
      (driverNameResolved
        ? liveLocations.find(
            (l) => l.driverName?.trim().toLowerCase() === driverNameResolved.trim().toLowerCase()
          )
        : null) ??
      (isOnRoad ? liveLocations[0] ?? null : null);

    const locationText = liveLocation
      ? `${liveLocation.latitude.toFixed(4)}, ${liveLocation.longitude.toFixed(4)}`
      : activeJob
        ? `${activeJob.pickupAddress} → ${activeJob.deliveryAddress}`
        : null;

    return {
      isOnRoad,
      activeJob,
      driver: linkedDriver,
      driverName: driverNameResolved,
      liveLocation,
      locationText,
    };
  };

  const getDriverCardInfo = (driver: FleetDriver) => {
    const cleanDriverEmail = driver.driverEmail?.trim().toLowerCase() ?? null;
    const matchingAssignments = assignments.filter(
      (a) =>
        a.driverId === driver.id ||
        (driver.driverUserId && a.driverUserId === driver.driverUserId) ||
        (cleanDriverEmail && a.driverEmail?.trim().toLowerCase() === cleanDriverEmail)
    );
    const matchingJobs = jobs.filter(
      (j) =>
        j.assignedDriverId === driver.id ||
        (driver.driverUserId && j.assignedDriverUserId === driver.driverUserId) ||
        (cleanDriverEmail && j.assignedDriverEmail?.trim().toLowerCase() === cleanDriverEmail) ||
        matchingAssignments.some((a) => a.requestId === j.id)
    );

    const activeAssignment =
      matchingAssignments.find((a) => {
        const j = jobById.get(a.requestId);
        return j && (j.status === 'in_transit' || j.status === 'assigned');
      }) ??
      matchingAssignments.find(
        (a) => a.status === 'aktif' || a.status === 'in_transit' || a.status === 'accepted'
      ) ??
      null;
    const activeJob =
      (activeAssignment ? jobById.get(activeAssignment.requestId) ?? null : null) ??
      matchingJobs.find((j) => j.status === 'in_transit' || j.status === 'assigned') ??
      null;
    const isOnRoad =
      Boolean(activeJob) ||
      Boolean(
        activeAssignment &&
          (activeAssignment.status === 'aktif' ||
            activeAssignment.status === 'in_transit' ||
            activeAssignment.status === 'accepted')
      );

    const linkedVehicle =
      (activeAssignment?.vehicleId
        ? vehicles.find((v) => v.id === activeAssignment.vehicleId)
        : null) ??
      (driver.vehicleId ? vehicles.find((v) => v.id === driver.vehicleId) : null) ??
      (() => {
        const anyWithVeh = matchingAssignments.find((a) => a.vehicleId);
        return anyWithVeh ? vehicles.find((v) => v.id === anyWithVeh.vehicleId) ?? null : null;
      })();

    const vehiclePlate =
      linkedVehicle?.plate ||
      activeAssignment?.vehiclePlate ||
      matchingAssignments.find((a) => a.vehiclePlate)?.vehiclePlate ||
      null;

    const vehicleBrandModel =
      linkedVehicle?.brandModel ||
      activeAssignment?.vehicleBrandModel ||
      matchingAssignments.find((a) => a.vehicleBrandModel)?.vehicleBrandModel ||
      null;

    const liveLocation =
      (driver.driverUserId
        ? liveLocations.find((l) => l.driverUserId === driver.driverUserId)
        : null) ??
      liveLocations.find(
        (l) => l.driverName?.trim().toLowerCase() === driver.fullName.trim().toLowerCase()
      ) ??
      (activeJob ? liveLocations.find((l) => l.activeRequestId === activeJob.id) : null) ??
      (isOnRoad ? liveLocations[0] ?? null : null);

    const locationText = liveLocation
      ? `${liveLocation.latitude.toFixed(4)}, ${liveLocation.longitude.toFixed(4)}`
      : activeJob
        ? `${activeJob.pickupAddress} → ${activeJob.deliveryAddress}`
        : null;

    const driverRequestIds = new Set<string>([
      ...matchingAssignments.map((a) => a.requestId),
      ...matchingJobs.map((j) => j.id),
    ]);
    const nonCancelledJobs = matchingJobs.filter((j) => j.status !== 'cancelled');
    const completedJobsCount = nonCancelledJobs.filter((j) => j.status === 'completed').length;
    const driverContracts = fleetContracts.filter((c) => driverRequestIds.has(c.requestId));
    const pendingContracts = driverContracts.filter((c) => !c.fullySignedAt);

    let freightVolumeKg = 0;
    for (const reqId of driverRequestIds) {
      const job = jobById.get(reqId);
      if (job?.status === 'cancelled') continue;
      const assign = matchingAssignments.find((a) => a.requestId === reqId);
      const w = job?.weightKg ?? assign?.weightKg ?? 0;
      if (typeof w === 'number' && Number.isFinite(w) && w > 0) {
        freightVolumeKg += w;
      }
    }

    const freightVolumeTl = driverContracts.reduce(
      (sum, c) => sum + (Number.isFinite(c.price) ? c.price : 0),
      0
    );

    let revenueTl = 0;
    for (const reqId of driverRequestIds) {
      const reqInvoices = fleetInvoices.filter((inv) => inv.requestId === reqId);
      if (reqInvoices.length > 0) {
        revenueTl += reqInvoices.reduce(
          (s, inv) => s + (Number.isFinite(inv.amount) ? inv.amount : 0),
          0
        );
      } else {
        const job = jobById.get(reqId);
        const contract = contractByRequestId.get(reqId);
        if (contract && (job?.status === 'completed' || Boolean(contract.fullySignedAt))) {
          revenueTl += Number.isFinite(contract.price) ? contract.price : 0;
        }
      }
    }

    return {
      isOnRoad,
      activeJob,
      vehicle: linkedVehicle,
      vehiclePlate,
      vehicleBrandModel,
      liveLocation,
      locationText,
      totalJobsCount: nonCancelledJobs.length,
      completedJobsCount,
      freightVolumeKg,
      freightVolumeTl,
      revenueTl,
      driverContracts,
      pendingContracts,
    };
  };

  const driverStatsRows = drivers.map((driver) => ({
    driver,
    info: getDriverCardInfo(driver),
  }));
  const allPendingContracts = fleetContracts.filter((c) => !c.fullySignedAt);
  const totalDriverRevenueTl = driverStatsRows.reduce((s, r) => s + r.info.revenueTl, 0);
  const totalDriverVolumeTl = driverStatsRows.reduce((s, r) => s + r.info.freightVolumeTl, 0);
  const totalDriverVolumeKg = driverStatsRows.reduce((s, r) => s + r.info.freightVolumeKg, 0);
  const fleetInvoiceRevenueTl = fleetInvoices.reduce(
    (s, inv) => s + (Number.isFinite(inv.amount) ? inv.amount : 0),
    0
  );
  const fleetContractVolumeTl = fleetContracts.reduce(
    (s, c) => s + (Number.isFinite(c.price) ? c.price : 0),
    0
  );
  const displayTotalRevenueTl = Math.max(totalDriverRevenueTl, fleetInvoiceRevenueTl);
  const displayTotalVolumeTl = Math.max(totalDriverVolumeTl, fleetContractVolumeTl);

  const selectedVehicle = selectedVehicleId
    ? vehicles.find((v) => v.id === selectedVehicleId) ?? null
    : null;
  const selectedVehicleInfo = selectedVehicle ? getVehicleCardInfo(selectedVehicle) : null;

  const selectedDriver = selectedDriverId
    ? drivers.find((d) => d.id === selectedDriverId) ?? null
    : null;
  const selectedDriverInfo = selectedDriver ? getDriverCardInfo(selectedDriver) : null;

  return (
    <div className="container mx-auto px-4 py-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {mode === 'assign'
              ? t('Filo Şoför & Araç Atama Merkezi', 'Fleet Driver & Vehicle Assignment Center')
              : t('Taşıyıcı Filo & Görev Yönetimi', 'Carrier Fleet & Dispatch Management')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {mode === 'assign'
              ? t(
                  'Kazanılan yüklere yalnızca SRC/Psikoteknik onaylı sürücü ve yükün araç tipi / tonaj kapasitesine uygun araç atayabilirsiniz.',
                  'Assign only SRC/Psychotech verified drivers and capacity-compatible vehicles to won loads.'
                )
              : t(
                  'Araçlarınızı, sürücülerinizi (ehliyet fotoğrafı dahil) yönetin, işlere atama yapın ve teslimatları tamamlayın.',
                  'Manage vehicles and drivers (including license photos), assign them to loads, and complete deliveries.'
                )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant={mode === 'assign' ? 'default' : 'outline'} asChild>
            <Link to="/filo/atama">{t('Şoför & Araç Atama', 'Driver & Vehicle Assign')}</Link>
          </Button>
          <Button size="sm" variant={mode === 'fleet' ? 'default' : 'outline'} asChild>
            <Link to="/tasiyici">{t('Tüm Filo Paneli', 'Full Fleet Panel')}</Link>
          </Button>
        </div>
      </div>

      {mode === 'assign' && !isLoading && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 text-xs text-foreground flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium">
            {t(
              'Otomatik Kurumsal Uyumluluk Aktif: SRC 3/4 + Psikoteknik belge kontrolü ve araç sınıfı/tonaj kapasite doğrulaması atama anında uygulanır.',
              'Automated Compliance Active: SRC 3/4 + Psychotech document check and vehicle type/tonnage validation are enforced on assignment.'
            )}
          </span>
          <a href="#fleet-assignment-board" className="font-semibold text-primary underline">
            {t('Atama Listesine Git ↓', 'Jump to Assignments ↓')}
          </a>
        </div>
      )}

      <RoleDispatchPanel allowCarrier />

      <CarrierFinanceProfileCard
        carrierUid={dbUser?.uid || dbUser?.id || 'carrier-self'}
        carrierName={dbUser?.companyName || dbUser?.fullName || 'Lojistik Firması'}
        carrierEmail={dbUser?.email}
        carrierRole="company"
      />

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
                <CardDescription>
                  {t(
                    'Araç kartını açmak için listeden bir araca tıklayın.',
                    'Click a vehicle in the list to open its card.'
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={handleAddVehicle} className="space-y-2">
                  <div className="grid gap-2 sm:grid-cols-4">
                    <Input
                      required
                      value={plate}
                      onChange={(e) => setPlate(e.target.value)}
                      placeholder={t('Plaka (34 ABC 12)', 'Plate (34 ABC 12)')}
                    />
                    <select
                      value={vehicleType}
                      onChange={(e) => setVehicleType(e.target.value)}
                      className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      {LOAD_VEHICLE_TYPES.filter((vt) => vt.value !== 'hepsi').map((vt) => (
                        <option key={vt.value} value={vt.value}>
                          {lang === 'en' ? vt.labelEn : vt.label}
                        </option>
                      ))}
                    </select>
                    <Input
                      value={brandModel}
                      onChange={(e) => setBrandModel(e.target.value)}
                      placeholder={t('Marka / Model', 'Make / Model')}
                    />
                    <Input
                      type="number"
                      value={capacityKg}
                      onChange={(e) => setCapacityKg(e.target.value)}
                      placeholder={t('Kapasite (kg)', 'Capacity (kg)')}
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-12">
                    <Input
                      className="sm:col-span-5 font-mono text-xs"
                      value={chassisNo}
                      onChange={(e) => setChassisNo(e.target.value)}
                      placeholder={t('Şasi Numarası (VIN)', 'Chassis Number (VIN)')}
                    />
                    <Input
                      className="sm:col-span-5 font-mono text-xs"
                      value={trackerDeviceNo}
                      onChange={(e) => setTrackerDeviceNo(e.target.value)}
                      placeholder={t('Takip Cihazı Numarası', 'Tracker Device No')}
                    />
                    <Button type="submit" size="sm" className="sm:col-span-2 w-full">
                      <Plus className="h-4 w-4" /> {t('Ekle', 'Add')}
                    </Button>
                  </div>
                </form>

                <div className="divide-y rounded-lg border">
                  {(data?.vehicles ?? []).length === 0 ? (
                    <p className="p-4 text-xs text-muted-foreground">
                      {t('Kayıtlı araç yok.', 'No registered vehicles.')}
                    </p>
                  ) : (
                    data?.vehicles.map((v) => {
                      const vInfo = getVehicleCardInfo(v);
                      return (
                        <div
                          key={v.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            setEditingVehicleSpecs(false);
                            setSelectedVehicleId(v.id);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setEditingVehicleSpecs(false);
                              setSelectedVehicleId(v.id);
                            }
                          }}
                          className="flex items-center justify-between gap-3 p-3 text-sm cursor-pointer transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-semibold text-foreground">
                                {v.plate}
                              </span>
                              {v.vehicleCode && (
                                <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                                  {v.vehicleCode}
                                </span>
                              )}
                              <span
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                  vInfo.isOnRoad
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                    : 'bg-muted text-muted-foreground'
                                }`}
                              >
                                {vInfo.isOnRoad ? t('Seferde (Yolda)', 'On Trip') : t('Boşta', 'Idle')}
                              </span>
                              {v.brandModel && (
                                <span className="text-muted-foreground">· {v.brandModel}</span>
                              )}
                              {v.loadCapacityKg && (
                                <span className="text-xs text-muted-foreground tabular-nums">
                                  · {v.loadCapacityKg} kg
                                </span>
                              )}
                            </div>
                            {(v.chassisNo || v.trackerDeviceNo) && (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-muted-foreground">
                                {v.chassisNo && (
                                  <span>
                                    {t('Şasi', 'VIN')}: {v.chassisNo}
                                  </span>
                                )}
                                {v.trackerDeviceNo && (
                                  <span>
                                    {t('Takip Cihazı', 'Tracker')}: {v.trackerDeviceNo}
                                  </span>
                                )}
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                              <span>
                                {t('Sürücü', 'Driver')}:{' '}
                                <span className="font-medium text-foreground">
                                  {vInfo.driverName || t('Atanmadı', 'Unassigned')}
                                </span>
                              </span>
                              {vInfo.locationText && (
                                <span className="inline-flex items-center gap-1 truncate">
                                  <MapPin className="h-3 w-3 text-primary shrink-0" />
                                  {vInfo.locationText}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteVehicle(v.id);
                              }}
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        </div>
                      );
                    })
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
                <CardDescription>
                  {t(
                    'Sürücü kartını açmak için listeden bir sürücüye tıklayın.',
                    'Click a driver in the list to open their card.'
                  )}
                </CardDescription>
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
                      placeholder={t(
                        'Telefon (+90 5XX... · Mobil eşleştirme)',
                        'Phone (+90 5XX... · Mobile pairing)'
                      )}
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
                    data?.drivers.map((d) => {
                      const dInfo = getDriverCardInfo(d);
                      return (
                        <div
                          key={d.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedDriverId(d.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedDriverId(d.id);
                            }
                          }}
                          className="flex items-center justify-between gap-3 p-3 text-sm cursor-pointer transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            {d.licensePhotoUrl && (
                              <img
                                src={d.licensePhotoUrl}
                                alt={`${d.fullName} — ${t('sürücü ehliyet belgesi', 'driver license document')}`}
                                loading="lazy"
                                decoding="async"
                                className="h-10 w-14 rounded border object-cover shrink-0"
                              />
                            )}
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold truncate">{d.fullName}</span>
                                {d.driverCode && (
                                  <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                                    {d.driverCode}
                                  </span>
                                )}
                                <span
                                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                    dInfo.isOnRoad
                                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                      : 'bg-muted text-muted-foreground'
                                  }`}
                                >
                                  {dInfo.isOnRoad ? t('Yolda', 'On the Road') : t('Boşta', 'Idle')}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                                    d.pairedDeviceId
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-muted-foreground'
                                  }`}
                                >
                                  <Smartphone className="h-3 w-3" />
                                  {d.pairedDeviceId
                                    ? t('Cihaz Eşleşti', 'Paired')
                                    : t('Eşleşme Bekliyor', 'Unpaired')}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                                <span>
                                  {t('Plaka', 'Plate')}:{' '}
                                  <span className="font-mono font-medium text-foreground">
                                    {dInfo.vehiclePlate || t('Atanmadı', 'Unassigned')}
                                  </span>
                                  {d.phone ? ` · ${d.phone}` : ''}
                                  {d.licenseNo ? ` · ${d.licenseNo}` : ''}
                                </span>
                                {dInfo.locationText && (
                                  <span className="inline-flex items-center gap-1 truncate">
                                    <MapPin className="h-3 w-3 text-primary shrink-0" />
                                    {dInfo.locationText}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
                                <span>
                                  {t('Ciro', 'Revenue')}:{' '}
                                  <span className="font-semibold text-foreground">
                                    {dInfo.revenueTl.toLocaleString(numLocale)} TL
                                  </span>
                                </span>
                                <span>
                                  {t('Taşıma Hacmi', 'Volume')}:{' '}
                                  <span className="font-semibold text-foreground">
                                    {dInfo.freightVolumeTl.toLocaleString(numLocale)} TL
                                  </span>
                                  {dInfo.freightVolumeKg > 0
                                    ? ` (${dInfo.freightVolumeKg.toLocaleString(numLocale)} kg)`
                                    : ''}
                                </span>
                                <span
                                  className={
                                    dInfo.pendingContracts.length > 0
                                      ? 'font-semibold text-amber-700 dark:text-amber-400'
                                      : ''
                                  }
                                >
                                  {t('Onay Bekleyen Sözleşme', 'Pending Contracts')}:{' '}
                                  {dInfo.pendingContracts.length}
                                </span>
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteDriver(d.id);
                              }}
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-wrap flex-row items-start justify-between gap-3 space-y-0">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2">
                  <BarChart3 className="h-5 w-5 text-primary" />{' '}
                  {t(
                    'Sürücü Taşıma Hacmi, Ciro & Onay Bekleyen Sözleşmeler',
                    'Driver Freight Volume, Revenue & Pending Contracts'
                  )}
                </CardTitle>
                <CardDescription>
                  {t(
                    'Lojistik firması sahibi olarak sürücülerinizin yaptığı ciroyu, taşıma hacmini ve onay bekleyen sözleşmeleri tek ekrandan izleyin.',
                    'As the logistics company owner, monitor your drivers’ revenue, freight volume, and pending contracts in one place.'
                  )}
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link to="/sozlesmeler">
                  <FileSignature className="h-4 w-4" />{' '}
                  {t('Tüm Sözleşmeler', 'All Contracts')}
                </Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border bg-muted/20 p-3.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Wallet className="h-3.5 w-3.5 text-primary" />
                    {t('Toplam Ciro', 'Total Revenue')}
                  </div>
                  <div className="text-xl font-bold tabular-nums text-foreground">
                    {displayTotalRevenueTl.toLocaleString(numLocale)} TL
                  </div>
                </div>
                <div className="rounded-lg border bg-muted/20 p-3.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Truck className="h-3.5 w-3.5 text-primary" />
                    {t('Toplam Taşıma Hacmi', 'Total Freight Volume')}
                  </div>
                  <div className="text-xl font-bold tabular-nums text-foreground">
                    {displayTotalVolumeTl.toLocaleString(numLocale)} TL
                  </div>
                  {totalDriverVolumeKg > 0 && (
                    <div className="text-xs text-muted-foreground tabular-nums">
                      {totalDriverVolumeKg.toLocaleString(numLocale)} kg
                    </div>
                  )}
                </div>
                <div className="rounded-lg border bg-muted/20 p-3.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <FileSignature className="h-3.5 w-3.5 text-primary" />
                    {t('Onay Bekleyen Sözleşme', 'Pending Contracts')}
                  </div>
                  <div className="text-xl font-bold tabular-nums text-foreground">
                    {allPendingContracts.length}
                  </div>
                </div>
              </div>

              {driverStatsRows.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {t('Sürücü Bazlı Özet', 'Per-Driver Breakdown')}
                  </div>
                  <div className="divide-y rounded-lg border">
                    {driverStatsRows.map(({ driver, info }) => (
                      <div
                        key={driver.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedDriverId(driver.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedDriverId(driver.id);
                          }
                        }}
                        className="grid gap-3 p-3 text-sm sm:grid-cols-12 sm:items-center cursor-pointer transition-colors hover:bg-muted/50"
                      >
                        <div className="sm:col-span-4 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold truncate">{driver.fullName}</span>
                            <span
                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                info.isOnRoad
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                  : 'bg-muted text-muted-foreground'
                              }`}
                            >
                              {info.isOnRoad ? t('Yolda', 'On Road') : t('Boşta', 'Idle')}
                            </span>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {info.vehiclePlate ? `${info.vehiclePlate} · ` : ''}
                            {info.totalJobsCount} {t('sevkiyat', 'shipments')} ({info.completedJobsCount}{' '}
                            {t('tamamlandı', 'completed')})
                          </div>
                        </div>
                        <div className="sm:col-span-3 text-xs tabular-nums">
                          <div className="text-muted-foreground">{t('Taşıma Hacmi', 'Freight Volume')}</div>
                          <div className="font-semibold text-foreground">
                            {info.freightVolumeTl.toLocaleString(numLocale)} TL
                            {info.freightVolumeKg > 0
                              ? ` · ${info.freightVolumeKg.toLocaleString(numLocale)} kg`
                              : ''}
                          </div>
                        </div>
                        <div className="sm:col-span-2 text-xs tabular-nums">
                          <div className="text-muted-foreground">{t('Yaptığı Ciro', 'Revenue')}</div>
                          <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {info.revenueTl.toLocaleString(numLocale)} TL
                          </div>
                        </div>
                        <div className="sm:col-span-3 flex items-center justify-between gap-2 text-xs">
                          <div>
                            <div className="text-muted-foreground">
                              {t('Onay Bekleyen Sözleşme', 'Pending Contracts')}
                            </div>
                            <div
                              className={`font-semibold tabular-nums ${
                                info.pendingContracts.length > 0
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-foreground'
                              }`}
                            >
                              {info.pendingContracts.length} {t('adet', 'pending')}
                            </div>
                          </div>
                          <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('Onay Bekleyen Sözleşmeler', 'Pending Contracts')} ({allPendingContracts.length})
                </div>
                {allPendingContracts.length === 0 ? (
                  <p className="rounded-lg border border-dashed p-4 text-xs text-muted-foreground">
                    {t(
                      'Şu anda onay bekleyen taşıma sözleşmesi bulunmuyor.',
                      'There are currently no pending freight contracts.'
                    )}
                  </p>
                ) : (
                  <div className="divide-y rounded-lg border">
                    {allPendingContracts.map((c) => {
                      const assign = assignments.find((a) => a.requestId === c.requestId);
                      const job = jobById.get(c.requestId);
                      const assignedDriverName =
                        assign?.driverName || job?.assignedDriverName || null;
                      return (
                        <div
                          key={c.id}
                          className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="font-semibold text-sm text-foreground">
                              {c.loadTitle}
                            </div>
                            <div className="text-muted-foreground">
                              {t('Sürücü', 'Driver')}:{' '}
                              <span className="font-medium text-foreground">
                                {assignedDriverName || t('Henüz atanmadı', 'Not assigned yet')}
                              </span>
                              {' · '}
                              {t('Müşteri', 'Customer')}:{' '}
                              {c.customerApprovedAt ? t('Onaylı', 'Approved') : t('Bekliyor', 'Pending')}
                              {' · '}
                              {t('Taşıyıcı', 'Carrier')}:{' '}
                              {c.carrierApprovedAt ? t('Onaylı', 'Approved') : t('Bekliyor', 'Pending')}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-semibold text-sm tabular-nums text-foreground">
                              {c.price.toLocaleString(numLocale)} TL
                            </span>
                            {!c.carrierApprovedAt && (
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => handleSignContract(c.id)}
                              >
                                <FileSignature className="h-3.5 w-3.5" />{' '}
                                {t('Onayla', 'Approve')}
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card id="fleet-assignment-board" className={mode === 'assign' ? 'border-primary shadow-sm ring-1 ring-primary/20' : ''}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ClipboardCheck className="h-5 w-5 text-primary" />{' '}
                {t('Atanan Görevler — Şoför & Araç Uyumluluk Ataması', 'Assigned Jobs — Driver & Vehicle Compliance Assignment')} ({data?.jobs.length ?? 0})
              </CardTitle>
              <CardDescription>
                {t(
                  'Seçilen sürücünün SRC 3/4 ve Psikoteknik onayı ile seçilen aracın tipi ve tonaj kapasitesi yük kriterleriyle otomatik doğrulanır.',
                  'Selected driver SRC/Psychotech approvals and vehicle type/capacity are automatically validated against load requirements.'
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
                    const currentTrip = tripByRequestId.get(job.id);
                    const selectedVeh = assignVehicle[job.id] ?? currentAssign?.vehicleId ?? '';
                    const selectedDrv = assignDriver[job.id] ?? currentAssign?.driverId ?? '';
                    const pickedVehicleObj = data.vehicles.find((v) => v.id === selectedVeh) ?? null;
                    const pickedDriverObj = data.drivers.find((d) => d.id === selectedDrv) ?? null;
                    const compliance = evaluateFleetAssignmentCompliance({
                      driver: pickedDriverObj
                        ? {
                            srcApproved: pickedDriverObj.srcApproved,
                            psikoteknikApproved: pickedDriverObj.psikoteknikApproved,
                            documentsVerified: pickedDriverObj.documentsVerified,
                          }
                        : null,
                      vehicle: pickedVehicleObj
                        ? {
                            plate: pickedVehicleObj.plate,
                            brandModel: pickedVehicleObj.brandModel,
                            vehicleType: pickedVehicleObj.vehicleType,
                            loadCapacityKg: pickedVehicleObj.loadCapacityKg,
                          }
                        : null,
                      load: {
                        vehicleType: job.vehicleType,
                        weightKg: job.weightKg,
                      },
                    });
                    const isComplianceBlocked = Boolean(
                      (pickedDriverObj || pickedVehicleObj) && !compliance.allowed
                    );

                    return (
                      <div key={job.id} className="p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {(currentTrip?.tripId || currentAssign?.tripCode || job.tripCode) && (
                                <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                                  Trip_ID: {currentTrip?.tripId || currentAssign?.tripCode || job.tripCode}
                                </span>
                              )}
                              {currentAssign?.assignmentCode && (
                                <span className="rounded border bg-background px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                                  Atama: {currentAssign.assignmentCode}
                                </span>
                              )}
                              {(job.requestCode || currentAssign?.requestCode) && (
                                <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground">
                                  {t('Talep ID', 'Request ID')}:{' '}
                                  {job.requestCode || currentAssign?.requestCode}
                                </span>
                              )}
                              {job.vehicleType && (
                                <span className="rounded bg-blue-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                                  {vehicleLabel(job.vehicleType, lang)}
                                  {job.weightKg ? ` · ${job.weightKg.toLocaleString(numLocale)} kg` : ''}
                                </span>
                              )}
                              {job.assignedVehiclePlate && (
                                <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                                  Plaka: {job.assignedVehiclePlate}
                                </span>
                              )}
                              {currentAssign?.bridgeStatus && (
                                <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                                  {statusLabel(currentAssign.bridgeStatus, lang)}
                                </span>
                              )}
                            </div>
                            <div className="font-semibold">{job.title}</div>
                            <div className="text-xs text-muted-foreground">
                              {currentTrip?.origin || job.pickupAddress} →{' '}
                              {currentTrip?.destination || job.deliveryAddress} ·{' '}
                              <span className="font-medium text-foreground">
                                {statusLabel(job.status, lang)}
                              </span>
                              {currentAssign?.assignedAt && formatUpdatedAt(currentAssign.assignedAt) && (
                                <>
                                  {' · '}
                                  {t('Atama', 'Assigned')}: {formatUpdatedAt(currentAssign.assignedAt)}
                                </>
                              )}
                            </div>
                            {currentTrip?.cargoDetails && (
                              <div className="text-[11px] text-muted-foreground">
                                {currentTrip.cargoDetails}
                              </div>
                            )}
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
                          <div className="space-y-2.5">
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
                                    {v.vehicleCode ? `[${v.vehicleCode}] ` : ''}
                                    {v.plate}
                                    {v.vehicleType ? ` · ${vehicleLabel(v.vehicleType, lang)}` : ''}
                                    {v.brandModel ? ` (${v.brandModel})` : ''}
                                    {v.loadCapacityKg ? ` · ${v.loadCapacityKg.toLocaleString(numLocale)} kg` : ''}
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
                                {data.drivers.map((d) => {
                                  const isApproved = Boolean(
                                    d.documentsVerified || (d.srcApproved && d.psikoteknikApproved)
                                  );
                                  return (
                                    <option key={d.id} value={d.id}>
                                      {d.driverCode ? `[${d.driverCode}] ` : ''}
                                      {d.fullName} · {isApproved ? '✓ SRC/Psikoteknik Onaylı' : '⚠ SRC/Psikoteknik Eksik'}
                                    </option>
                                  );
                                })}
                              </select>

                              <Button
                                type="button"
                                size="sm"
                                variant={isComplianceBlocked ? 'outline' : 'default'}
                                disabled={(!selectedVeh && !selectedDrv) || isComplianceBlocked}
                                onClick={() => handleAssignJob(job.id)}
                              >
                                {isComplianceBlocked
                                  ? t('Atama Kilitli', 'Assignment Locked')
                                  : t('Göreve Ata / Güncelle', 'Assign / Update')}
                              </Button>
                            </div>

                            {isComplianceBlocked && (
                              <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs text-rose-900 space-y-1">
                                <div className="flex items-center gap-1.5 font-bold text-rose-800">
                                  <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
                                  {t(
                                    'Atama Engellendi — Kurumsal Belge / Kapasite Kontrolü',
                                    'Assignment Blocked — Compliance / Capacity Check'
                                  )}
                                </div>
                                {compliance.errors.map((errMsg, idx) => (
                                  <p key={idx} className="pl-5 font-medium">
                                    • {errMsg}
                                  </p>
                                ))}
                              </div>
                            )}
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

      <Dialog
        open={Boolean(selectedVehicle)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedVehicleId(null);
            setEditingVehicleSpecs(false);
          }
        }}
      >
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {selectedVehicle && selectedVehicleInfo && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <Truck className="h-5 w-5 text-primary" />
                  <span className="font-mono">{selectedVehicle.plate}</span>
                  {selectedVehicle.vehicleCode && (
                    <span className="rounded bg-primary/10 px-2 py-0.5 font-mono text-xs font-semibold text-primary">
                      {selectedVehicle.vehicleCode}
                    </span>
                  )}
                </DialogTitle>
                <DialogDescription>
                  {t('Araç Kartı (Vehicle_ID)', 'Vehicle Card (Vehicle_ID)')}
                  {selectedVehicle.brandModel ? ` · ${selectedVehicle.brandModel}` : ''}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="rounded-lg border p-3 space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">
                    {t('Araç Durumu', 'Vehicle Status')}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleUpdateVehicleStatus(selectedVehicle.id, 'seferde')}
                      className={`flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold transition-colors ${
                        selectedVehicleInfo.isOnRoad
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                          : 'border-border bg-muted/30 text-muted-foreground opacity-75 hover:opacity-100'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          selectedVehicleInfo.isOnRoad ? 'bg-emerald-500' : 'bg-muted-foreground/40'
                        }`}
                      />
                      {t('Seferde (Yolda)', 'On Trip')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateVehicleStatus(selectedVehicle.id, 'boşta')}
                      className={`flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold transition-colors ${
                        !selectedVehicleInfo.isOnRoad
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-400'
                          : 'border-border bg-muted/30 text-muted-foreground opacity-75 hover:opacity-100'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          !selectedVehicleInfo.isOnRoad ? 'bg-amber-500' : 'bg-muted-foreground/40'
                        }`}
                      />
                      {t('Boşta', 'Idle')}
                    </button>
                  </div>
                  {selectedVehicleInfo.activeJob && (
                    <div className="flex items-start gap-2 rounded-md bg-muted/40 px-2.5 py-2 text-xs">
                      <Route className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {selectedVehicleInfo.activeJob.tripCode && (
                            <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                              Trip_ID: {selectedVehicleInfo.activeJob.tripCode}
                            </span>
                          )}
                          {selectedVehicleInfo.activeJob.requestCode && (
                            <span className="rounded bg-background border px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                              {t('Talep ID', 'Req ID')}: {selectedVehicleInfo.activeJob.requestCode}
                            </span>
                          )}
                        </div>
                        <div className="font-medium text-foreground">
                          {selectedVehicleInfo.activeJob.title}
                        </div>
                        <div className="text-muted-foreground">
                          {selectedVehicleInfo.activeJob.pickupAddress} →{' '}
                          {selectedVehicleInfo.activeJob.deliveryAddress}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="divide-y rounded-lg border text-sm">
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="text-muted-foreground">
                      {t('Araç Kimliği (Vehicle_ID)', 'Vehicle ID (Vehicle_ID)')}
                    </span>
                    <span className="font-mono font-semibold text-primary">
                      {selectedVehicle.vehicleCode || selectedVehicle.id.slice(0, 10).toUpperCase()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="text-muted-foreground">{t('Araç Plakası', 'Vehicle Plate')}</span>
                    <span className="font-mono font-semibold text-foreground">
                      {selectedVehicle.plate}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="text-muted-foreground">{t('Şasi Numarası', 'Chassis Number')}</span>
                    <span className="font-mono font-medium text-foreground">
                      {selectedVehicle.chassisNo || t('Belirtilmedi', 'Not specified')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="text-muted-foreground">
                      {t('Takip Cihazı Numarası', 'Tracker Device No')}
                    </span>
                    <span className="font-mono font-medium text-foreground">
                      {selectedVehicle.trackerDeviceNo || t('Belirtilmedi', 'Not specified')}
                    </span>
                  </div>
                  <div className="px-3 py-2.5 bg-muted/20">
                    {!editingVehicleSpecs ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => {
                          setEditChassisNo(selectedVehicle.chassisNo ?? '');
                          setEditTrackerDeviceNo(selectedVehicle.trackerDeviceNo ?? '');
                          setEditingVehicleSpecs(true);
                        }}
                      >
                        <Pencil className="h-3 w-3" />{' '}
                        {t('Şasi / Takip Cihazı Düzenle', 'Edit Chassis / Tracker No')}
                      </Button>
                    ) : (
                      <div className="space-y-2">
                        <div className="grid gap-2 sm:grid-cols-2">
                          <Input
                            className="h-8 font-mono text-xs"
                            value={editChassisNo}
                            onChange={(e) => setEditChassisNo(e.target.value)}
                            placeholder={t('Şasi Numarası', 'Chassis Number')}
                          />
                          <Input
                            className="h-8 font-mono text-xs"
                            value={editTrackerDeviceNo}
                            onChange={(e) => setEditTrackerDeviceNo(e.target.value)}
                            placeholder={t('Takip Cihazı No', 'Tracker Device No')}
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 text-xs"
                            disabled={savingVehicleSpecs}
                            onClick={() => handleSaveVehicleSpecs(selectedVehicle.id)}
                          >
                            <Save className="h-3 w-3" /> {t('Kaydet', 'Save')}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 text-xs"
                            onClick={() => setEditingVehicleSpecs(false)}
                          >
                            {t('Vazgeç', 'Cancel')}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="text-muted-foreground">{t('Marka / Model', 'Make / Model')}</span>
                    <span className="font-medium text-foreground">
                      {selectedVehicle.brandModel || t('Belirtilmedi', 'Not specified')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="text-muted-foreground">
                      {t('Taşıma Kapasitesi', 'Load Capacity')}
                    </span>
                    <span className="font-medium tabular-nums text-foreground">
                      {selectedVehicle.loadCapacityKg
                        ? `${selectedVehicle.loadCapacityKg} kg`
                        : t('Belirtilmedi', 'Not specified')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="text-muted-foreground">{t('Sürücü İsmi', 'Driver Name')}</span>
                    {selectedVehicleInfo.driver ? (
                      <button
                        type="button"
                        onClick={() => {
                          const targetDriverId = selectedVehicleInfo.driver!.id;
                          setSelectedVehicleId(null);
                          setSelectedDriverId(targetDriverId);
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        {selectedVehicleInfo.driver.fullName}
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <span className="font-medium text-foreground">
                        {selectedVehicleInfo.driverName || t('Sürücü atanmadı', 'No driver assigned')}
                      </span>
                    )}
                  </div>
                  <div className="flex items-start justify-between gap-3 px-3 py-2.5">
                    <span className="text-muted-foreground shrink-0">{t('Konum', 'Location')}</span>
                    <div className="text-right space-y-0.5">
                      <div className="font-medium text-foreground flex items-center justify-end gap-1">
                        <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                        <span>
                          {selectedVehicleInfo.locationText ||
                            t('Konum paylaşımı bekleniyor', 'Waiting for location update')}
                        </span>
                      </div>
                      {selectedVehicleInfo.liveLocation && (
                        <div className="flex flex-wrap items-center justify-end gap-2 text-xs text-muted-foreground">
                          {selectedVehicleInfo.liveLocation.speedKmh != null && (
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Gauge className="h-3 w-3" />
                              {Math.round(selectedVehicleInfo.liveLocation.speedKmh)} km/s
                            </span>
                          )}
                          {formatUpdatedAt(selectedVehicleInfo.liveLocation.updatedAt) && (
                            <span>
                              {t('Son güncelleme', 'Updated')}:{' '}
                              {formatUpdatedAt(selectedVehicleInfo.liveLocation.updatedAt)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {selectedVehicleInfo.liveLocation && (
                  <MapTracker
                    markers={[
                      {
                        lat: selectedVehicleInfo.liveLocation.latitude,
                        lng: selectedVehicleInfo.liveLocation.longitude,
                        label: selectedVehicle.plate,
                      },
                    ]}
                    center={[
                      selectedVehicleInfo.liveLocation.latitude,
                      selectedVehicleInfo.liveLocation.longitude,
                    ]}
                    className="h-[320px] w-full overflow-hidden rounded-lg border border-border"
                  />
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(selectedDriver)}
        onOpenChange={(open) => {
          if (!open) setSelectedDriverId(null);
        }}
      >
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {selectedDriver && selectedDriverInfo && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <UserCheck className="h-5 w-5 text-primary" />
                  <span>{selectedDriver.fullName}</span>
                  {selectedDriver.driverCode && (
                    <span className="rounded bg-primary/10 px-2 py-0.5 font-mono text-xs font-semibold text-primary">
                      {selectedDriver.driverCode}
                    </span>
                  )}
                </DialogTitle>
                <DialogDescription>
                  {t('Sürücü Kartı (Driver_ID)', 'Driver Card (Driver_ID)')}
                  {selectedDriverInfo.vehiclePlate ? ` · ${selectedDriverInfo.vehiclePlate}` : ''}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {selectedDriver.licensePhotoUrl && (
                  <div className="overflow-hidden rounded-lg border bg-muted/20">
                    <img
                      src={selectedDriver.licensePhotoUrl}
                      alt={`${selectedDriver.fullName} ${t('ehliyet fotoğrafı', 'license photo')}`}
                      loading="lazy"
                      decoding="async"
                      className="max-h-44 w-full object-contain"
                    />
                  </div>
                )}

                <div className="rounded-lg border p-3 space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">
                    {t('Sürücü Durumu', 'Driver Status')}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div
                      className={`flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold ${
                        selectedDriverInfo.isOnRoad
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                          : 'border-border bg-muted/30 text-muted-foreground opacity-60'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          selectedDriverInfo.isOnRoad ? 'bg-emerald-500' : 'bg-muted-foreground/40'
                        }`}
                      />
                      {t('Yolda', 'On the Road')}
                    </div>
                    <div
                      className={`flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold ${
                        !selectedDriverInfo.isOnRoad
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-400'
                          : 'border-border bg-muted/30 text-muted-foreground opacity-60'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          !selectedDriverInfo.isOnRoad ? 'bg-amber-500' : 'bg-muted-foreground/40'
                        }`}
                      />
                      {t('Boşta', 'Idle')}
                    </div>
                  </div>
                  {selectedDriverInfo.activeJob && (
                    <div className="flex items-start gap-2 rounded-md bg-muted/40 px-2.5 py-2 text-xs">
                      <Route className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {selectedDriverInfo.activeJob.tripCode && (
                            <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                              Trip_ID: {selectedDriverInfo.activeJob.tripCode}
                            </span>
                          )}
                          {selectedDriverInfo.activeJob.requestCode && (
                            <span className="rounded bg-background border px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                              {t('Talep ID', 'Req ID')}: {selectedDriverInfo.activeJob.requestCode}
                            </span>
                          )}
                        </div>
                        <div className="font-medium text-foreground">
                          {selectedDriverInfo.activeJob.title}
                        </div>
                        <div className="text-muted-foreground">
                          {selectedDriverInfo.activeJob.pickupAddress} →{' '}
                          {selectedDriverInfo.activeJob.deliveryAddress}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="divide-y rounded-lg border text-sm">
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="text-muted-foreground">
                      {t('Sürücü Kimliği (Driver_ID)', 'Driver ID (Driver_ID)')}
                    </span>
                    <span className="font-mono font-semibold text-primary">
                      {selectedDriver.driverCode || selectedDriver.id.slice(0, 10).toUpperCase()}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3 px-3 py-2.5">
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground shrink-0">
                      <Smartphone className="h-3.5 w-3.5" />
                      {t('Cihaz Eşleştirmesi', 'Device Pairing')}
                    </span>
                    <div className="text-right space-y-0.5">
                      {selectedDriver.pairedDeviceId ? (
                        <>
                          <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            {t('Eşleşti', 'Paired')} ·{' '}
                            <span className="font-mono">{selectedDriver.pairedDeviceId}</span>
                          </div>
                          {formatUpdatedAt(selectedDriver.pairedAt) && (
                            <div className="text-[11px] text-muted-foreground">
                              {formatUpdatedAt(selectedDriver.pairedAt)}
                            </div>
                          )}
                        </>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {t(
                            'Telefon numarası ile giriş bekleniyor',
                            'Awaiting mobile phone sign-in'
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="text-muted-foreground">{t('Sürücü İsmi', 'Driver Name')}</span>
                    <span className="font-semibold text-foreground">{selectedDriver.fullName}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="text-muted-foreground">
                      {t('Araç Plakası / Sürücü İsmi', 'Vehicle Plate / Driver Name')}
                    </span>
                    {selectedDriverInfo.vehicle ? (
                      <button
                        type="button"
                        onClick={() => {
                          const targetVehicleId = selectedDriverInfo.vehicle!.id;
                          setSelectedDriverId(null);
                          setSelectedVehicleId(targetVehicleId);
                        }}
                        className="inline-flex items-center gap-1.5 text-right font-semibold text-primary hover:underline"
                      >
                        <Truck className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          <span className="font-mono">{selectedDriverInfo.vehicle.plate}</span> ·{' '}
                          {selectedDriver.fullName}
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                      </button>
                    ) : (
                      <span className="font-medium text-foreground text-right">
                        {selectedDriverInfo.vehiclePlate ? (
                          <>
                            <span className="font-mono">{selectedDriverInfo.vehiclePlate}</span> ·{' '}
                            {selectedDriver.fullName}
                          </>
                        ) : (
                          `${t('Araç atanmadı', 'No vehicle assigned')} · ${selectedDriver.fullName}`
                        )}
                      </span>
                    )}
                  </div>
                  {selectedDriverInfo.vehicleBrandModel && (
                    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <span className="text-muted-foreground">
                        {t('Araç Marka / Model', 'Vehicle Make / Model')}
                      </span>
                      <span className="font-medium text-foreground">
                        {selectedDriverInfo.vehicleBrandModel}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <Phone className="h-3.5 w-3.5" />
                      {t('Telefon', 'Phone')}
                    </span>
                    <span className="font-medium text-foreground">
                      {selectedDriver.phone || t('Belirtilmedi', 'Not specified')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <IdCard className="h-3.5 w-3.5" />
                      {t('Ehliyet No', 'License No')}
                    </span>
                    <span className="font-mono font-medium text-foreground">
                      {selectedDriver.licenseNo || t('Belirtilmedi', 'Not specified')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <Mail className="h-3.5 w-3.5" />
                      {t('E-posta', 'Email')}
                    </span>
                    <span className="font-medium text-foreground truncate max-w-[230px]">
                      {selectedDriver.driverEmail || t('Belirtilmedi', 'Not specified')}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3 px-3 py-2.5">
                    <span className="text-muted-foreground shrink-0">{t('Konum', 'Location')}</span>
                    <div className="text-right space-y-0.5">
                      <div className="font-medium text-foreground flex items-center justify-end gap-1">
                        <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                        <span>
                          {selectedDriverInfo.locationText ||
                            t('Konum paylaşımı bekleniyor', 'Waiting for location update')}
                        </span>
                      </div>
                      {selectedDriverInfo.liveLocation && (
                        <div className="flex flex-wrap items-center justify-end gap-2 text-xs text-muted-foreground">
                          {selectedDriverInfo.liveLocation.speedKmh != null && (
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Gauge className="h-3 w-3" />
                              {Math.round(selectedDriverInfo.liveLocation.speedKmh)} km/s
                            </span>
                          )}
                          {formatUpdatedAt(selectedDriverInfo.liveLocation.updatedAt) && (
                            <span>
                              {t('Son güncelleme', 'Updated')}:{' '}
                              {formatUpdatedAt(selectedDriverInfo.liveLocation.updatedAt)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-3 rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      {t('Sürücü Taşıma Hacmi & Ciro Özeti', 'Driver Freight Volume & Revenue')}
                    </span>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {selectedDriverInfo.totalJobsCount} {t('sevkiyat', 'shipments')} ·{' '}
                      {selectedDriverInfo.completedJobsCount} {t('tamamlandı', 'completed')}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-md bg-muted/40 p-2">
                      <div className="text-[11px] text-muted-foreground">
                        {t('Yaptığı Ciro', 'Revenue')}
                      </div>
                      <div className="mt-0.5 text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {selectedDriverInfo.revenueTl.toLocaleString(numLocale)} TL
                      </div>
                    </div>
                    <div className="rounded-md bg-muted/40 p-2">
                      <div className="text-[11px] text-muted-foreground">
                        {t('Taşıma Hacmi', 'Freight Volume')}
                      </div>
                      <div className="mt-0.5 text-sm font-bold tabular-nums text-foreground">
                        {selectedDriverInfo.freightVolumeTl.toLocaleString(numLocale)} TL
                      </div>
                      {selectedDriverInfo.freightVolumeKg > 0 && (
                        <div className="text-[10px] text-muted-foreground tabular-nums">
                          {selectedDriverInfo.freightVolumeKg.toLocaleString(numLocale)} kg
                        </div>
                      )}
                    </div>
                    <div className="rounded-md bg-muted/40 p-2">
                      <div className="text-[11px] text-muted-foreground">
                        {t('Onay Bekleyen', 'Pending')}
                      </div>
                      <div
                        className={`mt-0.5 text-sm font-bold tabular-nums ${
                          selectedDriverInfo.pendingContracts.length > 0
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-foreground'
                        }`}
                      >
                        {selectedDriverInfo.pendingContracts.length}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5 border-t pt-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-foreground">
                        {t('Sürücünün Onay Bekleyen Sözleşmeleri', 'Driver’s Pending Contracts')} (
                        {selectedDriverInfo.pendingContracts.length})
                      </span>
                      <Link
                        to="/sozlesmeler"
                        onClick={() => setSelectedDriverId(null)}
                        className="text-primary hover:underline font-medium"
                      >
                        {t('Sözleşmelere Git', 'Open Contracts')}
                      </Link>
                    </div>
                    {selectedDriverInfo.pendingContracts.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        {t(
                          'Bu sürücüye ait onay bekleyen sözleşme bulunmuyor.',
                          'No pending contracts for this driver.'
                        )}
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {selectedDriverInfo.pendingContracts.map((c) => (
                          <div
                            key={c.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background px-2.5 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-foreground truncate">
                                {c.loadTitle}
                              </div>
                              <div className="text-[11px] text-muted-foreground tabular-nums">
                                {c.price.toLocaleString(numLocale)} TL ·{' '}
                                {c.carrierApprovedAt
                                  ? t('Taşıyıcı onaylı', 'Carrier approved')
                                  : t('Taşıyıcı onayı bekliyor', 'Awaiting carrier approval')}
                              </div>
                            </div>
                            {!c.carrierApprovedAt && (
                              <Button
                                type="button"
                                size="sm"
                                className="h-7 px-2.5 text-xs"
                                onClick={() => handleSignContract(c.id)}
                              >
                                <FileSignature className="h-3 w-3" /> {t('Onayla', 'Approve')}
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {selectedDriverInfo.liveLocation && (
                  <MapTracker
                    markers={[
                      {
                        lat: selectedDriverInfo.liveLocation.latitude,
                        lng: selectedDriverInfo.liveLocation.longitude,
                        label: selectedDriver.fullName,
                      },
                    ]}
                    center={[
                      selectedDriverInfo.liveLocation.latitude,
                      selectedDriverInfo.liveLocation.longitude,
                    ]}
                    className="h-[320px] w-full overflow-hidden rounded-lg border border-border"
                  />
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
