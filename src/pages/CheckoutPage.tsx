import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  KeyRound,
  Lock,
  MapPin,
  Package,
  ShieldAlert,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { TenderHybridPaymentCard } from '@/components/TenderHybridPaymentCard';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { apiFetch } from '@/lib/api';
import { formatCurrency, normalizeCurrency, type AppCurrency } from '@/lib/currency';
import { formatExchangeRateTr } from '@/lib/exchange-rates';
import {
  calculateMarketplaceSplit,
  canCarrierAcceptCardPayments,
  findCarrierSubMerchantProfile,
  formatIbanDisplay,
  loadBddkFinanceState,
} from '@/lib/bddk-finance-store';
import {
  confirmAuctionLoadPayment,
  loadReverseAuctionState,
} from '@/lib/reverse-auction-store';
import { getPaymentBadgeClasses, getPaymentBadgeLabel } from '@/lib/payment-terms';

interface CheckoutLoadApiResponse {
  id: string;
  requestCode?: string;
  tripCode?: string | null;
  title: string;
  cargoType?: string | null;
  weightKg?: number | null;
  vehicleType?: string | null;
  pickupAddress: string;
  deliveryAddress: string;
  status: string;
  customerId?: string;
  customerName?: string | null;
  assignedCarrierId?: string | null;
  assignedCarrierName?: string | null;
  assignedCarrierCompanyName?: string | null;
  finalPrice?: number | null;
  currency?: AppCurrency | string | null;
  paymentStatus?: string | null;
  paymentMethod?: string | null;
  paymentTerm?: string | null;
  paymentReference?: string | null;
  paidAt?: string | null;
  pickupPin?: string | null;
  deliveryPin?: string | null;
  offers?: Array<{
    id: string;
    carrierId?: string;
    carrierName?: string;
    carrierCompanyName?: string | null;
    price: number;
    currency?: AppCurrency | string | null;
    targetCurrency?: AppCurrency | string | null;
    exchangeRate?: number | null;
    convertedAmount?: number | null;
    status: string;
  }>;
  contract?: {
    price?: number;
    currency?: AppCurrency | string | null;
    targetCurrency?: AppCurrency | string | null;
    exchangeRate?: number | null;
    convertedAmount?: number | null;
    partyDetails?: {
      customerTitle?: string;
      customerTaxId?: string;
      carrierTitle?: string;
    };
  } | null;
}

export function CheckoutPage() {
  const { ilanId } = useParams<{ ilanId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, dbUser, isDemo } = useAuth();
  const { t } = useLanguage();

  const [confirmedState, setConfirmedState] = useState<{
    pickupPin: string | null;
    deliveryPin: string | null;
    paymentMethod: string;
    paymentReference: string;
    isDemo: boolean;
  } | null>(null);
  const [confirmingEscrow, setConfirmingEscrow] = useState(false);

  const demoAuctionMatch = useMemo(() => {
    if (!ilanId) return null;
    const state = loadReverseAuctionState();
    const load = state.loads.find((l) => l.id === ilanId);
    if (!load) return null;
    const winningBid =
      state.bids.find((b) => b.id === load.accepted_bid_id) ||
      state.bids.find((b) => b.load_id === load.id && b.status === 'accepted') ||
      state.bids
        .filter((b) => b.load_id === load.id)
        .sort((a, b) => (a.convertedAmount ?? a.amount) - (b.convertedAmount ?? b.amount))[0] ||
      null;
    const carrier = winningBid
      ? state.users.find((u) => u.id === winningBid.bidder_id) || null
      : null;
    const customer = state.users.find((u) => u.id === load.customer_id) || null;
    return { state, load, winningBid, carrier, customer };
  }, [ilanId, confirmedState]);

  const {
    data: firestoreLoad,
    isLoading: firestoreLoading,
    error: firestoreError,
  } = useQuery({
    queryKey: ['checkout-load', ilanId],
    queryFn: () => apiFetch<CheckoutLoadApiResponse>(`/api/loads/${encodeURIComponent(ilanId || '')}`),
    enabled: Boolean(ilanId && user && !demoAuctionMatch),
    retry: false,
  });

  const normalized = useMemo(() => {
    if (firestoreLoad) {
      const acceptedOffer = firestoreLoad.offers?.find((o) => o.status === 'accepted') || null;
      const grossAmount =
        Number(firestoreLoad.finalPrice || 0) ||
        Number(acceptedOffer?.price || 0) ||
        Number(firestoreLoad.contract?.price || 0) ||
        0;
      const resolvedCurrency = normalizeCurrency(
        acceptedOffer?.currency ?? firestoreLoad.contract?.currency ?? firestoreLoad.currency
      );
      const targetCurrency = acceptedOffer?.targetCurrency
        ? normalizeCurrency(acceptedOffer.targetCurrency)
        : firestoreLoad.contract?.targetCurrency
          ? normalizeCurrency(firestoreLoad.contract.targetCurrency)
          : null;
      const exchangeRate =
        acceptedOffer?.exchangeRate ?? firestoreLoad.contract?.exchangeRate ?? null;
      const convertedAmount =
        acceptedOffer?.convertedAmount ?? firestoreLoad.contract?.convertedAmount ?? null;
      return {
        source: 'firestore' as const,
        id: firestoreLoad.id,
        requestCode: firestoreLoad.requestCode || firestoreLoad.id,
        title: firestoreLoad.title,
        pickupAddress: firestoreLoad.pickupAddress,
        deliveryAddress: firestoreLoad.deliveryAddress,
        cargoType: firestoreLoad.cargoType || 'Genel Yük',
        weightKg: firestoreLoad.weightKg ?? null,
        vehicleType: firestoreLoad.vehicleType || null,
        status: firestoreLoad.status,
        paymentStatus: firestoreLoad.paymentStatus || null,
        paymentMethod: firestoreLoad.paymentMethod || null,
        paymentTerm: firestoreLoad.paymentTerm || null,
        paymentReference: firestoreLoad.paymentReference || null,
        pickupPin: firestoreLoad.pickupPin || null,
        deliveryPin: firestoreLoad.deliveryPin || null,
        finalPrice: grossAmount,
        currency: resolvedCurrency,
        targetCurrency,
        exchangeRate,
        convertedAmount,
        customerName:
          firestoreLoad.contract?.partyDetails?.customerTitle ||
          firestoreLoad.customerName ||
          dbUser?.companyName ||
          dbUser?.fullName ||
          user?.email ||
          'Yük Sahibi',
        customerTaxNo: firestoreLoad.contract?.partyDetails?.customerTaxId || undefined,
        carrierUid: firestoreLoad.assignedCarrierId || acceptedOffer?.carrierId || null,
        carrierName:
          firestoreLoad.assignedCarrierCompanyName ||
          firestoreLoad.assignedCarrierName ||
          acceptedOffer?.carrierCompanyName ||
          acceptedOffer?.carrierName ||
          firestoreLoad.contract?.partyDetails?.carrierTitle ||
          'Atanan Taşıyıcı',
      };
    }

    if (demoAuctionMatch) {
      const { load, winningBid, carrier, customer } = demoAuctionMatch;
      const resolvedCurrency = normalizeCurrency(winningBid?.currency ?? load.currency);
      const targetCurrency = winningBid?.targetCurrency
        ? normalizeCurrency(winningBid.targetCurrency)
        : null;
      return {
        source: 'demo' as const,
        id: load.id,
        requestCode: load.request_code,
        title: `${load.origin} → ${load.destination}`,
        pickupAddress: load.origin,
        deliveryAddress: load.destination,
        cargoType: `${load.cargo_type} · ${load.cargo_info}`,
        weightKg: load.weight,
        vehicleType: load.vehicle_type,
        status: load.status,
        paymentStatus: load.payment_status || 'pending_payment',
        paymentMethod: load.payment_method || null,
        paymentTerm: load.payment_term || null,
        paymentReference: load.payment_reference || null,
        pickupPin: load.pickup_pin || null,
        deliveryPin: load.delivery_pin || null,
        finalPrice: winningBid?.amount || 0,
        currency: resolvedCurrency,
        targetCurrency,
        exchangeRate: winningBid?.exchangeRate ?? null,
        convertedAmount: winningBid?.convertedAmount ?? null,
        customerName: customer?.name || 'Yük Sahibi',
        customerTaxNo: customer?.taxId,
        carrierUid: carrier?.id || null,
        carrierName: carrier?.name || 'Seçilen Taşıyıcı',
      };
    }

    return null;
  }, [firestoreLoad, demoAuctionMatch, dbUser, user]);

  const bddkProfile = useMemo(() => {
    if (!normalized) return null;
    const st = loadBddkFinanceState();
    return findCarrierSubMerchantProfile(st, normalized.carrierUid, normalized.carrierName);
  }, [normalized]);

  const cardEligibility = canCarrierAcceptCardPayments(bddkProfile);
  const split = calculateMarketplaceSplit(normalized?.finalPrice || 0);
  const checkoutCurrency: AppCurrency = normalized?.currency ?? 'TRY';
  const formatCheckoutMoney = (amount: number) => formatCurrency(amount, checkoutCurrency);

  const isEscrowCompleted = Boolean(
    confirmedState || normalized?.paymentStatus === 'escrow_held'
  );
  const resolvedPickupPin = confirmedState?.pickupPin || normalized?.pickupPin || null;
  const resolvedDeliveryPin = confirmedState?.deliveryPin || normalized?.deliveryPin || null;
  const resolvedPaymentRef = confirmedState?.paymentReference || normalized?.paymentReference || null;

  const handlePaymentConfirmed = async (info: {
    method: 'kredi_karti' | 'havale_eft';
    reference: string;
    provider: string;
  }) => {
    if (!normalized) return;
    setConfirmingEscrow(true);
    try {
      if (normalized.source === 'firestore') {
        const res = await apiFetch<{
          ok: boolean;
          paymentStatus: string;
          status: string;
          paymentMethod: string;
          paymentReference: string;
          pickupPin: string;
          deliveryPin: string;
        }>(`/api/loads/${encodeURIComponent(normalized.id)}/checkout-confirm`, {
          method: 'POST',
          body: JSON.stringify({
            paymentMethod: info.method,
            paymentReference: info.reference,
          }),
        });
        setConfirmedState({
          pickupPin: res.pickupPin,
          deliveryPin: res.deliveryPin,
          paymentMethod: res.paymentMethod,
          paymentReference: res.paymentReference,
          isDemo: false,
        });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['checkout-load', ilanId] }),
          queryClient.invalidateQueries({ queryKey: ['loads'] }),
          queryClient.invalidateQueries({ queryKey: ['load-detail', normalized.id] }),
          queryClient.invalidateQueries({ queryKey: ['offers'] }),
        ]);
        toast.success(
          t(
            'Ödeme emanet hesabına alındı! 6 haneli Yükleme Kodu (pickupPin) aktif edildi, QR/PIN ekranına yönlendiriliyorsunuz...',
            'Payment secured in escrow! 6-digit Pickup PIN activated, redirecting to QR/PIN screen...'
          )
        );
        window.setTimeout(() => {
          navigate(`/talepler?selected=${encodeURIComponent(normalized.id)}#pin-verification`);
        }, 1600);
      } else {
        const currentState = loadReverseAuctionState();
        const { pickupPin, deliveryPin } = confirmAuctionLoadPayment(currentState, normalized.id, {
          method: info.method,
          reference: info.reference,
        });
        setConfirmedState({
          pickupPin,
          deliveryPin,
          paymentMethod: info.method,
          paymentReference: info.reference,
          isDemo: true,
        });
        toast.success(
          t(
            'Ödeme emanet hesabına alındı! Yükleme Kodu (pickupPin) oluşturuldu.',
            'Payment secured in escrow! Pickup PIN generated.'
          )
        );
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : t('Emanet ödeme onayı tamamlanamadı.', 'Escrow confirmation failed.')
      );
    } finally {
      setConfirmingEscrow(false);
    }
  };

  if (!ilanId) {
    return (
      <div className="container mx-auto max-w-3xl px-4 py-10">
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            {t('Geçersiz ödeme bağlantısı.', 'Invalid checkout link.')}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!user && !demoAuctionMatch) {
    return (
      <div className="container mx-auto max-w-xl px-4 py-12">
        <Card className="border-blue-200">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Lock className="h-5 w-5 text-blue-600" />
              {t('Güvenli Ödeme İçin Giriş Yapın', 'Sign In for Secure Checkout')}
            </CardTitle>
            <CardDescription>
              {t(
                'İlan ödemesini emanet (Escrow) hesabına almak ve 6 haneli Yükleme Kodunu oluşturmak için oturum açmanız gerekir.',
                'Please sign in to place payment into Escrow and activate your 6-digit Pickup PIN.'
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-3">
            <Button asChild>
              <Link to="/auth">{t('Giriş Yap', 'Sign In')}</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/talepler">{t('Taleplere Dön', 'Back to Loads')}</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (firestoreLoading && !normalized) {
    return (
      <div className="container mx-auto max-w-4xl px-4 py-12 text-sm text-muted-foreground">
        {t('Ödeme ve emanet özeti yükleniyor...', 'Loading checkout and escrow summary...')}
      </div>
    );
  }

  if (!normalized) {
    return (
      <div className="container mx-auto max-w-2xl px-4 py-12">
        <Card className="border-rose-200 bg-rose-50/40">
          <CardHeader>
            <CardTitle className="text-lg text-rose-900">
              {t('Ödeme Kaydı Bulunamadı', 'Checkout Record Not Found')}
            </CardTitle>
            <CardDescription className="text-rose-800">
              {firestoreError instanceof Error
                ? firestoreError.message
                : t(
                    'Bu ilan için ödeme kaydına erişilemedi veya henüz kabul edilmiş bir teklif bulunmuyor.',
                    'Unable to access checkout details for this load or no accepted bid exists yet.'
                  )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" asChild>
              <Link to="/talepler">
                <ArrowLeft className="mr-2 h-4 w-4" />
                {t('Yük Taleplerine Dön', 'Back to Loads')}
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const returnHref =
    normalized.source === 'firestore'
      ? `/talepler?selected=${encodeURIComponent(normalized.id)}#pin-verification`
      : '/ihale';

  return (
    <div className="container mx-auto max-w-5xl px-4 py-8 space-y-6">
      {isDemo && (
        <div
          role="note"
          className="flex flex-wrap items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 text-xs text-amber-950"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div className="space-y-0.5">
            <div className="font-bold">
              {t('Demo Önizleme / Ödeme Simülasyonu', 'Demo Preview / Payment Simulation')}
            </div>
            <p className="leading-relaxed">
              {t(
                'Kayıtsız Demo Modunda gerçek kredi kartı tahsilatı yapılmaz ve canlı finans kayıtlarına veri yazılmaz. Ödeme adımları yalnızca önizleme ve PIN akışını test etmek amacıyla simüle edilir.',
                'In Guest Demo Mode, no real credit card is charged and no live financial records are written. Checkout runs purely in simulation mode to preview the Escrow and PIN flow.'
              )}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            to={normalized.source === 'firestore' ? '/gelen-teklifler' : '/ihale'}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {normalized.source === 'firestore'
              ? t('Gelen Tekliflere Dön', 'Back to Incoming Offers')
              : t('Ters İhale Merkezine Dön', 'Back to Reverse Auction')}
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {t('Emanet (Escrow) Ödeme ve Yükleme Aktivasyonu', 'Escrow Checkout & Pickup Activation')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t(
              'BDDK 6493 uyumlu %95 / %5 pazaryeri emanet akışı · Ödeme onaylandığında 6 haneli Yükleme Kodu otomatik aktif edilir.',
              'BDDK 6493 compliant 95% / 5% marketplace escrow · 6-digit Pickup PIN activates automatically upon payment confirmation.'
            )}
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold ${
            isEscrowCompleted
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          {isEscrowCompleted ? (
            <>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              {t('Ödeme Emanette · Yükleme Kodu Aktif', 'Escrow Held · Pickup PIN Active')}
            </>
          ) : (
            <>
              <Lock className="h-4 w-4 text-amber-600" />
              {t('Ödeme Bekleniyor · Yükleme Kodu Kilitli', 'Payment Pending · Pickup PIN Locked')}
            </>
          )}
        </span>
      </div>

      {/* Escrow Completed / PIN Unlocked Banner */}
      {isEscrowCompleted && (
        <Card className="border-emerald-300 bg-emerald-50/70 shadow-sm">
          <CardContent className="p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-emerald-900 font-bold text-base">
                  <ShieldCheck className="h-5 w-5 text-emerald-600" />
                  {t(
                    'Ödeme Emanet Hesabına Alındı · Sefer Başlatılabilir',
                    'Payment Held in Escrow · Shipment Ready'
                  )}
                </div>
                <p className="text-xs text-emerald-800">
                  {t(
                    '6 haneli Yükleme Doğrulama Kodu (pickupPin) ve Teslimat Kodu üretildi. Sürücü yükleme adresine ulaştığında aşağıdaki kodu doğrulayarak seferi başlatabilir.',
                    'Your 6-digit Pickup PIN and Delivery PIN are now active. Share the Pickup PIN with the driver upon loading.'
                  )}
                </p>
                {resolvedPaymentRef && (
                  <p className="text-[11px] font-mono text-emerald-800/90">
                    {t('Ödeme Referansı:', 'Payment Ref:')} {resolvedPaymentRef}
                  </p>
                )}
              </div>

              {resolvedPickupPin && (
                <div className="rounded-xl border border-emerald-300 bg-white px-4 py-3 text-center shadow-xs">
                  <div className="flex items-center justify-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                    <KeyRound className="h-3.5 w-3.5" />
                    {t('Yükleme Kodu (pickupPin)', 'Pickup PIN')}
                  </div>
                  <div className="mt-1 font-mono text-2xl font-extrabold tracking-[0.22em] text-slate-900">
                    {resolvedPickupPin}
                  </div>
                </div>
              )}
            </div>

            {resolvedDeliveryPin && (
              <div className="rounded-lg border border-emerald-200 bg-white/80 px-3 py-2 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {t(
                    '2. Aşama Teslimat Kodu (deliveryPin) sistemde güvenli olarak oluşturuldu ve yükleme sonrası alıcıya paylaşılacaktır.',
                    'Stage 2 Delivery PIN has been securely generated and will be shown to the recipient after pickup.'
                  )}
                </span>
                <span className="font-mono font-bold text-slate-900">
                  PIN: {resolvedDeliveryPin}
                </span>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button asChild className="bg-emerald-600 hover:bg-emerald-700 text-white">
                <Link to={returnHref}>
                  {t('QR / PIN Doğrulama Ekranına Git', 'Go to QR / PIN Verification')}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link to="/panel">{t('Operasyon Paneline Dön', 'Back to Dashboard')}</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Top Summary Grid: Load + Carrier + 95%/5% Financial Breakdown */}
      <div className="grid gap-5 lg:grid-cols-3">
        {/* Load Summary */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Package className="h-4 w-4 text-blue-600" />
                {t('Yük ve Taşıyıcı Özeti', 'Load & Carrier Summary')}
              </CardTitle>
              <span
                className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold ${getPaymentBadgeClasses(
                  normalized.paymentMethod,
                  normalized.paymentTerm
                )}`}
              >
                {getPaymentBadgeLabel(normalized.paymentMethod, normalized.paymentTerm)}
              </span>
            </div>
            <CardDescription className="font-mono text-xs">
              {normalized.requestCode}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div>
              <p className="font-semibold text-slate-900">{normalized.title}</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg border bg-slate-50 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-slate-500">
                    <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                    {t('Alım Adresi (A)', 'Pickup Address (A)')}
                  </div>
                  <p className="mt-1 text-xs font-medium text-slate-800">{normalized.pickupAddress}</p>
                </div>
                <div className="rounded-lg border bg-slate-50 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-slate-500">
                    <MapPin className="h-3.5 w-3.5 text-rose-600" />
                    {t('Teslimat Adresi (B)', 'Delivery Address (B)')}
                  </div>
                  <p className="mt-1 text-xs font-medium text-slate-800">{normalized.deliveryAddress}</p>
                </div>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-3 text-xs">
              <div className="rounded-lg border p-2.5">
                <span className="text-slate-500">{t('Yük Türü', 'Cargo Type')}</span>
                <p className="mt-0.5 font-semibold text-slate-900">{normalized.cargoType}</p>
              </div>
              <div className="rounded-lg border p-2.5">
                <span className="text-slate-500">{t('Tonaj / Ağırlık', 'Weight')}</span>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {normalized.weightKg ? `${normalized.weightKg.toLocaleString('tr-TR')} kg` : '—'}
                </p>
              </div>
              <div className="rounded-lg border p-2.5">
                <span className="text-slate-500">{t('Araç Tipi', 'Vehicle Type')}</span>
                <p className="mt-0.5 font-semibold uppercase text-slate-900">
                  {normalized.vehicleType || t('Standart', 'Standard')}
                </p>
              </div>
            </div>

            {/* Selected Carrier & BDDK Sub-merchant Status */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-slate-700" />
                  <span className="font-semibold text-slate-900">{normalized.carrierName}</span>
                </div>
                {cardEligibility.allowed ? (
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {t('BDDK 6493 Alt Üye İşyeri Onaylı', 'BDDK 6493 Sub-merchant Verified')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {t('Alt Üye İşyeri Kilitli · Havale/EFT Aktif', 'Sub-merchant Locked · Wire Active')}
                  </span>
                )}
              </div>
              {bddkProfile ? (
                <div className="grid gap-1 text-[11px] text-slate-600 sm:grid-cols-2">
                  <div>
                    <strong>{t('VKN / TCKN:', 'Tax / ID:')}</strong> {bddkProfile.vergiNoVeyaTckn}
                  </div>
                  <div className="font-mono">
                    <strong>IBAN:</strong> {formatIbanDisplay(bddkProfile.iban)}
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-slate-600">
                  {t(
                    'Taşıyıcı BDDK 6493 alt üye işyeri kaydı tamamlandığında kredi kartı %95/%5 otomatik split aktif olur; mevcut durumda güvenli Havale/EFT emanet havuzu kullanılabilir.',
                    'Once carrier BDDK 6493 sub-merchant onboarding completes, 95%/5% card split activates; Bank Transfer Escrow is immediately available.'
                  )}
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Financial Split Card */}
        <Card className="border-blue-200 bg-gradient-to-b from-blue-50/50 to-white">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <Truck className="h-4 w-4 text-blue-600" />
              {t('Emanet & Komisyon Dökümü', 'Escrow & Commission Breakdown')}
            </CardTitle>
            <CardDescription className="text-xs">
              {t('BDDK 6493 %95 / %5 Ayrıştırma', 'BDDK 6493 95% / 5% Marketplace Split')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-lg border bg-white p-3">
              <span className="text-xs text-slate-500">
                {t('Onaylanan Brüt Tutar (finalPrice)', 'Approved Gross Total')}
              </span>
              <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-slate-900">
                {formatCheckoutMoney(split.grossAmountTry)}
              </p>
              {normalized.exchangeRate &&
                normalized.convertedAmount &&
                normalized.targetCurrency &&
                normalized.targetCurrency !== checkoutCurrency && (
                  <p className="mt-1 text-[11px] text-slate-600 tabular-nums">
                    ≈ {formatCurrency(normalized.convertedAmount, normalized.targetCurrency)} · 1 € ={' '}
                    {formatExchangeRateTr(normalized.exchangeRate)} ₺
                  </p>
                )}
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-blue-100 bg-blue-50/50 px-3 py-2">
                <span className="font-medium text-blue-900">
                  {t('Platform Hizmet Bedeli (%5)', 'Platform Service Fee (5%)')}
                </span>
                <span className="font-bold tabular-nums text-blue-800">
                  {formatCheckoutMoney(split.platformCommissionTry)}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2">
                <span className="font-medium text-emerald-900">
                  {t('Taşıyıcı Emanet Payı (%95)', 'Carrier Escrow Share (95%)')}
                </span>
                <span className="font-bold tabular-nums text-emerald-800">
                  {formatCheckoutMoney(split.carrierPayoutTry)}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600">
              <strong className="text-slate-800">
                {t('PIN Güvenlik Kilidi:', 'PIN Security Gate:')}
              </strong>{' '}
              {t(
                'Ödeme emanet hesabına alınmadan 6 haneli Yükleme Kodu (pickupPin) aktif edilmez. Teslimat 2. Aşama PIN ile onaylandığında %95 taşıyıcı hakedişi serbest bırakılır.',
                'The 6-digit Pickup PIN stays locked until funds are held in Escrow. Once Stage 2 Delivery PIN is verified, the 95% carrier payout is released.'
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Hybrid Payment Component */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {t('Ödeme Yöntemi Seçimi (Kredi Kartı 3D Secure / Havale-EFT)', 'Payment Method (3D Secure Card / Bank Wire)')}
          </CardTitle>
          <CardDescription className="text-xs">
            {confirmingEscrow
              ? t('Emanet kaydı işleniyor ve 6 haneli PIN kodları oluşturuluyor...', 'Securing escrow and generating 6-digit PIN codes...')
              : t(
                  'Ödeme tamamlandığı saniye ilan emanet durumuna geçer, Yükleme/Teslimat PIN kodları üretilir ve QR/PIN doğrulama ekranına aktarılırsınız.',
                  'As soon as payment completes, the load moves to escrow_held, Pickup/Delivery PINs are generated, and you are redirected to QR/PIN verification.'
                )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TenderHybridPaymentCard
            loadId={normalized.id}
            requestCode={normalized.requestCode}
            routeLabel={`${normalized.pickupAddress} → ${normalized.deliveryAddress}`}
            tenderAmountTry={normalized.finalPrice}
            currency={checkoutCurrency}
            customerName={normalized.customerName}
            customerTaxNo={normalized.customerTaxNo}
            carrierUid={normalized.carrierUid}
            carrierName={normalized.carrierName}
            onPaymentSuccess={handlePaymentConfirmed}
          />
        </CardContent>
      </Card>
    </div>
  );
}
