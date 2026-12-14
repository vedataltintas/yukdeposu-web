import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Navigation,
  Radio,
  RefreshCw,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { MapTracker } from '@/components/MapTracker';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { apiFetch } from '@/lib/api';
import { ensureFirebaseReady, getFirestoreDb } from '@/lib/firebase';
import { isDriverRole, resolveEntityCode, toAssignmentBridgeStatus } from '@/lib/identifiers';

interface DispatchVehicle {
  id: string;
  carrierId: string;
  vehicleCode: string;
  plate: string;
  brandModel: string | null;
  status: 'boşta' | 'seferde';
  isIdle: boolean;
  hasPendingAssignment: boolean;
  loadCapacityKg: number | null;
  trackerDeviceNo: string | null;
}

interface DispatchDriver {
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
}

interface DispatchAssignment {
  id: string;
  assignmentCode: string;
  requestId: string | null;
  vehicleId: string | null;
  vehicleCode: string | null;
  vehiclePlate: string | null;
  vehicleBrandModel: string | null;
  driverId: string | null;
  driverUserId: string | null;
  driver_id: string | null;
  driverCode: string;
  driverName: string | null;
  driverPhone: string | null;
  status: string;
  bridgeStatus: 'bekliyor' | 'aktif' | 'tamamlandı' | 'rejected';
  assignedAt: string | null;
  acceptedAt: string | null;
  loadTitle: string | null;
  notes: string | null;
  liveLocation: {
    latitude: number;
    longitude: number;
    speedKmh: number | null;
    updatedAt: string;
  } | null;
}

interface DispatchBoardResponse {
  idleVehicles: DispatchVehicle[];
  allVehicles: DispatchVehicle[];
  availableDrivers: DispatchDriver[];
  allDrivers: DispatchDriver[];
  assignments: DispatchAssignment[];
}

interface DriverAssignmentItem {
  id: string;
  assignmentCode: string;
  tripCode?: string | null;
  requestCode?: string | null;
  requestId: string | null;
  status: string;
  bridgeStatus: 'bekliyor' | 'aktif' | 'tamamlandı' | 'rejected';
  assignedAt: string | null;
  acceptedAt?: string | null;
  loadTitle: string | null;
  pickupAddress: string | null;
  deliveryAddress: string | null;
  vehicleId?: string | null;
  vehicleCode?: string | null;
  vehiclePlate: string | null;
  vehicleBrandModel: string | null;
  notes?: string | null;
}

interface GpsFix {
  latitude: number;
  longitude: number;
  speedKmh: number | null;
  heading: number | null;
  updatedAt: string;
}

interface RoleDispatchPanelProps {
  /** Allow carrier ('tasiyici') role to also use the admin dispatch UI (e.g. on /tasiyici) */
  allowCarrier?: boolean;
}

function formatDateTime(iso: string | null | undefined, locale: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(locale, {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function bridgeStatusLabel(status: string, t: (tr: string, en: string) => string): string {
  switch (status) {
    case 'bekliyor':
      return t('Bekliyor', 'Pending');
    case 'aktif':
      return t('Aktif · Seferde', 'Active · In Transit');
    case 'tamamlandı':
      return t('Tamamlandı', 'Completed');
    case 'rejected':
      return t('Reddedildi', 'Rejected');
    default:
      return status;
  }
}

function bridgeStatusClass(status: string): string {
  switch (status) {
    case 'bekliyor':
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30';
    case 'aktif':
      return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30';
    case 'tamamlandı':
      return 'bg-muted text-muted-foreground border-border';
    case 'rejected':
      return 'bg-destructive/15 text-destructive border-destructive/30';
    default:
      return 'bg-muted text-foreground border-border';
  }
}

export function RoleDispatchPanel({ allowCarrier = false }: RoleDispatchPanelProps) {
  const { user, role } = useAuth();
  const isAdminView = role === 'admin' || (allowCarrier && role === 'tasiyici');
  const isDriverView = isDriverRole(role);

  if (!user) return null;
  if (isAdminView) {
    return <AdminDispatchScreen isCarrierScoped={role === 'tasiyici'} />;
  }
  if (isDriverView) {
    return <DriverDispatchScreen />;
  }
  return null;
}

function AdminDispatchScreen({ isCarrierScoped }: { isCarrierScoped: boolean }) {
  const { lang, t } = useLanguage();
  const qc = useQueryClient();
  const locale = lang === 'en' ? 'en-US' : 'tr-TR';

  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [selectedDriverKey, setSelectedDriverKey] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { data: board, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['dispatch-board'],
    queryFn: () => apiFetch<DispatchBoardResponse>('/api/dispatch/board'),
    refetchInterval: 20000,
  });

  const idleVehicles = board?.idleVehicles ?? [];
  const availableDrivers = board?.availableDrivers ?? [];
  const assignments = board?.assignments ?? [];

  const selectedVehicle = useMemo(
    () => idleVehicles.find((v) => v.id === selectedVehicleId) ?? null,
    [idleVehicles, selectedVehicleId]
  );

  const selectedDriver = useMemo(
    () => availableDrivers.find((d) => d.id === selectedDriverKey) ?? null,
    [availableDrivers, selectedDriverKey]
  );

  const handleAssign = async () => {
    if (!selectedVehicle || !selectedDriver) {
      toast.error(
        t(
          'Lütfen boşta bir araç ve müsait bir sürücü seçin.',
          'Please select an idle vehicle and an available driver.'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/api/dispatch/assign', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: selectedVehicle.id,
          driverId: selectedDriver.driverRecordId ?? selectedDriver.id,
          driverRecordId: selectedDriver.driverRecordId,
          driverUserId: selectedDriver.driverUserId,
          notes: notes.trim() || undefined,
        }),
      });
      toast.success(
        t(
          `${selectedVehicle.plate} plakalı araç ${selectedDriver.fullName} adına atandı (Durum: bekliyor).`,
          `Vehicle ${selectedVehicle.plate} assigned to ${selectedDriver.fullName} (Status: pending).`
        )
      );
      setSelectedVehicleId('');
      setSelectedDriverKey('');
      setNotes('');
      qc.invalidateQueries({ queryKey: ['dispatch-board'] });
      qc.invalidateQueries({ queryKey: ['carrier-fleet'] });
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : t('Araç-sürücü ataması oluşturulamadı.', 'Could not create assignment.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="border-primary/25 shadow-sm">
      <CardHeader className="flex flex-wrap flex-row items-start justify-between gap-3 space-y-0">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Truck className="h-5 w-5 text-primary" />
            {isCarrierScoped
              ? t('Hızlı Araç & Sürücü Atama', 'Quick Vehicle & Driver Dispatch')
              : t('Yönetici Ekranı — Araç & Sürücü Atama', 'Admin Dispatch — Vehicle & Driver Assignment')}
          </CardTitle>
          <CardDescription>
            {t(
              'Boşta olan araçları ve müsait sürücüleri eşleştirin. "Ata" butonuna basıldığında atama "bekliyor" durumunda sürücü ekranına düşer.',
              'Pair idle vehicles with available drivers. Clicking "Assign" sends a pending assignment immediately to the driver screen.'
            )}
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            {t('Yenile', 'Refresh')}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t('Araç ve sürücü envanteri yükleniyor...', 'Loading vehicle and driver inventory...')}
          </div>
        ) : (
          <>
            <div className="grid gap-4 lg:grid-cols-2">
              {/* Idle Vehicles Column */}
              <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-sm">
                    <Truck className="h-4 w-4 text-primary" />
                    {t('Boşta Olan Araçlar', 'Idle Vehicles')}
                    <span className="font-mono text-xs text-muted-foreground">
                      (status = boşta)
                    </span>
                  </div>
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {idleVehicles.length}
                  </span>
                </div>

                {idleVehicles.length === 0 ? (
                  <div className="rounded-lg border border-dashed bg-card p-4 text-center text-xs text-muted-foreground space-y-2">
                    <p>
                      {t(
                        'Şu anda boşta ve atamaya uygun araç bulunmuyor.',
                        'There are currently no idle vehicles available for dispatch.'
                      )}
                    </p>
                    <Button variant="outline" size="sm" asChild>
                      <Link to="/tasiyici">{t('Filoya Araç Ekle', 'Add Vehicle to Fleet')}</Link>
                    </Button>
                  </div>
                ) : (
                  <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                    {idleVehicles.map((v) => {
                      const active = selectedVehicleId === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setSelectedVehicleId(active ? '' : v.id)}
                          className={`w-full rounded-lg border p-3 text-left transition-all ${
                            active
                              ? 'border-primary bg-primary/10 ring-1 ring-primary'
                              : 'border-border bg-card hover:border-primary/40 hover:bg-muted/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-sm font-bold tracking-wide text-foreground">
                              {v.plate}
                            </span>
                            <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              {t('Boşta', 'Idle')}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                            <span>{v.brandModel || t('Model belirtilmedi', 'No model')}</span>
                            <span className="font-mono text-[11px]">{v.vehicleCode}</span>
                            {v.loadCapacityKg ? (
                              <span className="tabular-nums">{v.loadCapacityKg} kg</span>
                            ) : null}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Available Drivers Column */}
              <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-sm">
                    <UserCheck className="h-4 w-4 text-primary" />
                    {t('Müsait Sürücüler', 'Available Drivers')}
                  </div>
                  <span className="rounded-md bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary tabular-nums">
                    {availableDrivers.length}
                  </span>
                </div>

                {availableDrivers.length === 0 ? (
                  <div className="rounded-lg border border-dashed bg-card p-4 text-center text-xs text-muted-foreground space-y-2">
                    <p>
                      {t(
                        'Şu anda müsait sürücü bulunmuyor.',
                        'No available drivers found at the moment.'
                      )}
                    </p>
                    <Button variant="outline" size="sm" asChild>
                      <Link to="/tasiyici">{t('Sürücü Kaydı Ekle', 'Add Driver Record')}</Link>
                    </Button>
                  </div>
                ) : (
                  <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                    {availableDrivers.map((d) => {
                      const active = selectedDriverKey === d.id;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setSelectedDriverKey(active ? '' : d.id)}
                          className={`w-full rounded-lg border p-3 text-left transition-all ${
                            active
                              ? 'border-primary bg-primary/10 ring-1 ring-primary'
                              : 'border-border bg-card hover:border-primary/40 hover:bg-muted/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-foreground">
                              {d.fullName}
                            </span>
                            <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              {t('Müsait', 'Available')}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                            <span className="font-mono text-[11px]">{d.driverCode}</span>
                            {d.phone && <span>{d.phone}</span>}
                            {d.email && <span>{d.email}</span>}
                            {d.driverUserId && (
                              <span className="text-[11px] font-medium text-primary">
                                {t('Uygulama Hesabı Bağlı', 'App Account Linked')}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Dispatch Action Bar */}
            <div className="flex flex-col gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4 md:flex-row md:items-center md:justify-between">
              <div className="space-y-1 text-sm">
                <div className="font-semibold text-foreground">
                  {selectedVehicle && selectedDriver ? (
                    <>
                      <span className="font-mono text-primary">{selectedVehicle.plate}</span>
                      {' → '}
                      <span>{selectedDriver.fullName}</span>
                    </>
                  ) : (
                    t(
                      'Atama yapmak için yukarıdan bir boşta araç ve bir müsait sürücü seçin.',
                      'Select one idle vehicle and one available driver above to assign.'
                    )
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t(
                    'Yeni atama assignments tablosuna status: "bekliyor" olarak kaydedilir.',
                    'The new assignment is saved into assignments with status: "bekliyor".'
                  )}
                </p>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t('Görev notu (isteğe bağlı)', 'Dispatch note (optional)')}
                  className="bg-card sm:w-56"
                />
                <Button
                  type="button"
                  variant="hero"
                  disabled={!selectedVehicle || !selectedDriver || submitting}
                  onClick={handleAssign}
                  className="shrink-0"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t('Atanıyor...', 'Assigning...')}
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      {t('Ata', 'Assign')}
                    </>
                  )}
                </Button>
              </div>
            </div>

            {/* Recent Assignments Table */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-foreground">
                  {t('Güncel Atamalar (assignments)', 'Recent Assignments')} ({assignments.length})
                </h3>
              </div>

              {assignments.length === 0 ? (
                <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                  {t('Henüz araç-sürücü ataması yapılmadı.', 'No vehicle-driver assignments yet.')}
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b bg-muted/40 text-muted-foreground">
                        <th className="px-3 py-2 font-medium">Assignment ID</th>
                        <th className="px-3 py-2 font-medium">{t('Plaka / Araç', 'Plate / Vehicle')}</th>
                        <th className="px-3 py-2 font-medium">{t('Sürücü', 'Driver')}</th>
                        <th className="px-3 py-2 font-medium">{t('Durum', 'Status')}</th>
                        <th className="px-3 py-2 font-medium">{t('Atama Zamanı', 'Assigned At')}</th>
                        <th className="px-3 py-2 font-medium">{t('Canlı GPS', 'Live GPS')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y bg-card">
                      {assignments.slice(0, 12).map((a) => (
                        <tr key={a.id} className="hover:bg-muted/20">
                          <td className="px-3 py-2.5 font-mono text-[11px] font-semibold">
                            {a.assignmentCode}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-mono font-semibold text-foreground">
                              {a.vehiclePlate || '—'}
                            </div>
                            {a.vehicleBrandModel && (
                              <div className="text-[11px] text-muted-foreground">
                                {a.vehicleBrandModel}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-foreground">
                              {a.driverName || a.driverCode}
                            </div>
                            {a.driverPhone && (
                              <div className="text-[11px] text-muted-foreground">{a.driverPhone}</div>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold ${bridgeStatusClass(
                                a.bridgeStatus
                              )}`}
                            >
                              {bridgeStatusLabel(a.bridgeStatus, t)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-muted-foreground tabular-nums">
                            {formatDateTime(a.assignedAt, locale)}
                          </td>
                          <td className="px-3 py-2.5">
                            {a.liveLocation ? (
                              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                                <Radio className="h-3 w-3 animate-pulse" />
                                {a.liveLocation.latitude.toFixed(4)}, {a.liveLocation.longitude.toFixed(4)}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function DriverDispatchScreen() {
  const { user, isDemo } = useAuth();
  const { lang, t } = useLanguage();
  const qc = useQueryClient();
  const locale = lang === 'en' ? 'en-US' : 'tr-TR';

  const [realtimePending, setRealtimePending] = useState<DriverAssignmentItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [gpsActive, setGpsActive] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [lastGps, setLastGps] = useState<GpsFix | null>(null);
  const [gpsSending, setGpsSending] = useState(false);
  const watchIdRef = useRef<number | null>(null);
  const lastPostMsRef = useRef<number>(0);

  const { data: fetchedAssignments = [], refetch } = useQuery({
    queryKey: ['driver-assignments', user?.uid],
    queryFn: () => apiFetch<DriverAssignmentItem[]>('/api/driver/assignments'),
    enabled: !!user?.uid,
    refetchInterval: 20000,
  });

  // Real-time background listener: WHERE driver_id == current_user_id AND status == 'bekliyor'
  useEffect(() => {
    if (!user?.uid || isDemo) {
      setRealtimePending([]);
      return;
    }

    let active = true;
    let unsubscribe: (() => void) | null = null;

    (async () => {
      const ready = await ensureFirebaseReady();
      if (!active || !ready) return;

      const db = getFirestoreDb();
      const pendingQuery = query(
        collection(db, 'assignments'),
        where('driver_id', '==', user.uid),
        where('status', '==', 'bekliyor'),
        limit(10)
      );

      unsubscribe = onSnapshot(
        pendingQuery,
        (snap) => {
          if (!active) return;
          const items: DriverAssignmentItem[] = snap.docs.map((d) => {
            const a = d.data();
            const reqId = a.requestId ? String(a.requestId) : null;
            const assignedDate =
              a.assigned_at?.toDate?.()?.toISOString?.() ??
              a.createdAt?.toDate?.()?.toISOString?.() ??
              null;
            return {
              id: d.id,
              assignmentCode: resolveEntityCode(a.assignment_id, 'ASN', d.id),
              requestId: reqId,
              status: String(a.status ?? 'bekliyor'),
              bridgeStatus: toAssignmentBridgeStatus(String(a.status ?? 'bekliyor')),
              assignedAt: assignedDate,
              loadTitle: (a.loadTitle as string | null) ?? null,
              pickupAddress: (a.pickupAddress as string | null) ?? null,
              deliveryAddress: (a.deliveryAddress as string | null) ?? null,
              vehicleId: (a.vehicleId as string | null) ?? null,
              vehicleCode: a.vehicleId
                ? resolveEntityCode(a.vehicleCode ?? a.vehicle_id, 'VEH', String(a.vehicleId))
                : (a.vehicle_id as string | null) ?? null,
              vehiclePlate: (a.vehiclePlate as string | null) ?? null,
              vehicleBrandModel: (a.vehicleBrandModel as string | null) ?? null,
              notes: (a.notes as string | null) ?? null,
            };
          });
          setRealtimePending(items);
          qc.invalidateQueries({ queryKey: ['driver-assignments'] });
        },
        (err) => {
          console.warn('Driver pending assignment listener warning:', err);
        }
      );
    })();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [user?.uid, qc]);

  // Merge real-time pending rows with full fetched assignments list
  const mergedAssignments = useMemo(() => {
    const map = new Map<string, DriverAssignmentItem>();
    for (const item of fetchedAssignments) {
      map.set(item.id, item);
    }
    for (const rt of realtimePending) {
      if (!map.has(rt.id)) {
        map.set(rt.id, rt);
      }
    }
    return Array.from(map.values());
  }, [fetchedAssignments, realtimePending]);

  const pendingAssignments = useMemo(
    () => mergedAssignments.filter((a) => a.bridgeStatus === 'bekliyor'),
    [mergedAssignments]
  );

  const activeAssignments = useMemo(
    () => mergedAssignments.filter((a) => a.bridgeStatus === 'aktif'),
    [mergedAssignments]
  );

  const postGpsCoordinate = useCallback(
    async (
      latitude: number,
      longitude: number,
      speedKmh: number | null,
      heading: number | null,
      vehiclePlate: string | null,
      activeRequestId: string | null,
      silent = false
    ) => {
      setGpsSending(true);
      try {
        await apiFetch('/api/carrier/location', {
          method: 'POST',
          body: JSON.stringify({
            latitude,
            longitude,
            speedKmh,
            heading,
            vehiclePlate,
            activeRequestId,
          }),
        });
        setLastGps({
          latitude,
          longitude,
          speedKmh,
          heading,
          updatedAt: new Date().toISOString(),
        });
        setGpsError(null);
        if (!silent) {
          toast.success(t('GPS konum paylaşımı aktif.', 'Live GPS sharing is active.'));
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : t('GPS konumu gönderilemedi.', 'Failed to send GPS location.');
        setGpsError(msg);
        if (!silent) toast.error(msg);
      } finally {
        setGpsSending(false);
      }
    },
    [t]
  );

  const stopGpsSharing = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setGpsActive(false);
  }, []);

  const startGpsSharing = useCallback(
    (vehiclePlate: string | null, activeRequestId: string | null) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGpsError(
          t(
            'Tarayıcınız GPS konum servisini desteklemiyor. Aşağıdan manuel konum gönderebilirsiniz.',
            'Your browser does not support GPS geolocation. You can send a manual location below.'
          )
        );
        return;
      }

      stopGpsSharing();
      setGpsActive(true);
      setGpsError(null);

      const handlePos = (pos: GeolocationPosition, silent: boolean) => {
        const now = Date.now();
        if (silent && now - lastPostMsRef.current < 8000) return;
        lastPostMsRef.current = now;
        const speedKmh =
          typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
            ? Math.round(pos.coords.speed * 3.6)
            : null;
        const heading =
          typeof pos.coords.heading === 'number' && pos.coords.heading >= 0
            ? Math.round(pos.coords.heading)
            : null;
        void postGpsCoordinate(
          pos.coords.latitude,
          pos.coords.longitude,
          speedKmh,
          heading,
          vehiclePlate,
          activeRequestId,
          silent
        );
      };

      const handleErr = (err: GeolocationPositionError) => {
        const msg =
          err.code === err.PERMISSION_DENIED
            ? t(
                'GPS konum izni tarayıcı tarafından reddedildi. Lütfen konum izni verin veya manuel konum gönderin.',
                'GPS location permission was denied. Please allow location access or send a manual fix.'
              )
            : t(
                'GPS sinyali alınamadı. Tekrar deneyebilir veya manuel konum gönderebilirsiniz.',
                'Could not acquire GPS signal. Please retry or send a manual fix.'
              );
        setGpsError(msg);
      };

      navigator.geolocation.getCurrentPosition(
        (pos) => handlePos(pos, false),
        handleErr,
        { enableHighAccuracy: true, timeout: 12000 }
      );

      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => handlePos(pos, true),
        handleErr,
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
      );
    },
    [postGpsCoordinate, stopGpsSharing, t]
  );

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const handleConfirmAndStart = async (item: DriverAssignmentItem) => {
    setBusyId(item.id);
    try {
      await apiFetch(`/api/driver/assignments/${item.id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ accept: true, startTransit: true }),
      });
      toast.success(
        t(
          `${item.vehiclePlate || 'Araç'} ataması onaylandı. GPS konum paylaşımı başlatılıyor...`,
          `Assignment for ${item.vehiclePlate || 'vehicle'} confirmed. Starting GPS sharing...`
        )
      );
      startGpsSharing(item.vehiclePlate, item.requestId);
      qc.invalidateQueries({ queryKey: ['driver-assignments'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      qc.invalidateQueries({ queryKey: ['dispatch-board'] });
      refetch();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Atama onaylanamadı.', 'Could not confirm assignment.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (item: DriverAssignmentItem) => {
    setBusyId(item.id);
    try {
      await apiFetch(`/api/driver/assignments/${item.id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ accept: false }),
      });
      toast.info(t('Atama reddedildi.', 'Assignment rejected.'));
      qc.invalidateQueries({ queryKey: ['driver-assignments'] });
      refetch();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('İşlem tamamlanamadı.', 'Action failed.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleComplete = async (item: DriverAssignmentItem) => {
    setBusyId(item.id);
    try {
      await apiFetch(`/api/driver/assignments/${item.id}/complete`, {
        method: 'POST',
      });
      stopGpsSharing();
      toast.success(
        t(
          `${item.vehiclePlate || 'Araç'} görevi tamamlandı. Araç tekrar boşta olarak işaretlendi.`,
          `Assignment for ${item.vehiclePlate || 'vehicle'} completed. Vehicle returned to idle.`
        )
      );
      qc.invalidateQueries({ queryKey: ['driver-assignments'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      qc.invalidateQueries({ queryKey: ['dispatch-board'] });
      refetch();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Görev tamamlanamadı.', 'Could not complete assignment.')
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Pending Assignment Cards ("34 ABC 123 plakalı araca atandınız") */}
      {pendingAssignments.map((item) => {
        const plate = item.vehiclePlate || t('Belirtilmemiş', 'Assigned');
        const isBusy = busyId === item.id;
        return (
          <Card
            key={item.id}
            className="border-2 border-primary bg-primary/5 shadow-md"
          >
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                  <Clock className="h-3.5 w-3.5" />
                  {t('Yeni Atanan Sefer', 'New Assigned Trip')}
                </span>
                <span className="font-mono text-xs text-muted-foreground">
                  {item.assignmentCode}
                  {item.assignedAt ? ` · ${formatDateTime(item.assignedAt, locale)}` : ''}
                </span>
              </div>
              <CardTitle className="mt-2 flex items-center gap-2.5 text-xl font-bold text-foreground">
                <Truck className="h-6 w-6 shrink-0 text-primary" />
                <span>
                  {lang === 'en'
                    ? `You have been assigned to vehicle ${plate}`
                    : `${plate} plakalı araca atandınız`}
                </span>
              </CardTitle>
              <CardDescription className="text-sm text-foreground/80">
                {item.vehicleBrandModel && (
                  <span className="font-medium">{item.vehicleBrandModel}</span>
                )}
                {item.vehicleCode && (
                  <span className="ml-2 font-mono text-xs text-muted-foreground">
                    Vehicle_ID: {item.vehicleCode}
                  </span>
                )}
                {item.loadTitle && (
                  <span className="block mt-1 text-xs">
                    {item.loadTitle}
                    {item.pickupAddress && item.deliveryAddress
                      ? ` · ${item.pickupAddress} → ${item.deliveryAddress}`
                      : ''}
                  </span>
                )}
                {item.notes && (
                  <span className="block mt-1 text-xs text-muted-foreground">
                    {t('Not', 'Note')}: {item.notes}
                  </span>
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3 pt-0">
              <Button
                type="button"
                variant="hero"
                disabled={isBusy}
                onClick={() => handleConfirmAndStart(item)}
              >
                {isBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t('Başlatılıyor...', 'Starting...')}
                  </>
                ) : (
                  <>
                    <Navigation className="h-4 w-4" />
                    {t('Görevi Teslim Al ve Başlat', 'Receive Job & Start')}
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                onClick={() => handleReject(item)}
              >
                <XCircle className="h-4 w-4" />
                {t('Reddet', 'Decline')}
              </Button>
              <span className="text-xs text-muted-foreground">
                {t(
                  'Onayladığınızda durum "aktif" olur ve GPS konum paylaşımı otomatik başlar.',
                  'Confirming sets status to active and starts live GPS location sharing automatically.'
                )}
              </span>
            </CardContent>
          </Card>
        );
      })}

      {/* Active Assignment & Live GPS Card */}
      {activeAssignments.map((item) => {
        const plate = item.vehiclePlate || t('Atanan Araç', 'Assigned Vehicle');
        const isBusy = busyId === item.id;
        return (
          <Card key={item.id} className="border-emerald-500/40 bg-emerald-500/5 shadow-sm">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  <Radio className={`h-3.5 w-3.5 ${gpsActive ? 'animate-pulse' : ''}`} />
                  {t('Aktif Görev · Seferde', 'Active Assignment · In Transit')}
                </span>
                <span className="font-mono text-xs text-muted-foreground">
                  {item.assignmentCode}
                </span>
              </div>
              <CardTitle className="mt-1 flex items-center gap-2 text-lg">
                <Truck className="h-5 w-5 text-emerald-600" />
                <span className="font-mono">{plate}</span>
                {item.vehicleBrandModel && (
                  <span className="text-sm font-normal text-muted-foreground">
                    · {item.vehicleBrandModel}
                  </span>
                )}
              </CardTitle>
              {item.pickupAddress && item.deliveryAddress && (
                <CardDescription>
                  {item.pickupAddress} → {item.deliveryAddress}
                </CardDescription>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                {!gpsActive ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => startGpsSharing(item.vehiclePlate, item.requestId)}
                  >
                    <Navigation className="h-4 w-4" />
                    {t('GPS Konum Paylaşımını Başlat', 'Start GPS Sharing')}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={stopGpsSharing}
                  >
                    <Radio className="h-4 w-4 text-emerald-600 animate-pulse" />
                    {t('GPS Paylaşımı Açık (Durdur)', 'GPS Active (Stop)')}
                  </Button>
                )}

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={gpsSending}
                  onClick={() =>
                    postGpsCoordinate(
                      lastGps?.latitude ?? 41.0082,
                      lastGps?.longitude ?? 28.9784,
                      lastGps?.speedKmh ?? 62,
                      lastGps?.heading ?? 90,
                      item.vehiclePlate,
                      item.requestId,
                      false
                    )
                  }
                >
                  {gpsSending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <MapPin className="h-3.5 w-3.5" />
                  )}
                  {t('Konum Gönder', 'Send GPS Ping')}
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={isBusy}
                  onClick={() => handleComplete(item)}
                >
                  {isBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  {t('Görevi Tamamla', 'Complete Assignment')}
                </Button>
              </div>

              {gpsError && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                  {gpsError}
                </div>
              )}

              {lastGps && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border bg-card px-3 py-2 text-xs">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {t('Son GPS Sinyali', 'Last GPS Fix')}:
                    </span>
                    <span className="font-mono tabular-nums">
                      {lastGps.latitude.toFixed(5)}, {lastGps.longitude.toFixed(5)}
                    </span>
                    {lastGps.speedKmh !== null && (
                      <span className="tabular-nums text-muted-foreground">
                        {lastGps.speedKmh} km/s
                      </span>
                    )}
                    <span className="text-muted-foreground tabular-nums">
                      {formatDateTime(lastGps.updatedAt, locale)}
                    </span>
                  </div>
                  <MapTracker
                    markers={[
                      {
                        lat: lastGps.latitude,
                        lng: lastGps.longitude,
                        label: `${plate} (GPS)`,
                      },
                    ]}
                    className="h-[220px] w-full rounded-lg border border-border"
                  />
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      {/* Standby Banner when Driver has no pending or active assignments */}
      {pendingAssignments.length === 0 && activeAssignments.length === 0 && (
        <Card className="border-dashed">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="flex items-center gap-3 text-sm">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Radio className="h-4 w-4" />
              </div>
              <div>
                <div className="font-semibold text-foreground">
                  {t('Sürücü Ekranı Aktif — Atama Bekleniyor', 'Driver Screen Active — Awaiting Assignment')}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t(
                    'Yönetici size bir araç atadığında ekranınızda anında bildirim kartı açılır.',
                    'As soon as an admin assigns a vehicle to you, the confirmation card appears here automatically.'
                  )}
                </p>
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => refetch()}>
              <RefreshCw className="h-3.5 w-3.5" />
              {t('Kontrol Et', 'Check Now')}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
