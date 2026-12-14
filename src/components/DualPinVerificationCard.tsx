import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  KeyRound,
  Lock,
  MapPin,
  Navigation,
  PackageCheck,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Truck,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { apiFetch } from '@/lib/api';
import { formatCurrency, type AppCurrency } from '@/lib/currency';
import { generateQrMatrix } from '@/lib/qr-encoder';

export interface LoadSettlementInfo {
  id: string;
  settlementCode: string;
  finalPrice: number;
  currency?: AppCurrency | string | null;
  commissionRate: number;
  commissionAmount: number;
  netPayoutAmount: number;
  status: string;
  deliveredAt?: string | null;
  paidAt?: string | null;
}

export interface DualPinLoadData {
  id: string;
  status: string;
  pickupAddress: string;
  deliveryAddress: string;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  finalPrice?: number | null;
  currency?: AppCurrency | string | null;
  paymentStatus?: string | null;
  pickupPin?: string | null;
  deliveryPin?: string | null;
  pickupVerifiedAt?: string | null;
  deliveredAt?: string | null;
  deliveredLat?: number | null;
  deliveredLng?: number | null;
  deliveryDistanceMeters?: number | null;
  deliveryProximityWarning?: boolean | null;
  podPhotoUrl?: string | null;
  recipientName?: string | null;
  recipientPhone?: string | null;
}

interface DualPinVerificationCardProps {
  load: DualPinLoadData;
  settlement?: LoadSettlementInfo | null;
  isCustomerOrAdmin: boolean;
  isAssignedCarrierOrDriver: boolean;
  lang: 'tr' | 'en';
  onVerified: (message: string) => void;
  onError: (message: string) => void;
}

const QrCodeGraphic: React.FC<{ value: string; label: string; size?: number }> = ({
  value,
  label,
  size = 168,
}) => {
  const matrix = useMemo(() => generateQrMatrix(value), [value]);
  const n = matrix.length;
  const quiet = 3;
  const viewSize = n + quiet * 2;

  return (
    <div className="inline-flex flex-col items-center rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${viewSize} ${viewSize}`}
        role="img"
        aria-label={label}
        shapeRendering="crispEdges"
      >
        <rect width={viewSize} height={viewSize} fill="#ffffff" />
        {matrix.map((row, r) =>
          row.map((dark, c) =>
            dark ? (
              <rect
                key={`${r}-${c}`}
                x={c + quiet}
                y={r + quiet}
                width={1}
                height={1}
                fill="#0f172a"
              />
            ) : null,
          ),
        )}
      </svg>
      <span className="mt-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </span>
    </div>
  );
};

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

async function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Fotoğraf okunamadı.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Geçersiz görsel dosyası.'));
      img.onload = () => {
        const maxDim = 1024;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Görsel sıkıştırma başarısız.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function formatPinDisplay(pin: string): string {
  const digits = pin.replace(/\D/g, '').slice(0, 6);
  if (digits.length === 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  return pin;
}

export const DualPinVerificationCard: React.FC<DualPinVerificationCardProps> = ({
  load,
  settlement,
  isCustomerOrAdmin,
  isAssignedCarrierOrDriver,
  lang,
  onVerified,
  onError,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [podPhotoUrl, setPodPhotoUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Live GPS state for proximity check
  const [driverCoords, setDriverCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // Camera QR Scanner state
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerHint, setScannerHint] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stage =
    load.status === 'delivered' || load.status === 'completed'
      ? 'delivered'
      : load.status === 'in_transit'
        ? 'in_transit'
        : 'assigned';

  const stopScanner = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScannerOpen(false);
  }, []);

  useEffect(() => {
    return () => stopScanner();
  }, [stopScanner]);

  const fetchDriverGps = useCallback(async () => {
    setGpsLoading(true);
    setGpsError(null);
    try {
      if (Capacitor.isNativePlatform()) {
        const { Geolocation } = await import('@capacitor/geolocation');
        const pos = await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 8000,
        });
        setDriverCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      } else if (typeof navigator !== 'undefined' && navigator.geolocation) {
        await new Promise<void>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              setDriverCoords({
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
              });
              resolve();
            },
            (err) => reject(err),
            { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 },
          );
        });
      } else {
        setGpsError(
          lang === 'tr'
            ? 'Tarayıcı GPS konumunu desteklemiyor.'
            : 'Browser does not support GPS.',
        );
      }
    } catch {
      setGpsError(
        lang === 'tr'
          ? 'Konum alınamadı. GPS iznini kontrol edin.'
          : 'Could not read GPS location. Check location permissions.',
      );
    } finally {
      setGpsLoading(false);
    }
  }, [lang]);

  // Auto-fetch GPS when driver is on Stage 2 (in_transit)
  useEffect(() => {
    if (isAssignedCarrierOrDriver && stage === 'in_transit' && !driverCoords) {
      fetchDriverGps();
    }
  }, [isAssignedCarrierOrDriver, stage, driverCoords, fetchDriverGps]);

  const liveDistanceMeters = useMemo(() => {
    if (
      !driverCoords ||
      typeof load.deliveryLat !== 'number' ||
      typeof load.deliveryLng !== 'number'
    ) {
      return null;
    }
    return haversineMeters(
      driverCoords.lat,
      driverCoords.lng,
      load.deliveryLat,
      load.deliveryLng,
    );
  }, [driverCoords, load.deliveryLat, load.deliveryLng]);

  const startQrScanner = async () => {
    setScannerHint(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setScannerHint(
        lang === 'tr'
          ? 'Kamera erişimi desteklenmiyor. Lütfen 6 haneli PIN kodunu elle girin.'
          : 'Camera access unavailable. Please enter the 6-digit PIN manually.',
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setScannerOpen(true);

      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 80);

      const BarcodeDetectorCtor = (
        window as unknown as {
          BarcodeDetector?: new (opts: { formats: string[] }) => {
            detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
          };
        }
      ).BarcodeDetector;

      if (!BarcodeDetectorCtor) {
        setScannerHint(
          lang === 'tr'
            ? 'Kamera açık, ancak bu cihazda otomatik QR tarayıcı yerleşik değil. Kodu okutamıyorsanız 6 haneli PIN kodunu aşağıya yazabilirsiniz.'
            : 'Camera active, but native QR decoding is unavailable on this browser. You can enter the 6-digit PIN below.',
        );
        return;
      }

      const detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
      scanTimerRef.current = window.setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0 && codes[0].rawValue) {
            const raw = codes[0].rawValue.trim();
            setPinInput(raw);
            stopScanner();
          }
        } catch {
          // ignore frame detection error
        }
      }, 350);
    } catch {
      setScannerHint(
        lang === 'tr'
          ? 'Kamera izni verilmedi. 6 haneli PIN kodunu doğrudan girebilirsiniz.'
          : 'Camera permission denied. You can enter the 6-digit PIN directly.',
      );
    }
  };

  const handleCapturePodPhoto = async () => {
    if (Capacitor.isNativePlatform()) {
      try {
        const { Camera: CapCamera, CameraResultType, CameraSource } = await import(
          '@capacitor/camera'
        );
        const photo = await CapCamera.getPhoto({
          quality: 72,
          width: 1024,
          allowEditing: false,
          resultType: CameraResultType.DataUrl,
          source: CameraSource.Prompt,
        });
        if (photo.dataUrl) {
          setPodPhotoUrl(photo.dataUrl);
          return;
        }
      } catch {
        // Fallback to standard file input below
      }
    }
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setPodPhotoUrl(dataUrl);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Fotoğraf yüklenemedi.');
    } finally {
      e.target.value = '';
    }
  };

  const handleVerifyPickup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) {
      onError(
        lang === 'tr'
          ? 'Lütfen 6 haneli Yükleme Kodunu girin veya QR okutun.'
          : 'Please enter the 6-digit Pickup PIN or scan QR.',
      );
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/loads/${load.id}/verify-pickup`, {
        method: 'POST',
        body: JSON.stringify({
          pin: pinInput.trim(),
          lat: driverCoords?.lat,
          lng: driverCoords?.lng,
        }),
      });
      setPinInput('');
      stopScanner();
      onVerified(
        lang === 'tr'
          ? 'Yükleme doğrulandı! Sefer Yolda (in_transit) durumuna geçti ve Teslimat Kodu açıldı.'
          : 'Pickup verified! Shipment is now In Transit and Delivery PIN is unlocked.',
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Yükleme doğrulanamadı.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) {
      onError(
        lang === 'tr'
          ? 'Lütfen alıcının 6 haneli Teslimat Kodunu girin veya QR okutun.'
          : 'Please enter the recipient 6-digit Delivery PIN or scan QR.',
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        proximityWarning?: boolean;
        distanceMeters?: number | null;
        settlement?: LoadSettlementInfo | null;
      }>(`/api/loads/${load.id}/verify-delivery`, {
        method: 'POST',
        body: JSON.stringify({
          pin: pinInput.trim(),
          lat: driverCoords?.lat,
          lng: driverCoords?.lng,
          podPhotoUrl: podPhotoUrl ?? undefined,
          recipientName: recipientName.trim() || undefined,
          recipientPhone: recipientPhone.trim() || undefined,
        }),
      });
      setPinInput('');
      setPodPhotoUrl(null);
      stopScanner();
      const settlementCurrency = res.settlement?.currency ?? load.currency ?? (lang === 'en' ? 'EUR' : 'TRY');
      const payoutMsg = res.settlement
        ? lang === 'tr'
          ? ` Hakediş oluşturuldu: Net ${formatCurrency(res.settlement.netPayoutAmount, settlementCurrency)} (%5 komisyon: ${formatCurrency(res.settlement.commissionAmount, settlementCurrency)}).`
          : ` Settlement recorded: Net ${formatCurrency(res.settlement.netPayoutAmount, settlementCurrency)} (5% fee: ${formatCurrency(res.settlement.commissionAmount, settlementCurrency)}).`
        : '';
      onVerified(
        (lang === 'tr' ? 'Teslimat doğrulandı ve tamamlandı!' : 'Delivery verified and completed!') +
          payoutMsg,
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Teslimat doğrulanamadı.');
    } finally {
      setSubmitting(false);
    }
  };

  if (load.status === 'open' || load.status === 'cancelled') {
    return null;
  }

  return (
    <div className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-slate-50 p-4 space-y-4">
      {/* Header + 2-Stage Progress Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-indigo-600" />
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              {lang === 'tr'
                ? 'Çift Aşamalı QR & 6 Haneli PIN Teslimat Doğrulaması'
                : 'Dual-Stage QR & 6-Digit PIN Handover Verification'}
            </h4>
            <p className="text-[11px] text-slate-500">
              {lang === 'tr'
                ? 'Yükleme (Pickup) ve Teslimat (Delivery) adımları kriptografik PIN ile kayıt altına alınır.'
                : 'Both Pickup and Delivery handovers are cryptographically verified via QR/PIN.'}
            </p>
          </div>
        </div>

        {/* Step Pills */}
        <div className="flex items-center gap-1.5 text-[11px] font-semibold">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 ${
              stage === 'assigned'
                ? 'bg-indigo-600 text-white'
                : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            {stage !== 'assigned' ? <CheckCircle2 className="h-3 w-3" /> : <KeyRound className="h-3 w-3" />}
            {lang === 'tr' ? '1. Yükleme' : '1. Pickup'}
          </span>
          <span className="text-slate-300">→</span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 ${
              stage === 'delivered'
                ? 'bg-emerald-600 text-white'
                : stage === 'in_transit'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-200 text-slate-600'
            }`}
          >
            {stage === 'delivered' ? <PackageCheck className="h-3 w-3" /> : <Truck className="h-3 w-3" />}
            {lang === 'tr' ? '2. Teslimat' : '2. Delivery'}
          </span>
        </div>
      </div>

      {/* ESCROW PAYMENT LOCK GATE: DO NOT ACTIVATE PICKUP PIN UNTIL PAYMENT IS HELD IN ESCROW */}
      {stage === 'assigned' && load.paymentStatus === 'pending_payment' && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                <Lock className="h-4 w-4 text-amber-700" />
                {lang === 'tr'
                  ? 'Ödeme Emanete Alınmadan Yükleme Kodu (pickupPin) Aktif Edilmez'
                  : 'Pickup PIN Locked Until Escrow Payment Is Completed'}
              </p>
              <p className="text-xs text-amber-900 leading-relaxed">
                {isCustomerOrAdmin
                  ? lang === 'tr'
                    ? 'Teklif onaylandı. 6 haneli Yükleme Kodunu oluşturmak ve sürücünün yükü teslim almasını aktif etmek için Emanet (Escrow) ödemesini tamamlayın.'
                    : 'Bid accepted. Complete Escrow checkout to generate the 6-digit Pickup PIN and allow loading.'
                  : lang === 'tr'
                    ? 'Müşterinin emanet (Escrow) ödemesini tamamlaması bekleniyor. Ödeme onaylandığında 6 haneli Yükleme Kodu açılacaktır.'
                    : 'Waiting for customer Escrow payment. Pickup PIN verification will unlock once payment is held in escrow.'}
              </p>
            </div>
            {isCustomerOrAdmin && (
              <Link
                to={`/odeme/${encodeURIComponent(load.id)}`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 shadow-xs whitespace-nowrap"
              >
                <Wallet className="h-3.5 w-3.5" />
                {lang === 'tr' ? 'Emanet Ödemeye Geç' : 'Go to Escrow Checkout'}
              </Link>
            )}
          </div>
        </div>
      )}

      {/* CUSTOMER / ADMIN VIEW: SHOW STAGE 1 PICKUP QR+PIN */}
      {isCustomerOrAdmin && stage === 'assigned' && load.paymentStatus !== 'pending_payment' && load.pickupPin && (
        <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-indigo-200 bg-white p-4">
          <QrCodeGraphic
            value={`YUKDEPOSU:PICKUP:${load.id}:${load.pickupPin}`}
            label={lang === 'tr' ? 'Yükleme QR Kodu' : 'Pickup QR Code'}
          />
          <div className="flex-1 text-center sm:text-left space-y-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
              {lang === 'tr' ? '1. AŞAMA · YÜKLEME KODU (PICKUP PIN)' : 'STAGE 1 · PICKUP PIN'}
            </span>
            <div className="text-3xl font-black tracking-[0.22em] text-slate-900 font-mono select-all">
              {formatPinDisplay(load.pickupPin)}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {lang === 'tr'
                ? 'Sürücü yükleme adresine ulaştığında bu QR kodu okutmasını veya 6 haneli Yükleme Kodunu girmesini isteyin. Doğrulama yapıldığında sefer otomatik olarak Yolda (in_transit) durumuna geçecek ve 2. Aşama Teslimat Kodu açılacaktır.'
                : 'Have the driver scan this QR code or enter the 6-digit Pickup PIN upon arrival. Verification automatically transitions the shipment to In Transit and unlocks Stage 2 Delivery PIN.'}
            </p>
          </div>
        </div>
      )}

      {/* CUSTOMER / ADMIN VIEW: SHOW STAGE 2 DELIVERY QR+PIN */}
      {isCustomerOrAdmin && stage === 'in_transit' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              {lang === 'tr'
                ? '1. Aşama Yükleme Doğrulandı — Araç Yolda & Canlı Takip Aktif'
                : 'Stage 1 Pickup Verified — Shipment In Transit & Live Tracking Active'}
            </span>
            {load.pickupVerifiedAt && (
              <span className="text-[11px] font-mono">
                {new Date(load.pickupVerifiedAt).toLocaleString(lang === 'en' ? 'en-US' : 'tr-TR')}
              </span>
            )}
          </div>

          {load.deliveryPin && (
            <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-emerald-200 bg-white p-4">
              <QrCodeGraphic
                value={`YUKDEPOSU:DELIVERY:${load.id}:${load.deliveryPin}`}
                label={lang === 'tr' ? 'Teslimat QR Kodu' : 'Delivery QR Code'}
              />
              <div className="flex-1 text-center sm:text-left space-y-2">
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                  {lang === 'tr' ? '2. AŞAMA · TESLİMAT KODU (DELIVERY PIN)' : 'STAGE 2 · DELIVERY PIN'}
                </span>
                <div className="text-3xl font-black tracking-[0.22em] text-slate-900 font-mono select-all">
                  {formatPinDisplay(load.deliveryPin)}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {lang === 'tr'
                    ? 'Bu kodu yalnızca yük sağlam şekilde teslim alındığında alıcı tarafından sürücüyle paylaşın. Sürücü QR/PIN, GPS konum (500 m) ve teslimat fotoğrafı ile işlemi tamamladığında mutabakat otomatik oluşur.'
                    : 'Share this code with the driver only after goods are safely delivered. Settlement is automatically generated upon PIN, GPS proximity (500m), and POD verification.'}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* CARRIER / DRIVER VIEW: STAGE 1 PICKUP VERIFICATION FORM */}
      {isAssignedCarrierOrDriver && stage === 'assigned' && load.paymentStatus !== 'pending_payment' && (
        <form onSubmit={handleVerifyPickup} className="rounded-xl border border-indigo-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
              <KeyRound className="h-4 w-4 text-indigo-600" />
              {lang === 'tr'
                ? '1. Aşama: Gönderici Yükleme Kodunu Doğrula (Yükü Teslim Al)'
                : 'Stage 1: Verify Shipper Pickup Code (Confirm Loading)'}
            </p>
            <button
              type="button"
              onClick={scannerOpen ? stopScanner : startQrScanner}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              {scannerOpen ? <X className="h-3.5 w-3.5" /> : <QrCode className="h-3.5 w-3.5" />}
              {scannerOpen
                ? lang === 'tr'
                  ? 'Kamerayı Kapat'
                  : 'Close Camera'
                : lang === 'tr'
                  ? 'QR Kod Tara'
                  : 'Scan QR Code'}
            </button>
          </div>

          {scannerOpen && (
            <div className="relative overflow-hidden rounded-lg bg-slate-950 aspect-video max-h-56">
              <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-36 w-36 rounded-xl border-2 border-indigo-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
              </div>
            </div>
          )}
          {scannerHint && <p className="text-[11px] text-amber-700">{scannerHint}</p>}

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              inputMode="numeric"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder={
                lang === 'tr'
                  ? '6 haneli Yükleme PIN kodu (örn: 482917)'
                  : '6-digit Pickup PIN (e.g. 482917)'
              }
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tracking-widest focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Truck className="h-4 w-4" />
              {submitting
                ? lang === 'tr'
                  ? 'Doğrulanıyor...'
                  : 'Verifying...'
                : lang === 'tr'
                  ? 'Yükü Teslim Al & Yola Çık'
                  : 'Verify Pickup & Start Transit'}
            </button>
          </div>
        </form>
      )}

      {/* CARRIER / DRIVER VIEW: STAGE 2 DELIVERY VERIFICATION + 500M GPS + POD PHOTO */}
      {isAssignedCarrierOrDriver && stage === 'in_transit' && (
        <form onSubmit={handleVerifyDelivery} className="rounded-xl border border-emerald-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
              <PackageCheck className="h-4 w-4 text-emerald-600" />
              {lang === 'tr'
                ? '2. Aşama: Teslimatı Tamamla (QR/PIN + 500 m GPS + Teslimat Fotoğrafı)'
                : 'Stage 2: Complete Delivery (QR/PIN + 500m GPS + POD Photo)'}
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={fetchDriverGps}
                disabled={gpsLoading}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RefreshCw className={`h-3 w-3 ${gpsLoading ? 'animate-spin' : ''}`} />
                {lang === 'tr' ? 'GPS Yenile' : 'Refresh GPS'}
              </button>
              <button
                type="button"
                onClick={scannerOpen ? stopScanner : startQrScanner}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                {scannerOpen ? <X className="h-3.5 w-3.5" /> : <QrCode className="h-3.5 w-3.5" />}
                {scannerOpen
                  ? lang === 'tr'
                    ? 'Kamerayı Kapat'
                    : 'Close Camera'
                  : lang === 'tr'
                    ? 'QR Tara'
                    : 'Scan QR'}
              </button>
            </div>
          </div>

          {/* 500m GPS Proximity Indicator */}
          {liveDistanceMeters !== null ? (
            liveDistanceMeters <= 500 ? (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <Navigation className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>
                  {lang === 'tr'
                    ? `GPS Konum Doğrulandı: Teslimat adresine ${liveDistanceMeters} m mesafedesiniz (500 m sınırı içinde).`
                    : `GPS Verified: You are ${liveDistanceMeters}m from the delivery address (within 500m radius).`}
                </span>
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  {lang === 'tr'
                    ? `Konum Sapması Uyarısı: Teslimat adresine ${liveDistanceMeters.toLocaleString('tr-TR')} m uzaktasınız (500 m sınırı dışında). Teslimatı tamamlarsanız bu mesafe kayda işlenecektir.`
                    : `GPS Proximity Warning: You are ${liveDistanceMeters.toLocaleString('en-US')}m away (outside 500m limit). This distance will be logged on delivery.`}
                </span>
              </div>
            )
          ) : gpsError ? (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <MapPin className="h-4 w-4 shrink-0" />
              <span>{gpsError}</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <MapPin className="h-4 w-4 shrink-0" />
              <span>
                {driverCoords
                  ? lang === 'tr'
                    ? `GPS konumu alındı (${driverCoords.lat.toFixed(4)}, ${driverCoords.lng.toFixed(4)}).`
                    : `GPS acquired (${driverCoords.lat.toFixed(4)}, ${driverCoords.lng.toFixed(4)}).`
                  : lang === 'tr'
                    ? 'GPS konumu doğrulanıyor...'
                    : 'Checking GPS coordinates...'}
              </span>
            </div>
          )}

          {scannerOpen && (
            <div className="relative overflow-hidden rounded-lg bg-slate-950 aspect-video max-h-56">
              <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-36 w-36 rounded-xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
              </div>
            </div>
          )}
          {scannerHint && <p className="text-[11px] text-amber-700">{scannerHint}</p>}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              placeholder={lang === 'tr' ? 'Teslim Alan Ad Soyad (Opsiyonel)' : 'Recipient Full Name (Optional)'}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
            />
            <input
              type="tel"
              value={recipientPhone}
              onChange={(e) => setRecipientPhone(e.target.value)}
              placeholder={lang === 'tr' ? 'Teslim Alan Telefon (Opsiyonel)' : 'Recipient Phone (Optional)'}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {/* POD Photo Capture / Upload */}
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-700">
                <p className="font-semibold">
                  {lang === 'tr' ? 'Teslimat Kanıtı Fotoğrafı (POD)' : 'Proof of Delivery (POD) Photo'}
                </p>
                <p className="text-[11px] text-slate-500">
                  {lang === 'tr'
                    ? 'Yükün teslim anı veya imzalı irsaliye fotoğrafını çekin/yükleyin.'
                    : 'Take or upload a photo of delivered cargo or signed waybill.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCapturePodPhoto}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                {Capacitor.isNativePlatform() ? (
                  <Camera className="h-3.5 w-3.5" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {podPhotoUrl
                  ? lang === 'tr'
                    ? 'Fotoğrafı Değiştir'
                    : 'Change Photo'
                  : lang === 'tr'
                    ? 'Fotoğraf Çek / Yükle'
                    : 'Capture / Upload Photo'}
              </button>
            </div>
            {podPhotoUrl && (
              <div className="mt-2 flex items-center gap-3">
                <img
                  src={podPhotoUrl}
                  alt={
                    lang === 'tr'
                      ? 'Yük Deposu teslimat kanıtı fotoğrafı (POD) önizlemesi'
                      : 'Yük Deposu Proof of Delivery (POD) photo preview'
                  }
                  loading="lazy"
                  decoding="async"
                  className="h-16 w-24 rounded-md border border-slate-200 object-cover"
                />
                <button
                  type="button"
                  onClick={() => setPodPhotoUrl(null)}
                  className="text-xs font-semibold text-red-600 hover:underline"
                >
                  {lang === 'tr' ? 'Kaldır' : 'Remove'}
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              inputMode="numeric"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder={
                lang === 'tr'
                  ? 'Alıcının 6 haneli Teslimat PIN kodu'
                  : 'Recipient 6-digit Delivery PIN'
              }
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tracking-widest focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting
                ? lang === 'tr'
                  ? 'Tamamlanıyor...'
                  : 'Completing...'
                : lang === 'tr'
                  ? 'Teslimatı Tamamla'
                  : 'Complete Delivery'}
            </button>
          </div>
        </form>
      )}

      {/* COMPLETED / DELIVERED PROOF + 5% COMMISSION / 95% SETTLEMENT SUMMARY */}
      {stage === 'delivered' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                <PackageCheck className="h-4 w-4 text-emerald-600" />
                {lang === 'tr' ? 'Teslimat PIN & GPS ile Doğrulandı' : 'Delivery Verified with PIN & GPS'}
              </span>
              {load.deliveredAt && (
                <span className="text-[11px] font-mono text-emerald-800">
                  {new Date(load.deliveredAt).toLocaleString(lang === 'en' ? 'en-US' : 'tr-TR')}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {typeof load.deliveryDistanceMeters === 'number' && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                    load.deliveryProximityWarning
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  <MapPin className="h-3 w-3" />
                  {load.deliveryProximityWarning
                    ? lang === 'tr'
                      ? `Mesafe Uyarısı: ${load.deliveryDistanceMeters} m`
                      : `Proximity Warning: ${load.deliveryDistanceMeters}m`
                    : lang === 'tr'
                      ? `GPS Doğrulandı (${load.deliveryDistanceMeters} m)`
                      : `GPS Verified (${load.deliveryDistanceMeters}m)`}
                </span>
              )}
              {load.recipientName && (
                <span className="rounded-full bg-white px-2.5 py-0.5 font-medium text-slate-700 border border-slate-200">
                  {lang === 'tr' ? 'Teslim Alan' : 'Recipient'}: {load.recipientName}
                </span>
              )}
            </div>

            {load.podPhotoUrl && (
              <div className="pt-1">
                <p className="text-[11px] font-semibold text-slate-600 mb-1">
                  {lang === 'tr' ? 'Teslimat Kanıtı Fotoğrafı (POD)' : 'Proof of Delivery Photo (POD)'}
                </p>
                <img
                  src={load.podPhotoUrl}
                  alt={
                    lang === 'tr'
                      ? 'Doğrulanmış nakliye teslimat kanıtı fotoğrafı (POD)'
                      : 'Verified freight Proof of Delivery (POD) photo'
                  }
                  loading="lazy"
                  decoding="async"
                  className="max-h-44 rounded-lg border border-emerald-200 object-contain bg-white"
                />
              </div>
            )}
          </div>

          {settlement && (
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Wallet className="h-4 w-4 text-indigo-600" />
                  {lang === 'tr'
                    ? `Mutabakat & Hakediş (${settlement.settlementCode})`
                    : `Settlement & Payout (${settlement.settlementCode})`}
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    settlement.status === 'paid'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {settlement.status === 'paid'
                    ? lang === 'tr'
                      ? 'Ödendi'
                      : 'Paid'
                    : lang === 'tr'
                      ? 'Hakediş Bekliyor'
                      : 'Pending Payout'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-slate-50 p-2 border border-slate-100">
                  <div className="text-[10px] font-semibold text-slate-500">
                    {lang === 'tr' ? 'Final Tutar' : 'Final Price'}
                  </div>
                  <div className="text-sm font-black text-slate-900 tabular-nums">
                    {formatCurrency(
                      settlement.finalPrice,
                      settlement.currency ?? load.currency ?? (lang === 'en' ? 'EUR' : 'TRY'),
                    )}
                  </div>
                </div>
                <div className="rounded-lg bg-amber-50/70 p-2 border border-amber-100">
                  <div className="text-[10px] font-semibold text-amber-700">
                    {lang === 'tr'
                      ? `Komisyon (%${Math.round(settlement.commissionRate * 100)})`
                      : `Fee (${Math.round(settlement.commissionRate * 100)}%)`}
                  </div>
                  <div className="text-sm font-black text-amber-800 tabular-nums">
                    -
                    {formatCurrency(
                      settlement.commissionAmount,
                      settlement.currency ?? load.currency ?? (lang === 'en' ? 'EUR' : 'TRY'),
                    )}
                  </div>
                </div>
                <div className="rounded-lg bg-emerald-50 p-2 border border-emerald-100">
                  <div className="text-[10px] font-semibold text-emerald-700">
                    {lang === 'tr' ? 'Net Hakediş (%95)' : 'Net Payout (95%)'}
                  </div>
                  <div className="text-sm font-black text-emerald-800 tabular-nums">
                    {formatCurrency(
                      settlement.netPayoutAmount,
                      settlement.currency ?? load.currency ?? (lang === 'en' ? 'EUR' : 'TRY'),
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
