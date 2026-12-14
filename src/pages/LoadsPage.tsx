import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileSignature,
  FolderArchive,
  Handshake,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Package,
  PlusCircle,
  Search,
  Send,
  ShieldAlert,
  Star,
  TrendingDown,
  Truck,
  User,
  X,
  Zap,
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
import { Textarea } from '@/components/ui/textarea';
import { AddressAutocompleteInput } from '@/components/AddressAutocompleteInput';
import { DeliveryGoogleMap } from '@/components/DeliveryGoogleMap';
import type { ResolvedDeliveryLocation } from '@/components/DeliveryGoogleMap';
import { MapTracker } from '@/components/MapTracker';
import { TenderHybridPaymentCard } from '@/components/TenderHybridPaymentCard';
import { AuctionCountdownBadge, useAuctionRemainingMs } from '@/components/AuctionCountdownBadge';
import { DualPinVerificationCard, type LoadSettlementInfo } from '@/components/DualPinVerificationCard';
import {
  ContractApprovalModal,
  buildPdfInputFromContract,
  type ContractViewModel,
} from '@/components/ContractApprovalModal';
import { apiFetch } from '@/lib/api';
import { downloadContractPdf } from '@/lib/contract-pdf';
import {
  canPlaceBidProfile,
  getLiveRankMessage,
  getRankBadgeClasses,
  isCompanyDriverProfile,
  isCompanyRole,
  isCustomerRole,
} from '@/lib/identifiers';
import {
  formatTurkishDateTime,
  getContractStatusLabelTr,
  resolveClientAuditIp,
} from '@/lib/service-contract';
import {
  LOAD_VEHICLE_TYPES,
  offerStatusLabel,
  statusLabel,
  vehicleLabel,
} from '@/lib/constants';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { useCurrency } from '@/hooks/useCurrency';
import { useExchangeRate } from '@/hooks/useExchangeRate';
import {
  formatCurrency,
  formatCurrencyWhole,
  getCurrencySymbol,
  normalizeCurrency,
  type AppCurrency,
} from '@/lib/currency';
import {
  convertCurrencyAmount,
  formatBidAmountWithConversion,
} from '@/lib/exchange-rates';
import { PaymentPreferenceSelector } from '@/components/PaymentPreferenceSelector';
import {
  getPaymentBadgeClasses,
  getPaymentBadgeLabel,
  type LoadPaymentMethod,
  type LoadPaymentTerm,
} from '@/lib/payment-terms';
import { toast } from 'sonner';

interface LoadItem {
  id: string;
  requestCode?: string;
  tripCode?: string | null;
  customerId: string;
  assignedCarrierId: string | null;
  assignedDriverUserId?: string | null;
  acceptedBidId?: string | null;
  title: string;
  cargoType?: string | null;
  targetDate?: string | null;
  description: string | null;
  vehicleType: string;
  pickupAddress: string;
  deliveryAddress: string;
  pickupLat?: number | null;
  pickupLng?: number | null;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  weightKg: number | null;
  lengthCm?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
  auctionDurationMinutes?: number | null;
  auctionEndsAt?: string | null;
  auctionExtendedCount?: number;
  lastExtensionAt?: string | null;
  finalPrice?: number | null;
  currency?: AppCurrency;
  budgetAmount?: number | null;
  paymentStatus?: string | null;
  paymentMethod?: string | null;
  paymentTerm?: string | null;
  paymentReference?: string | null;
  paidAt?: string | null;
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
  status: string;
  customerName: string;
  carrierName: string | null;
  carrierCompany?: string | null;
  carrierPhone?: string | null;
  offerCount: number;
  lowestOffer?: number | null;
  createdAt: string;
}

interface LoadDetailResponse {
  load: LoadItem;
  offers: Array<{
    id: string;
    rank: number;
    isBestPrice?: boolean;
    carrierId: string;
    carrierName: string;
    carrierCompany: string | null;
    bidderRole?: 'company' | 'driver';
    bidderRating?: number;
    estimatedDelivery?: string | null;
    vehiclePlate?: string | null;
    vehicleBrandModel?: string | null;
    price: number;
    amount?: number;
    currency?: AppCurrency;
    targetCurrency?: AppCurrency;
    exchangeRate?: number;
    convertedAmount?: number;
    counterPrice: number | null;
    counterBy: string | null;
    message: string | null;
    status: string;
    createdAt?: string;
  }>;
  myStanding?: {
    rank: number | null;
    totalBids: number;
    leaderAmount: number | null;
    myOfferId: string | null;
    myPrice: number | null;
    myCurrency?: AppCurrency;
    myConvertedAmount?: number | null;
    myEstimatedDelivery: string | null;
    myMessage: string | null;
  };
  minDecrementStep?: number | null;
  minNextAllowedBid?: number | null;
  carrierEligibility?: {
    eligible: boolean;
    documentsApproved: boolean;
    vehicleEligible: boolean;
    bankInfoComplete?: boolean;
    missingDocuments: string[];
    missingBankFields?: string[];
    reason: string | null;
  } | null;
  settlement?: LoadSettlementInfo | null;
  messages: Array<{
    id: string;
    kind: string;
    senderName: string;
    content: string;
    createdAt: string;
  }>;
  liveLocation: {
    latitude: number;
    longitude: number;
    speedKmh: number | null;
    updatedAt: string;
  } | null;
  assignment: {
    tripCode?: string | null;
    requestCode?: string;
    vehicleCode?: string | null;
    driverCode?: string | null;
    vehiclePlate: string | null;
    vehicleModel: string | null;
    driverName: string | null;
    driverPhone: string | null;
    notes: string | null;
  } | null;
  tenderFiles?: Array<{
    id: string;
    requestId: string;
    contractId: string;
    documentType: string;
    title: string;
    fileName: string;
    documentHash: string;
    templateVersion: number;
    finalizedAt: string | null;
    createdAt: string;
  }>;
  contract?: ContractViewModel | null;
}

export function LoadsPage({ mode = 'list' }: { mode?: 'list' | 'create' }) {
  const { dbUser } = useAuth();
  const { lang, t } = useLanguage();
  const { currency: activeCurrency, symbol: activeCurrencySymbol } = useCurrency();
  const { eurToTry, formattedRate } = useExchangeRate();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();

  const parseScopeParam = (val: string | null): 'all' | 'open' | 'mine' | 'active' | 'completed' => {
    if (val === 'open' || val === 'mine' || val === 'active' || val === 'completed' || val === 'all') {
      return val;
    }
    return 'all';
  };

  const [selectedId, setSelectedId] = useState<string | null>(
    () => searchParams.get('selected') || searchParams.get('load')
  );
  const [mapModalLoad, setMapModalLoad] = useState<LoadItem | null>(null);
  const [contractModalOpen, setContractModalOpen] = useState(false);
  const [signingContract, setSigningContract] = useState(false);
  const [scope, setScope] = useState<'all' | 'open' | 'mine' | 'active' | 'completed'>(() =>
    parseScopeParam(searchParams.get('scope'))
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('');
  const offerInputRef = useRef<HTMLInputElement | null>(null);
  const isCustomer = isCustomerRole(dbUser?.role);
  const isCompany = isCompanyRole(dbUser?.role);
  const isCompanyDriver = isCompanyDriverProfile(dbUser);
  const canBidRole = canPlaceBidProfile(dbUser);

  const scopeParam = searchParams.get('scope');
  const loadParam = searchParams.get('selected') || searchParams.get('load');

  useEffect(() => {
    if (scopeParam) {
      setScope(parseScopeParam(scopeParam));
    }
    if (loadParam) {
      setSelectedId(loadParam);
    }
  }, [scopeParam, loadParam]);

  const handleSelectScope = (nextScope: 'all' | 'open' | 'mine' | 'active' | 'completed') => {
    setScope(nextScope);
    const nextParams = new URLSearchParams(searchParams);
    if (nextScope === 'all') {
      nextParams.delete('scope');
    } else {
      nextParams.set('scope', nextScope);
    }
    setSearchParams(nextParams, { replace: true });
  };

  // Create Load form
  const [title, setTitle] = useState('');
  const [cargoType, setCargoType] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [vehicleType, setVehicleType] = useState<string>(LOAD_VEHICLE_TYPES[0].value);
  const [loadModes, setLoadModes] = useState<Array<'komple' | 'parsiyel'>>([]);
  const [pickupAddress, setPickupAddress] = useState('');
  const [pickupLocation, setPickupLocation] = useState<ResolvedDeliveryLocation | null>(null);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryLocation, setDeliveryLocation] = useState<ResolvedDeliveryLocation | null>(null);
  const [weightKg, setWeightKg] = useState('');
  const [palletCount, setPalletCount] = useState('');
  const [lengthCm, setLengthCm] = useState('');
  const [widthCm, setWidthCm] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [budgetAmount, setBudgetAmount] = useState('');
  const [description, setDescription] = useState('');
  const [auctionDurationPreset, setAuctionDurationPreset] = useState<'15' | '30' | '60' | 'custom'>('30');
  const [customAuctionMinutes, setCustomAuctionMinutes] = useState('120');
  const [paymentMethod, setPaymentMethod] = useState<LoadPaymentMethod>('CREDIT_CARD');
  const [paymentTerm, setPaymentTerm] = useState<LoadPaymentTerm>('UPFRONT');
  const [creating, setCreating] = useState(false);
  const isCorporateVerified = Boolean(dbUser?.isCorporateVerified || dbUser?.role === 'admin');

  useEffect(() => {
    if (mode !== 'create') return;
    const stateObj = location.state as {
      assistantDraft?: {
        title?: string;
        pickupAddress?: string;
        deliveryAddress?: string;
        cargoType?: string;
        weightKg?: number | null;
        vehicleType?: string;
        description?: string;
      };
    } | null;
    const draft = stateObj?.assistantDraft;
    if (!draft) return;

    if (draft.title) setTitle(draft.title);
    if (draft.pickupAddress) setPickupAddress(draft.pickupAddress);
    if (draft.deliveryAddress) setDeliveryAddress(draft.deliveryAddress);
    if (draft.cargoType) setCargoType(draft.cargoType);
    if (typeof draft.weightKg === 'number' && draft.weightKg > 0) {
      setWeightKg(String(draft.weightKg));
    }
    if (
      draft.vehicleType &&
      LOAD_VEHICLE_TYPES.some((v) => v.value === draft.vehicleType)
    ) {
      setVehicleType(draft.vehicleType);
    }
    if (draft.description) setDescription(draft.description);
  }, [mode, location.state]);

  const toggleLoadMode = (modeKey: 'komple' | 'parsiyel') => {
    setLoadModes((prev) =>
      prev.includes(modeKey) ? prev.filter((m) => m !== modeKey) : [...prev, modeKey]
    );
  };

  const handlePickupAddressChange = useCallback((nextValue: string) => {
    setPickupAddress(nextValue);
    setPickupLocation(null);
  }, []);

  const handleDeliveryAddressChange = useCallback((nextValue: string) => {
    setDeliveryAddress(nextValue);
    setDeliveryLocation(null);
  }, []);

  const handlePickupLocationChange = useCallback((loc: ResolvedDeliveryLocation | null) => {
    setPickupLocation(loc);
  }, []);

  const handleDeliveryLocationChange = useCallback((loc: ResolvedDeliveryLocation | null) => {
    setDeliveryLocation(loc);
  }, []);

  // Offer & Negotiation & Message forms
  const [offerPrice, setOfferPrice] = useState('');
  const [offerCurrency, setOfferCurrency] = useState<AppCurrency>(activeCurrency);
  const [offerDelivery, setOfferDelivery] = useState('');
  const [offerMessage, setOfferMessage] = useState('');
  const [renewPrice, setRenewPrice] = useState('');
  const [renewing, setRenewing] = useState(false);
  const [counterOfferMap, setCounterOfferMap] = useState<Record<string, string>>({});
  const [chatText, setChatText] = useState('');
  const [submittingOffer, setSubmittingOffer] = useState(false);

  const { data: loads = [], isLoading } = useQuery({
    queryKey: ['loads', scope, vehicleFilter, searchQuery],
    queryFn: () => {
      const params = new URLSearchParams({ scope });
      if (vehicleFilter) params.set('vehicleType', vehicleFilter);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      return apiFetch<LoadItem[]>(`/api/loads?${params.toString()}`);
    },
    enabled: mode === 'list',
  });

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['load-detail', selectedId],
    queryFn: () => apiFetch<LoadDetailResponse>(`/api/loads/${selectedId}`),
    enabled: !!selectedId && mode === 'list',
  });

  useEffect(() => {
    if (detail?.load) {
      setOfferCurrency(normalizeCurrency(detail.load.currency, 'TRY'));
    }
  }, [detail?.load.id, detail?.load.currency]);

  const detailLoadCurrency: AppCurrency = normalizeCurrency(detail?.load.currency, 'TRY');
  const numericOfferPrice = Number(offerPrice);
  const offerCrossPreview =
    detail && offerCurrency !== detailLoadCurrency && Number.isFinite(numericOfferPrice) && numericOfferPrice > 0
      ? convertCurrencyAmount(numericOfferPrice, offerCurrency, detailLoadCurrency, eurToTry)
      : null;

  const detailAuctionRemainingMs = useAuctionRemainingMs(detail?.load.auctionEndsAt);
  const isDetailAuctionExpired =
    detail?.load.status === 'open' &&
    detailAuctionRemainingMs !== null &&
    detailAuctionRemainingMs <= 0;

  const handleCreateLoad = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const metaParts: string[] = [];
      if (loadModes.length > 0) {
        const labels = loadModes.map((m) =>
          m === 'komple' ? 'Komple Araç' : 'Parsiyel'
        );
        metaParts.push(`Taşıma Tipi: ${labels.join(', ')}`);
      }
      if (palletCount.trim()) {
        metaParts.push(`Palet Sayısı: ${palletCount.trim()}`);
      }
      if (lengthCm.trim() || widthCm.trim() || heightCm.trim()) {
        const dims = [
          lengthCm.trim() ? `${lengthCm.trim()}` : '-',
          widthCm.trim() ? `${widthCm.trim()}` : '-',
          heightCm.trim() ? `${heightCm.trim()}` : '-',
        ].join(' × ');
        metaParts.push(`Yük Ölçüleri: ${dims} cm`);
      }

      const trimmedDesc = description.trim();
      const combinedDescription =
        metaParts.length > 0
          ? trimmedDesc
            ? `${metaParts.join(' · ')}\n${trimmedDesc}`
            : metaParts.join(' · ')
          : trimmedDesc;

      const resolvedDurationMinutes =
        auctionDurationPreset === 'custom'
          ? Math.min(10080, Math.max(5, Number(customAuctionMinutes) || 30))
          : Number(auctionDurationPreset);

      const created = await apiFetch<{ id: string; requestCode?: string }>('/api/loads', {
        method: 'POST',
        body: JSON.stringify({
          title,
          cargoType: cargoType.trim() || null,
          targetDate: targetDate.trim() || null,
          vehicleType,
          pickupAddress,
          deliveryAddress,
          pickupLat: pickupLocation?.lat ?? null,
          pickupLng: pickupLocation?.lng ?? null,
          deliveryLat: deliveryLocation?.lat ?? null,
          deliveryLng: deliveryLocation?.lng ?? null,
          auctionDurationMinutes: resolvedDurationMinutes,
          paymentMethod,
          paymentTerm,
          currency: activeCurrency,
          budgetAmount: budgetAmount && Number(budgetAmount) > 0 ? Number(budgetAmount) : null,
          weightKg: weightKg ? Number(weightKg) : null,
          lengthCm: lengthCm ? Number(lengthCm) : null,
          widthCm: widthCm ? Number(widthCm) : null,
          heightCm: heightCm ? Number(heightCm) : null,
          description: combinedDescription,
        }),
      });
      toast.success(
        created?.requestCode
          ? t(
              `Yük ilanı oluşturuldu (Talep ID: ${created.requestCode}).`,
              `Load request published (Request ID: ${created.requestCode}).`
            )
          : t('Yük ilanı oluşturuldu.', 'Load request published.')
      );
      qc.invalidateQueries({ queryKey: ['loads'] });
      navigate('/talepler');
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : t('İlan oluşturulamadı.', 'Could not create load request.')
      );
    } finally {
      setCreating(false);
    }
  };

  const handleSubmitOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setSubmittingOffer(true);
    try {
      const res = await apiFetch<{
        id: string;
        auctionExtended?: boolean;
        extensionMessage?: string | null;
      }>(`/api/loads/${selectedId}/offers`, {
        method: 'POST',
        body: JSON.stringify({
          price: Number(offerPrice),
          currency: offerCurrency,
          estimatedDelivery: offerDelivery.trim() || null,
          message: offerMessage,
        }),
      });
      if (res?.auctionExtended) {
        toast.info(
          res.extensionMessage ||
            t('Yeni teklif geldi, süre 1 dakika uzatıldı', 'New lowest bid received, auction extended by 1 minute')
        );
      } else {
        toast.success(t('Teklifiniz gönderildi ve sıranız güncellendi.', 'Your bid has been submitted and your rank updated.'));
      }
      setOfferPrice('');
      setOfferDelivery('');
      setOfferMessage('');
      qc.invalidateQueries({ queryKey: ['load-detail', selectedId] });
      qc.invalidateQueries({ queryKey: ['loads'] });
      qc.invalidateQueries({ queryKey: ['my-offers'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Teklif gönderilemedi.', 'Failed to send offer.')
      );
    } finally {
      setSubmittingOffer(false);
    }
  };

  const handleRenewStandingBid = async (offerId: string, currentPrice: number | null) => {
    const nextAmount = Number(renewPrice);
    if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
      toast.error(t('Geçerli bir yeni teklif tutarı girin.', 'Enter a valid new bid amount.'));
      return;
    }
    if (currentPrice !== null && nextAmount >= currentPrice) {
      toast.error(
        t(
          'Ters ihalede teklif yenilemek için mevcut teklifinizden daha düşük bir tutar girin.',
          'Enter a lower amount than your current bid to improve your rank.'
        )
      );
      return;
    }
    setRenewing(true);
    try {
      const res = await apiFetch<{
        ok?: boolean;
        auctionExtended?: boolean;
        extensionMessage?: string | null;
      }>(`/api/offers/${offerId}/counter`, {
        method: 'PATCH',
        body: JSON.stringify({
          counterPrice: nextAmount,
          currency: detail?.myStanding?.myCurrency ?? detailLoadCurrency,
        }),
      });
      if (res?.auctionExtended) {
        toast.info(
          res.extensionMessage ||
            t('Yeni teklif geldi, süre 1 dakika uzatıldı', 'New lowest bid received, auction extended by 1 minute')
        );
      } else {
        toast.success(
          t(
            'Teklifiniz düşürüldü ve ihale sıranız canlı olarak güncellendi.',
            'Your bid was lowered and your auction rank updated live.'
          )
        );
      }
      setRenewPrice('');
      qc.invalidateQueries({ queryKey: ['load-detail', selectedId] });
      qc.invalidateQueries({ queryKey: ['loads'] });
      qc.invalidateQueries({ queryKey: ['my-offers'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Teklif güncellenemedi.', 'Could not renew bid.')
      );
    } finally {
      setRenewing(false);
    }
  };

  const handleOfferDecision = async (offerId: string, status: 'accepted' | 'rejected') => {
    try {
      const result = await apiFetch<{
        ok?: boolean;
        requestId?: string;
        tripCode?: string | null;
        contractId?: string | null;
      }>(
        `/api/offers/${offerId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        }
      );
      toast.success(
        status === 'accepted'
          ? result?.tripCode
            ? `Teklif onaylandı (Trip_ID: ${result.tripCode}). Emanet (Escrow) ödeme sayfasına yönlendiriliyorsunuz.`
            : 'Teklif onaylandı. Emanet (Escrow) ödeme sayfasına yönlendiriliyorsunuz.'
          : t('Teklif reddedildi.', 'Offer rejected.')
      );
      await qc.invalidateQueries({ queryKey: ['load-detail', selectedId] });
      qc.invalidateQueries({ queryKey: ['loads'] });
      qc.invalidateQueries({ queryKey: ['contracts'] });
      const targetLoadId = result?.requestId || selectedId;
      if (status === 'accepted' && targetLoadId) {
        navigate(`/odeme/${encodeURIComponent(targetLoadId)}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('İşlem başarısız.', 'Action failed.'));
    }
  };

  const handleApproveDetailContract = async (contractId: string) => {
    setSigningContract(true);
    try {
      const clientIp = await resolveClientAuditIp();
      const res = await apiFetch<{
        ok?: boolean;
        finalized?: boolean;
        pdfFileName?: string | null;
      }>(`/api/contracts/${contractId}/sign`, {
        method: 'POST',
        body: JSON.stringify({ acceptedTerms: true, clientIp }),
      });
      if (res?.finalized) {
        toast.success(
          `Sözleşme kesinleşti ve "${res.pdfFileName || 'Hizmet_Sozlesmesi.pdf'}" olarak İhale Dosyasına kaydedildi.`
        );
      } else {
        toast.success(
          'Dijital onayınız kaydedildi. Durum: Karşı Tarafın Onayı Bekleniyor.'
        );
      }
      await qc.invalidateQueries({ queryKey: ['load-detail', selectedId] });
      qc.invalidateQueries({ queryKey: ['contracts'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sözleşme onayı kaydedilemedi.');
    } finally {
      setSigningContract(false);
    }
  };

  const handleCounterOffer = async (offerId: string) => {
    const val = Number(counterOfferMap[offerId]);
    if (!val || val <= 0) {
      toast.error(t('Geçerli bir karşı teklif tutarı girin.', 'Enter a valid counter-offer amount.'));
      return;
    }
    try {
      const targetOffer = detail?.offers.find((item) => item.id === offerId);
      await apiFetch(`/api/offers/${offerId}/counter`, {
        method: 'PATCH',
        body: JSON.stringify({
          counterPrice: val,
          currency: targetOffer?.currency ?? detailLoadCurrency,
        }),
      });
      toast.success(t('Karşı teklif iletildi.', 'Counter-offer sent.'));
      setCounterOfferMap((prev) => ({ ...prev, [offerId]: '' }));
      qc.invalidateQueries({ queryKey: ['load-detail', selectedId] });
      qc.invalidateQueries({ queryKey: ['loads'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Karşı teklif gönderilemedi.', 'Failed to send counter-offer.')
      );
    }
  };

  const handleStatusChange = async (loadId: string, status: string) => {
    try {
      await apiFetch(`/api/loads/${loadId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success(
        status === 'completed'
          ? t(
              'Teslimat tamamlandı ve otomatik fatura kesildi.',
              'Delivery completed and automatic invoice issued.'
            )
          : t('İlan durumu güncellendi.', 'Load status updated.')
      );
      qc.invalidateQueries({ queryKey: ['load-detail', loadId] });
      qc.invalidateQueries({ queryKey: ['loads'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Durum güncellenemedi.', 'Could not update status.')
      );
    }
  };

  const handleSendMessage = async (
    e?: React.FormEvent,
    customContent?: string,
    kind: 'message' | 'approval_request' | 'status_card' = 'message'
  ) => {
    e?.preventDefault();
    const content = customContent ?? chatText;
    if (!selectedId || !content.trim()) return;
    try {
      await apiFetch(`/api/loads/${selectedId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content, kind }),
      });
      if (!customContent) setChatText('');
      qc.invalidateQueries({ queryKey: ['load-detail', selectedId] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Mesaj gönderilemedi.', 'Could not send message.')
      );
    }
  };

  if (mode === 'create') {
    return (
      <div className="container mx-auto max-w-3xl px-4 py-8">
        <Card>
          <CardHeader>
            <h1 className="text-xl font-semibold leading-none tracking-tight">
              {t('Yeni Yük İlanı Oluştur', 'Create New Load Request')}
            </h1>
            <CardDescription>
              {t(
                'Taşınmasını istediğiniz yükün detaylarını ve güzergâhını girin.',
                'Enter your cargo specifications and route details.'
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateLoad} className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="load-title">{t('İlan Başlığı *', 'Load Title *')}</Label>
                <Input
                  id="load-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t(
                    'ör. İstanbul → Ankara 12 Palet Kuru Yük',
                    'e.g. Istanbul → Ankara 12 Pallets Dry Freight'
                  )}
                />
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="load-cargo-type">{t('Yük Tipi', 'Cargo Type')}</Label>
                  <Input
                    id="load-cargo-type"
                    value={cargoType}
                    onChange={(e) => setCargoType(e.target.value)}
                    placeholder={t(
                      'ör. Paletli Kuru Gıda / Tekstil / Soğuk Zincir',
                      'e.g. Palletized Dry Goods / Cold Chain'
                    )}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="load-target-date">{t('Hedef Teslim Tarihi', 'Target Delivery Date')}</Label>
                  <Input
                    id="load-target-date"
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-12 items-end">
                <div className="space-y-1.5 md:col-span-4">
                  <Label htmlFor="load-vehicle">{t('Araç Tipi *', 'Vehicle Type *')}</Label>
                  <select
                    id="load-vehicle"
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    {LOAD_VEHICLE_TYPES.map((v) => (
                      <option key={v.value} value={v.value}>
                        {lang === 'en' ? v.labelEn : v.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5 md:col-span-3">
                  <Label htmlFor="load-weight">{t('Ağırlık (kg)', 'Weight (kg)')}</Label>
                  <Input
                    id="load-weight"
                    type="number"
                    min="0"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    placeholder={t('ör. 4500', 'e.g. 4500')}
                  />
                </div>

                <div className="space-y-1.5 md:col-span-5">
                  <Label>{t('Yükleme Tipi (Çoklu Seçim)', 'Load Type (Multi-select)')}</Label>
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label={t('Yükleme Tipi', 'Load Type')}>
                    {(
                      [
                        { key: 'komple', label: t('Komple Araç', 'Full Truckload') },
                        { key: 'parsiyel', label: t('Parsiyel', 'Partial') },
                      ] as const
                    ).map((opt) => {
                      const active = loadModes.includes(opt.key);
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleLoadMode(opt.key)}
                          className={`flex h-9 items-center justify-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                              : 'border-input bg-background text-foreground hover:bg-muted'
                          }`}
                        >
                          {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="load-pickup">{t('Alım Adresi *', 'Pickup Address *')}</Label>
                  <AddressAutocompleteInput
                    id="load-pickup"
                    required
                    value={pickupAddress}
                    onChange={handlePickupAddressChange}
                    onSelectLocation={handlePickupLocationChange}
                    pinVariant="pickup"
                    isPinned={Boolean(pickupLocation)}
                    placeholder={t('İl / İlçe / Mahalle / Depo yazın...', 'Type city / district / warehouse...')}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="load-delivery">{t('Teslimat Adresi *', 'Delivery Address *')}</Label>
                  <AddressAutocompleteInput
                    id="load-delivery"
                    required
                    value={deliveryAddress}
                    onChange={handleDeliveryAddressChange}
                    onSelectLocation={handleDeliveryLocationChange}
                    pinVariant="delivery"
                    isPinned={Boolean(deliveryLocation)}
                    placeholder={t('İl / İlçe / Mahalle / Adres yazın...', 'Type city / district / address...')}
                  />
                </div>
              </div>

              <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-4">
                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="load-pallets" className="text-xs">
                      {t('Palet Sayısı', 'Pallet Count')}
                    </Label>
                    <Input
                      id="load-pallets"
                      type="number"
                      min="0"
                      value={palletCount}
                      onChange={(e) => setPalletCount(e.target.value)}
                      placeholder={t('ör. 12', 'e.g. 12')}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="load-length" className="text-xs">
                      {t('Uzunluk (cm)', 'Length (cm)')}
                    </Label>
                    <Input
                      id="load-length"
                      type="number"
                      min="0"
                      value={lengthCm}
                      onChange={(e) => setLengthCm(e.target.value)}
                      placeholder={t('ör. 120', 'e.g. 120')}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="load-width" className="text-xs">
                      {t('Genişlik (cm)', 'Width (cm)')}
                    </Label>
                    <Input
                      id="load-width"
                      type="number"
                      min="0"
                      value={widthCm}
                      onChange={(e) => setWidthCm(e.target.value)}
                      placeholder={t('ör. 80', 'e.g. 80')}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="load-height" className="text-xs">
                      {t('Yükseklik (cm)', 'Height (cm)')}
                    </Label>
                    <Input
                      id="load-height"
                      type="number"
                      min="0"
                      value={heightCm}
                      onChange={(e) => setHeightCm(e.target.value)}
                      placeholder={t('ör. 150', 'e.g. 150')}
                    />
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="load-budget">
                      {t(
                        `Hedef Bütçe (${activeCurrencySymbol} — Opsiyonel)`,
                        `Target Budget (${activeCurrencySymbol} — Optional)`
                      )}
                    </Label>
                    <div className="relative">
                      <Input
                        id="load-budget"
                        type="number"
                        min="0"
                        step="any"
                        value={budgetAmount}
                        onChange={(e) => setBudgetAmount(e.target.value)}
                        placeholder={activeCurrency === 'EUR' ? 'e.g. 1250' : 'ör. 25000'}
                        className="pr-14"
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                        {activeCurrency} ({activeCurrencySymbol})
                      </span>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="load-desc">{t('Açıklama', 'Description')}</Label>
                    <Textarea
                      id="load-desc"
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={t(
                        'Palet sayısı, yük ölçüleri, yükleme saati, paketleme veya ek gereksinimler',
                        'Pallet count, cargo dimensions, loading window, packaging, or special instructions'
                      )}
                    />
                  </div>
                </div>

                {/* Reverse Auction Duration Picker */}
                <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-indigo-600" />
                      {t('Ters İhale Süresi', 'Reverse Auction Duration')}
                    </Label>
                    <span className="text-[11px] font-medium text-indigo-700">
                      {t(
                        `Anti-Sniping (+60sn) & Min. %2/${formatCurrencyWhole(50, activeCurrency)} İndirim Aktif`,
                        `Anti-Sniping (+60s) & Min. 2%/${formatCurrencyWhole(50, activeCurrency)} Step Active`
                      )}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { key: '15', label: t('15 Dakika', '15 Minutes') },
                        { key: '30', label: t('30 Dakika', '30 Minutes') },
                        { key: '60', label: t('1 Saat', '1 Hour') },
                        { key: 'custom', label: t('Özel Süre', 'Custom') },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setAuctionDurationPreset(opt.key)}
                        className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                          auctionDurationPreset === opt.key
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {auctionDurationPreset === 'custom' && (
                    <div className="flex items-center gap-2 pt-1">
                      <Input
                        type="number"
                        min={5}
                        max={10080}
                        value={customAuctionMinutes}
                        onChange={(e) => setCustomAuctionMinutes(e.target.value)}
                        className="h-9 max-w-[160px] bg-white text-xs"
                        placeholder="120"
                      />
                      <span className="text-xs text-muted-foreground">
                        {t('dakika (5 dk – 7 gün arası)', 'minutes (5 min – 7 days)')}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <PaymentPreferenceSelector
                paymentMethod={paymentMethod}
                paymentTerm={paymentTerm}
                isCorporateVerified={isCorporateVerified}
                onChange={(next) => {
                  setPaymentMethod(next.paymentMethod);
                  setPaymentTerm(next.paymentTerm);
                }}
              />

              <div className="space-y-2">
                <Label>{t('Teslimat Adresi Haritası (Google Maps)', 'Delivery Address Map (Google Maps)')}</Label>
                <DeliveryGoogleMap
                  address={deliveryAddress}
                  pickupAddress={pickupAddress}
                  pickupLocation={pickupLocation}
                  deliveryLocation={deliveryLocation}
                  interactive
                  heightClass="h-[320px]"
                  title={t('Teslimat Adresi', 'Delivery Address')}
                  onLocationChange={handleDeliveryLocationChange}
                  onPickupLocationChange={handlePickupLocationChange}
                  onAddressSelect={setDeliveryAddress}
                />
              </div>

              <Button type="submit" variant="hero" disabled={creating}>
                {creating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> {t('Yayınlanıyor...', 'Publishing...')}
                  </>
                ) : (
                  <>
                    <PlusCircle className="h-4 w-4" /> {t('İlanı Yayınla', 'Publish Load')}
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {isCustomer ? t('Taleplerim', 'My Load Requests') : t('Yük Talepleri', 'Load Requests')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isCustomer
              ? t(
                  'Yalnızca kendi oluşturduğunuz yük taleplerini görüntüleyin, en ucuzdan pahalıya sıralanan teklifleri karşılaştırın ve sevkiyatları takip edin.',
                  'View your own load requests, compare bids sorted lowest-first, and track shipments.'
                )
              : isCompanyDriver
              ? t(
                  'Yük taleplerini ve güzergâh detaylarını görüntüleyin; teklif ve sözleşme işlemleri bağlı olduğunuz lojistik şirketi tarafından yürütülür.',
                  'View load requests and route details; bidding and contracts are managed by your logistics company.'
                )
              : t(
                  'Açık ihalelere teklif verin, canlı ihale sıranızı gizli olarak takip edin ve teklif yenileyerek 1. sıraya yükselin.',
                  'Bid on open tenders, track your live auction rank privately, and lower your bid to climb to #1.'
                )}
          </p>
        </div>

        {(isCustomer || dbUser?.role === 'admin') && (
          <Button variant="hero" size="sm" onClick={() => navigate('/yeni-ilan')}>
            <PlusCircle className="h-4 w-4" /> {t('Yeni İlan', 'New Load')}
          </Button>
        )}
      </div>

      <div className="grid gap-3 md:grid-cols-12 items-center">
        <div className="relative md:col-span-4">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('Başlık, şehir, Talep ID veya Trip_ID ara...', 'Search title, city, Request ID, or Trip_ID...')}
            className="pl-9"
          />
        </div>
        <div className="md:col-span-3">
          <select
            value={vehicleFilter}
            onChange={(e) => setVehicleFilter(e.target.value)}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">{t('Tüm Araç Tipleri', 'All Vehicle Types')}</option>
            {LOAD_VEHICLE_TYPES.map((v) => (
              <option key={v.value} value={v.value}>
                {lang === 'en' ? v.labelEn : v.label}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-5 flex flex-wrap items-center rounded-lg bg-muted p-1 text-xs">
          {(
            isCustomer
              ? ([
                  { key: 'all', label: t('Tümü', 'All') },
                  { key: 'open', label: t('Açık & Taşımada', 'Open & Active') },
                  { key: 'active', label: t('Aktif Taşıma', 'In Transit') },
                  { key: 'completed', label: t('Tamamlanan', 'Completed') },
                ] as const)
              : ([
                  { key: 'all', label: t('Tümü', 'All') },
                  { key: 'open', label: t('Vitrin İhaleleri', 'Showcase') },
                  { key: 'active', label: t('Aktif Taşıma', 'In Transit') },
                  { key: 'completed', label: t('Tamamlanan', 'Completed') },
                  { key: 'mine', label: t('Benim İşlerim', 'My Jobs') },
                ] as const)
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => handleSelectScope(tab.key)}
              className={`rounded-md px-2.5 py-1.5 font-medium whitespace-nowrap transition-colors ${
                scope === tab.key
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-3">
          {isLoading ? (
            <div className="text-sm text-muted-foreground">{t('Yükleniyor...', 'Loading...')}</div>
          ) : loads.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                {t(
                  'Seçilen filtrelere uygun yük ilanı bulunamadı.',
                  'No load requests match your active filters.'
                )}
              </CardContent>
            </Card>
          ) : (
            loads.map((item) => (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedId(item.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedId(item.id);
                  }
                }}
                className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                  selectedId === item.id
                    ? 'border-primary bg-primary/5'
                    : 'border-border bg-card hover:bg-muted/40'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        {vehicleLabel(item.vehicleType, lang)} · {statusLabel(item.status, lang)}
                      </span>
                      <span className="tabular-nums">
                        {item.offerCount} {t('teklif', 'bids')}
                        {item.lowestOffer
                          ? ` · ${t('En düşük', 'Lowest')} ${formatCurrency(
                              item.lowestOffer,
                              normalizeCurrency(item.currency, 'TRY')
                            )}`
                          : ''}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {item.requestCode && (
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground">
                          {t('Talep ID', 'Request ID')}: {item.requestCode}
                        </span>
                      )}
                      {item.tripCode && (
                        <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                          Trip_ID: {item.tripCode}
                        </span>
                      )}
                      <AuctionCountdownBadge
                        auctionEndsAt={item.auctionEndsAt}
                        status={item.status}
                        auctionExtendedCount={item.auctionExtendedCount}
                        lang={lang === 'en' ? 'en' : 'tr'}
                        compact
                      />
                      <span
                        className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getPaymentBadgeClasses(
                          item.paymentMethod,
                          item.paymentTerm
                        )}`}
                      >
                        {getPaymentBadgeLabel(
                          item.paymentMethod,
                          item.paymentTerm,
                          lang === 'en' ? 'en' : 'tr'
                        )}
                      </span>
                    </div>
                    <div className="mt-1 font-semibold text-foreground">{item.title}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {item.pickupAddress} → {item.deliveryAddress}
                    </div>
                    {(item.cargoType || item.targetDate) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        {item.cargoType && (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-foreground">
                            {item.cargoType}
                          </span>
                        )}
                        {item.targetDate && (
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Calendar className="h-3 w-3" />
                            {item.targetDate}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 flex flex-col items-end gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 gap-1.5 px-2.5 text-xs whitespace-nowrap"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMapModalLoad(item);
                      }}
                    >
                      <MapPin className="h-3.5 w-3.5 text-primary" />
                      {t('Teslim Adresini Haritada gör', 'View Delivery Address on Map')}
                    </Button>
                    {canBidRole && item.customerId !== dbUser?.id && (
                      <Button
                        type="button"
                        size="sm"
                        variant={item.status === 'open' ? 'default' : 'secondary'}
                        disabled={item.status !== 'open'}
                        className="h-8 px-3 text-xs whitespace-nowrap disabled:opacity-55"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (item.status !== 'open') return;
                          setSelectedId(item.id);
                          setTimeout(() => {
                            offerInputRef.current?.focus();
                          }, 120);
                        }}
                      >
                        {t('Teklif Ver', 'Place Bid')}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="lg:col-span-7">
          {!selectedId ? (
            <Card>
              <CardContent className="py-16 text-center text-sm text-muted-foreground">
                <Package className="mx-auto mb-2 h-8 w-8 text-muted-foreground/50" />
                {t(
                  'Detayları, teklif sıralamasını ve pazarlık ekranını görmek için soldan bir ilan seçin.',
                  'Select a load request on the left to view bid rankings, negotiation, and tracking.'
                )}
              </CardContent>
            </Card>
          ) : detailLoading || !detail ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                {t('Detaylar yükleniyor...', 'Loading details...')}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs text-muted-foreground">
                      {vehicleLabel(detail.load.vehicleType, lang)} ·{' '}
                      {statusLabel(detail.load.status, lang)} · {t('Sahibi', 'Owner')}:{' '}
                      {detail.load.customerName}
                    </div>
                    {(detail.load.requestCode || detail.load.tripCode || detail.assignment?.tripCode || detail.load.auctionEndsAt) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {detail.load.requestCode && (
                          <span className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] font-medium text-foreground">
                            {t('Talep ID', 'Request ID')}: {detail.load.requestCode}
                          </span>
                        )}
                        {(detail.assignment?.tripCode || detail.load.tripCode) && (
                          <span className="rounded bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary">
                            Trip_ID: {detail.assignment?.tripCode || detail.load.tripCode}
                          </span>
                        )}
                        <AuctionCountdownBadge
                          auctionEndsAt={detail.load.auctionEndsAt}
                          status={detail.load.status}
                          auctionExtendedCount={detail.load.auctionExtendedCount}
                          lastExtensionAt={detail.load.lastExtensionAt}
                          lang={lang === 'en' ? 'en' : 'tr'}
                        />
                        <span
                          className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold ${getPaymentBadgeClasses(
                            detail.load.paymentMethod,
                            detail.load.paymentTerm
                          )}`}
                        >
                          {getPaymentBadgeLabel(
                            detail.load.paymentMethod,
                            detail.load.paymentTerm,
                            lang === 'en' ? 'en' : 'tr'
                          )}
                        </span>
                      </div>
                    )}
                    <CardTitle>{detail.load.title}</CardTitle>
                    <CardDescription className="space-y-1">
                      <div>
                        {detail.load.pickupAddress} → {detail.load.deliveryAddress}
                        {detail.load.weightKg ? ` (${detail.load.weightKg} kg)` : ''}
                      </div>
                      {(detail.load.cargoType || detail.load.targetDate) && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                          {detail.load.cargoType && (
                            <span className="rounded bg-muted px-2 py-0.5 text-foreground">
                              {t('Yük Tipi', 'Cargo Type')}: {detail.load.cargoType}
                            </span>
                          )}
                          {detail.load.targetDate && (
                            <span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-foreground tabular-nums">
                              <Calendar className="h-3 w-3 text-primary" />
                              {t('Hedef Tarih', 'Target Date')}: {detail.load.targetDate}
                            </span>
                          )}
                        </div>
                      )}
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1.5 text-xs shrink-0"
                    onClick={() => setMapModalLoad(detail.load)}
                  >
                    <MapPin className="h-3.5 w-3.5 text-primary" />
                    {t('Teslim Adresini Haritada gör', 'View Delivery Address on Map')}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-6">
                {detail.load.status === 'open' && (detail.load.auctionExtendedCount ?? 0) > 0 && (
                  <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                    <Zap className="h-4 w-4 text-amber-600 shrink-0" />
                    <span>
                      {t(
                        `Yeni teklif geldi, süre 1 dakika uzatıldı (Toplam +${detail.load.auctionExtendedCount} dk anti-sniping uzatması).`,
                        `New lowest bid received, auction extended by 1 minute (Total +${detail.load.auctionExtendedCount}m anti-sniping extension).`
                      )}
                    </span>
                  </div>
                )}

                {detail.load.description && (
                  <p className="whitespace-pre-line text-sm text-muted-foreground">
                    {detail.load.description}
                  </p>
                )}

                {detail.load.assignedCarrierId && (
                  <div className="rounded-lg border bg-muted/20 p-4 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-semibold text-sm text-foreground">
                        <Truck className="h-4 w-4 text-primary" />{' '}
                        {t('İş Emri / Sefer & Filo Kartı', 'Work Order / Trip & Fleet Card')}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {detail.load.requestCode && (
                          <span className="rounded bg-background border px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground">
                            {t('Talep ID', 'Req ID')}: {detail.load.requestCode}
                          </span>
                        )}
                        {(detail.assignment?.tripCode || detail.load.tripCode) && (
                          <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                            Trip_ID: {detail.assignment?.tripCode || detail.load.tripCode}
                          </span>
                        )}
                      </div>
                    </div>
                    <div>
                      {t('Taşıyıcı', 'Carrier')}:{' '}
                      <span className="font-medium">
                        {detail.load.carrierCompany || detail.load.carrierName}
                      </span>
                      {detail.load.carrierPhone ? ` · ${detail.load.carrierPhone}` : ''}
                    </div>
                    {detail.assignment && (
                      <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1">
                        {(detail.assignment.vehiclePlate || detail.assignment.vehicleCode) && (
                          <span>
                            {t('Araç', 'Vehicle')}:{' '}
                            {detail.assignment.vehicleCode && (
                              <span className="font-mono font-medium text-foreground mr-1">
                                [{detail.assignment.vehicleCode}]
                              </span>
                            )}
                            {detail.assignment.vehiclePlate || '-'}{' '}
                            {detail.assignment.vehicleModel ? `(${detail.assignment.vehicleModel})` : ''}
                          </span>
                        )}
                        {(detail.assignment.driverName || detail.assignment.driverCode) && (
                          <span>
                            · {t('Sürücü', 'Driver')}:{' '}
                            {detail.assignment.driverCode && (
                              <span className="font-mono font-medium text-foreground mr-1">
                                [{detail.assignment.driverCode}]
                              </span>
                            )}
                            {detail.assignment.driverName || '-'}{' '}
                            {detail.assignment.driverPhone || ''}
                          </span>
                        )}
                      </div>
                    )}
                    {isCompany &&
                      detail.load.assignedCarrierId === dbUser?.id &&
                      detail.load.status === 'assigned' &&
                      !detail.assignment?.driverName && (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/5 p-3">
                          <div className="space-y-0.5">
                            <div className="font-semibold text-foreground">
                              {t('Araç ve Sürücü Ata', 'Assign Vehicle & Driver')}
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                              {t(
                                'İhaleyi kazandınız. Filom panelinden araç ve sürücü eşleştirerek görevi sürücü ekranına düşürün.',
                                'You won this auction. Pair a fleet vehicle and driver to dispatch the trip to the driver screen.'
                              )}
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            className="whitespace-nowrap shrink-0"
                            onClick={() => navigate('/tasiyici')}
                          >
                            <Truck className="h-3.5 w-3.5" />
                            {t('Araç ve Sürücü Ata', 'Assign Vehicle & Driver')}
                          </Button>
                        </div>
                      )}
                  </div>
                )}

                {detail.liveLocation && (
                  <MapTracker
                    markers={[
                      {
                        lat: detail.liveLocation.latitude,
                        lng: detail.liveLocation.longitude,
                        label: detail.load.carrierName || t('Taşıyıcı', 'Carrier'),
                      },
                    ]}
                    className="h-[220px] w-full rounded-lg border border-border"
                  />
                )}

                {detail.load.status !== 'open' && detail.load.status !== 'cancelled' && (
                  <div id="pin-verification">
                    <DualPinVerificationCard
                      load={detail.load}
                      settlement={detail.settlement}
                      isCustomerOrAdmin={
                        dbUser?.role === 'admin' || detail.load.customerId === dbUser?.id
                      }
                      isAssignedCarrierOrDriver={
                        dbUser?.role === 'admin' ||
                        detail.load.assignedCarrierId === dbUser?.id ||
                        detail.load.assignedDriverUserId === dbUser?.id
                      }
                      lang={lang === 'en' ? 'en' : 'tr'}
                      onVerified={(msg) => {
                        toast.success(msg);
                        qc.invalidateQueries({ queryKey: ['load-detail', selectedId] });
                        qc.invalidateQueries({ queryKey: ['loads'] });
                      }}
                      onError={(msg) => toast.error(msg)}
                    />
                  </div>
                )}

                {(dbUser?.role === 'admin' ||
                  detail.load.customerId === dbUser?.id ||
                  detail.load.assignedCarrierId === dbUser?.id) &&
                  detail.load.status !== 'open' && (
                    <div className="flex flex-wrap items-center gap-2 border-t pt-4">
                      <span className="text-xs font-medium text-muted-foreground">
                        {t('Durum Güncelle:', 'Update Status:')}
                      </span>
                      {(['assigned', 'in_transit', 'delivered', 'completed', 'cancelled'] as const).map((st) => (
                        <Button
                          key={st}
                          size="sm"
                          variant={detail.load.status === st ? 'default' : 'outline'}
                          onClick={() => handleStatusChange(detail.load.id, st)}
                        >
                          {statusLabel(st, lang)}
                        </Button>
                      ))}
                    </div>
                  )}

                {canBidRole && detail.load.customerId !== dbUser?.id && (
                  detail.load.status === 'open' ? (
                    isDetailAuctionExpired ? (
                      <div className="flex items-center gap-3 rounded-xl border border-slate-300 bg-slate-100 p-4 text-xs text-slate-700">
                        <Lock className="h-5 w-5 text-slate-600 shrink-0" />
                        <div>
                          <div className="font-bold text-slate-900">
                            {t('İhale Süresi Doldu — Teklif Girişi Kilitli', 'Auction Expired — Bidding Locked')}
                          </div>
                          <p className="text-slate-600 mt-0.5">
                            {t(
                              'Geri sayım tamamlandığı için yeni teklif veya fiyat yenileme yapılamaz. Müşteri mevcut en iyi teklifi onaylayacaktır.',
                              'Countdown has finished; new bids and bid renewals are locked while the customer selects the winner.'
                            )}
                          </p>
                        </div>
                      </div>
                    ) : (
                    <div className="space-y-3">
                      {detail.carrierEligibility && !detail.carrierEligibility.eligible && (
                        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-1.5">
                          <div className="flex items-center gap-2 font-bold text-amber-950">
                            <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
                            {t('Teklif Yetki Kriteri Uyarısı', 'Carrier Eligibility Requirement')}
                          </div>
                          <p>{detail.carrierEligibility.reason}</p>
                          {detail.carrierEligibility.missingDocuments.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {detail.carrierEligibility.missingDocuments.map((docName) => (
                                <span
                                  key={docName}
                                  className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[11px] font-semibold text-amber-900"
                                >
                                  <AlertTriangle className="h-3 w-3" />
                                  {docName}
                                </span>
                              ))}
                            </div>
                          )}
                          {detail.carrierEligibility.bankInfoComplete === false &&
                            (detail.carrierEligibility.missingBankFields?.length ?? 0) > 0 && (
                              <div className="mt-2 rounded-lg border border-amber-300 bg-white/80 p-2.5 space-y-2">
                                <div className="font-semibold text-amber-950">
                                  Eksik Banka / IBAN Bilgileri (Teklif vermek için zorunlu):
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {detail.carrierEligibility.missingBankFields?.map((field) => (
                                    <span
                                      key={field}
                                      className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900"
                                    >
                                      {field}
                                    </span>
                                  ))}
                                </div>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs border-amber-400 text-amber-950 hover:bg-amber-100"
                                  onClick={() => navigate('/panel?profil=1')}
                                >
                                  Profilimden Banka &amp; IBAN Bilgilerini Tamamla
                                </Button>
                              </div>
                            )}
                        </div>
                      )}

                      {detail.minNextAllowedBid !== null && detail.minNextAllowedBid !== undefined && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-900">
                          <span className="font-semibold">
                            {t(
                              `Minimum İndirim Adımı: En az %2 veya ${formatCurrencyWhole(50, detailLoadCurrency)} (min. ${formatCurrencyWhole(detail.minDecrementStep ?? 50, detailLoadCurrency)} indirim)`,
                              `Minimum Decrement: At least 2% or ${formatCurrencyWhole(50, detailLoadCurrency)} (min. ${formatCurrencyWhole(detail.minDecrementStep ?? 50, detailLoadCurrency)} lower)`
                            )}
                          </span>
                          <span className="font-bold tabular-nums">
                            {t('Maks. Geçerli Teklif:', 'Max Valid Bid:')}{' '}
                            {formatCurrency(detail.minNextAllowedBid, detailLoadCurrency)}
                          </span>
                        </div>
                      )}

                      {detail.myStanding?.rank && detail.myStanding.myOfferId && (() => {
                        const myCur = normalizeCurrency(detail.myStanding.myCurrency, detailLoadCurrency);
                        const myBidDisplay =
                          detail.myStanding.myPrice !== null
                            ? formatBidAmountWithConversion(
                                detail.myStanding.myPrice,
                                myCur,
                                detail.myStanding.myConvertedAmount,
                                detailLoadCurrency
                              )
                            : null;
                        const maxRenewInMyCur =
                          detail.minNextAllowedBid !== null && detail.minNextAllowedBid !== undefined
                            ? myCur === detailLoadCurrency
                              ? detail.minNextAllowedBid
                              : Math.floor(
                                  convertCurrencyAmount(
                                    detail.minNextAllowedBid,
                                    detailLoadCurrency,
                                    myCur,
                                    eurToTry
                                  ).convertedAmount
                                )
                            : undefined;

                        return (
                          <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold tabular-nums ${getRankBadgeClasses(
                                    detail.myStanding.rank
                                  )}`}
                                >
                                  {detail.myStanding.rank}. {t('Sıra', 'Rank')}
                                </span>
                                <span className="text-sm font-semibold text-foreground">
                                  {t('Canlı İhale Sıranız', 'Your Live Auction Rank')}
                                </span>
                              </div>
                              {myBidDisplay && (
                                <span className="text-sm font-bold tabular-nums text-foreground">
                                  {myBidDisplay.combined}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {getLiveRankMessage(
                                detail.myStanding.rank,
                                detail.myStanding.totalBids,
                                detail.myStanding.myConvertedAmount ?? detail.myStanding.myPrice,
                                detail.myStanding.leaderAmount,
                                lang === 'en' ? 'en' : 'tr'
                              )}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <Input
                                type="number"
                                min="1"
                                step="any"
                                max={maxRenewInMyCur && maxRenewInMyCur > 0 ? maxRenewInMyCur : undefined}
                                className="h-8 max-w-[230px] text-xs tabular-nums"
                                value={renewPrice}
                                onChange={(e) => setRenewPrice(e.target.value)}
                                placeholder={
                                  maxRenewInMyCur && maxRenewInMyCur > 0
                                    ? t(
                                        `Maks. ${formatCurrencyWhole(maxRenewInMyCur, myCur)}`,
                                        `Max ${formatCurrencyWhole(maxRenewInMyCur, myCur)}`
                                      )
                                    : t(
                                        `Daha düşük fiyat (${getCurrencySymbol(myCur)})`,
                                        `Lower price (${getCurrencySymbol(myCur)})`
                                      )
                                }
                              />
                              <Button
                                type="button"
                                size="sm"
                                disabled={
                                  renewing ||
                                  Boolean(detail.carrierEligibility && !detail.carrierEligibility.eligible)
                                }
                                className="whitespace-nowrap shrink-0"
                                onClick={() =>
                                  handleRenewStandingBid(
                                    detail.myStanding!.myOfferId!,
                                    detail.myStanding!.myPrice
                                  )
                                }
                              >
                                <TrendingDown className="h-3.5 w-3.5" />
                                {t('Teklif Yenile', 'Lower Bid')}
                              </Button>
                            </div>
                          </div>
                        );
                      })()}

                      <form onSubmit={handleSubmitOffer} className="space-y-3 rounded-lg border p-4 bg-muted/20">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-sm font-semibold">
                            {detail.myStanding?.rank
                              ? t('Teklifi Güncelle / Yeniden Gönder', 'Update / Resubmit Bid')
                              : t('Teklif Ver', 'Submit a Bid')}
                          </div>
                          <div className="flex items-center gap-1 rounded-lg border border-border bg-background p-0.5 text-xs">
                            {(['TRY', 'EUR'] as const).map((cur) => (
                              <button
                                key={cur}
                                type="button"
                                onClick={() => setOfferCurrency(cur)}
                                className={`rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                                  offerCurrency === cur
                                    ? 'bg-primary text-primary-foreground shadow-xs'
                                    : 'text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                {cur === 'TRY' ? 'TRY (₺)' : 'EUR (€)'}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="grid gap-3 md:grid-cols-3">
                          {(() => {
                            const maxInOfferCur =
                              detail.minNextAllowedBid !== null && detail.minNextAllowedBid !== undefined
                                ? offerCurrency === detailLoadCurrency
                                  ? detail.minNextAllowedBid
                                  : Math.floor(
                                      convertCurrencyAmount(
                                        detail.minNextAllowedBid,
                                        detailLoadCurrency,
                                        offerCurrency,
                                        eurToTry
                                      ).convertedAmount
                                    )
                                : undefined;
                            return (
                              <Input
                                ref={offerInputRef}
                                type="number"
                                required
                                min="1"
                                step="any"
                                max={maxInOfferCur && maxInOfferCur > 0 ? maxInOfferCur : undefined}
                                value={offerPrice}
                                onChange={(e) => setOfferPrice(e.target.value)}
                                placeholder={
                                  maxInOfferCur && maxInOfferCur > 0
                                    ? t(
                                        `Fiyat (Maks. ${formatCurrencyWhole(maxInOfferCur, offerCurrency)})`,
                                        `Price (Max ${formatCurrencyWhole(maxInOfferCur, offerCurrency)})`
                                      )
                                    : t(
                                        `Fiyat (${offerCurrency} ${getCurrencySymbol(offerCurrency)})`,
                                        `Price (${offerCurrency} ${getCurrencySymbol(offerCurrency)})`
                                      )
                                }
                              />
                            );
                          })()}
                          <Input
                            value={offerDelivery}
                            onChange={(e) => setOfferDelivery(e.target.value)}
                            placeholder={t('Tahmini Teslim (ör. 18 saat)', 'Est. Delivery (e.g. 18h)')}
                          />
                          <Input
                            value={offerMessage}
                            onChange={(e) => setOfferMessage(e.target.value)}
                            placeholder={t(
                              'Not (ör. Yarın sabah yükleyebiliriz)',
                              'Note (e.g. Ready tomorrow morning)'
                            )}
                          />
                        </div>

                        {offerCrossPreview && (
                          <div className="rounded-lg border border-sky-300/80 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100">
                            {t(
                              `TCMB Güncel Kuru (1 € = ${formattedRate} ₺) üzerinden ilan para birimi karşılığı: ${formatCurrency(
                                offerCrossPreview.convertedAmount,
                                detailLoadCurrency
                              )}`,
                              `Equivalent in load currency via TCMB Rate (1 € = ${formattedRate} ₺): ${formatCurrency(
                                offerCrossPreview.convertedAmount,
                                detailLoadCurrency
                              )}`
                            )}
                          </div>
                        )}

                        <Button
                          type="submit"
                          size="sm"
                          disabled={
                            submittingOffer ||
                            Boolean(detail.carrierEligibility && !detail.carrierEligibility.eligible)
                          }
                          className="whitespace-nowrap"
                        >
                          {detail.myStanding?.rank
                            ? t('Teklif Yenile', 'Update Bid')
                            : t('Teklif Ver', 'Place Bid')}
                        </Button>
                      </form>
                    </div>
                    )
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/25 p-4">
                      <div className="space-y-0.5">
                        <div className="text-sm font-semibold text-foreground">
                          {statusLabel(detail.load.status, lang)}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {t(
                            'Bu ihale atandığı veya taşımaya döndüğü için yeni tekliflere kapalıdır.',
                            'This tender has been assigned or is in transit and is no longer accepting bids.'
                          )}
                        </p>
                      </div>
                      <Button type="button" size="sm" variant="secondary" disabled className="opacity-60">
                        {t('Teklif Ver', 'Place Bid')}
                      </Button>
                    </div>
                  )
                )}

                {!isCompanyDriver && (
                  <div className="space-y-2 border-t pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-semibold">
                        {t('Gelen Teklifler (En Düşükten Pahalıya)', 'Ranked Bids (Lowest First)')} ({detail.offers.length})
                      </div>
                      {detail.offers.length > 0 && (
                        <span className="text-[11px] text-muted-foreground">
                          {t('Eşit fiyatta erken teklif üst sırada yer alır', 'Ties favor earlier timestamp')}
                        </span>
                      )}
                    </div>
                    {detail.offers.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        {t('Henüz teklif verilmemiş.', 'No offers submitted yet.')}
                      </p>
                    ) : (
                    <div className="space-y-2">
                      {detail.offers.map((o) => {
                        const customerCountered =
                          o.counterPrice !== null && o.counterBy === detail.load.customerId;
                        const canAccept =
                          o.status === 'pending' &&
                          (dbUser?.role === 'admin' ||
                            (customerCountered
                              ? o.carrierId === dbUser?.id
                              : detail.load.customerId === dbUser?.id));
                        const canNegotiate =
                          o.status === 'pending' &&
                          detail.load.status === 'open' &&
                          (dbUser?.role === 'admin' ||
                            detail.load.customerId === dbUser?.id ||
                            o.carrierId === dbUser?.id);

                        return (
                          <div
                            key={o.id}
                            className={`space-y-2 rounded-lg border p-3 text-sm ${
                              o.isBestPrice
                                ? 'border-emerald-500/40 bg-emerald-500/[0.04]'
                                : 'border-border bg-card'
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                  <span
                                    className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${getRankBadgeClasses(
                                      o.rank
                                    )}`}
                                  >
                                    {o.rank}. {t('Sıra', 'Rank')}
                                  </span>
                                  {o.isBestPrice && (
                                    <span className="inline-flex items-center gap-1 rounded border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                                      <Award className="h-3 w-3" />
                                      {t('En İyi Fiyat', 'Best Price')}
                                    </span>
                                  )}
                                  <span className="text-muted-foreground">
                                    · {offerStatusLabel(o.status, lang)}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 font-semibold tabular-nums">
                                  {(() => {
                                    const bidFmt = formatBidAmountWithConversion(
                                      o.price,
                                      o.currency ?? detailLoadCurrency,
                                      o.convertedAmount,
                                      o.targetCurrency ?? detailLoadCurrency
                                    );
                                    return (
                                      <span className="text-base">
                                        {bidFmt.primary}
                                        {bidFmt.secondary && (
                                          <span className="ml-1.5 text-xs font-medium text-muted-foreground">
                                            (≈ {bidFmt.secondary})
                                          </span>
                                        )}
                                      </span>
                                    );
                                  })()}
                                  <span className="font-normal text-foreground">
                                    {o.carrierCompany || o.carrierName}
                                  </span>
                                  <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                                    {o.bidderRole === 'driver' ? (
                                      <>
                                        <User className="h-3 w-3" />
                                        {t('Bireysel Sürücü', 'Individual Driver')}
                                      </>
                                    ) : (
                                      <>
                                        <Building2 className="h-3 w-3" />
                                        {t('Lojistik Şirketi', 'Logistics Company')}
                                      </>
                                    )}
                                  </span>
                                  {typeof o.bidderRating === 'number' && (
                                    <span className="inline-flex items-center gap-0.5 text-xs font-medium text-amber-600 dark:text-amber-400 tabular-nums">
                                      <Star className="h-3 w-3 fill-current" />
                                      {o.bidderRating.toFixed(1)}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                  {(o.vehiclePlate || o.vehicleBrandModel) && (
                                    <span className="inline-flex items-center gap-1">
                                      <Truck className="h-3 w-3" />
                                      {[o.vehiclePlate, o.vehicleBrandModel].filter(Boolean).join(' · ')}
                                    </span>
                                  )}
                                  {o.estimatedDelivery && (
                                    <span className="inline-flex items-center gap-1">
                                      <Clock className="h-3 w-3" />
                                      {t('Tahmini Teslim', 'Est. Delivery')}: {o.estimatedDelivery}
                                    </span>
                                  )}
                                </div>
                                {o.counterPrice !== null && (
                                  <div className="text-xs font-medium text-primary tabular-nums">
                                    {t('Karşı Teklif', 'Counter-Offer')}:{' '}
                                    {formatCurrency(
                                      o.counterPrice,
                                      normalizeCurrency(o.currency, detailLoadCurrency)
                                    )}
                                  </div>
                                )}
                                {o.message && (
                                  <div className="text-xs text-muted-foreground">{o.message}</div>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {canAccept && (
                                  <Button
                                    size="sm"
                                    className="whitespace-nowrap"
                                    onClick={() => handleOfferDecision(o.id, 'accepted')}
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    {customerCountered
                                      ? t('Karşı Teklifi Onayla ve Öde', 'Approve Counter & Checkout')
                                      : t('Onayla ve Ödemeye Geç', 'Approve & Checkout')}
                                  </Button>
                                )}
                                {o.status === 'pending' &&
                                  (detail.load.customerId === dbUser?.id ||
                                    dbUser?.role === 'admin') && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="whitespace-nowrap"
                                      onClick={() => handleOfferDecision(o.id, 'rejected')}
                                    >
                                      <X className="h-3.5 w-3.5" /> {t('Reddet', 'Reject')}
                                    </Button>
                                  )}
                              </div>
                            </div>

                            {canNegotiate && (
                              <div className="flex items-center gap-2 border-t pt-2">
                                <Input
                                  type="number"
                                  min="1"
                                  step="any"
                                  className="h-8 text-xs tabular-nums"
                                  value={counterOfferMap[o.id] ?? ''}
                                  onChange={(e) =>
                                    setCounterOfferMap((prev) => ({
                                      ...prev,
                                      [o.id]: e.target.value,
                                    }))
                                  }
                                  placeholder={
                                    o.carrierId === dbUser?.id
                                      ? t(
                                          `Yeni düşük teklif (${getCurrencySymbol(o.currency ?? detailLoadCurrency)})`,
                                          `New lower bid (${getCurrencySymbol(o.currency ?? detailLoadCurrency)})`
                                        )
                                      : t(
                                          `Pazarlık / karşı teklif (${getCurrencySymbol(o.currency ?? detailLoadCurrency)})`,
                                          `Negotiate / counter-offer (${getCurrencySymbol(o.currency ?? detailLoadCurrency)})`
                                        )
                                  }
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="whitespace-nowrap shrink-0"
                                  onClick={() => handleCounterOffer(o.id)}
                                >
                                  {o.carrierId === dbUser?.id ? (
                                    <>
                                      <TrendingDown className="h-3.5 w-3.5" />{' '}
                                      {t('Teklif Yenile', 'Lower Bid')}
                                    </>
                                  ) : (
                                    <>
                                      <Handshake className="h-3.5 w-3.5" />{' '}
                                      {t('Pazarlık Yap', 'Counter')}
                                    </>
                                  )}
                                </Button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  </div>
                )}

                {/* Hizmet Sözleşmesi & İhale Dosyası (Belgeler) */}
                {detail.contract && !isCompanyDriver && (
                  <div className="space-y-3 border-t pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-sm font-semibold">
                        <FolderArchive className="h-4 w-4 text-primary" />
                        Hizmet Sözleşmesi ve İhale Dosyası
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          detail.contract.fullySignedAt
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : detail.contract.customerApprovedAt || detail.contract.carrierApprovedAt
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-primary'
                        }`}
                      >
                        {detail.contract.fullySignedAt ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <Clock className="h-3.5 w-3.5" />
                        )}
                        {getContractStatusLabelTr(
                          detail.contract.status,
                          Boolean(detail.contract.customerApprovedAt),
                          Boolean(detail.contract.carrierApprovedAt)
                        )}
                      </span>
                    </div>

                    <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="text-muted-foreground">
                          Müşteri:{' '}
                          <strong className="text-foreground">
                            {detail.contract.customerApprovedAt ? 'Onaylı' : 'Bekliyor'}
                          </strong>{' '}
                          · Taşıyıcı:{' '}
                          <strong className="text-foreground">
                            {detail.contract.carrierApprovedAt ? 'Onaylı' : 'Bekliyor'}
                          </strong>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant={detail.contract.fullySignedAt ? 'outline' : 'hero'}
                          className="whitespace-nowrap"
                          onClick={() => setContractModalOpen(true)}
                        >
                          <FileSignature className="h-3.5 w-3.5" />
                          {detail.contract.fullySignedAt
                            ? 'Sözleşmeyi ve PDF’i Görüntüle'
                            : 'Sözleşmeyi İncele ve Onayla'}
                        </Button>
                      </div>

                      {detail.tenderFiles && detail.tenderFiles.length > 0 && (
                        <div className="space-y-2 border-t border-border/70 pt-2.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                            İhale Dosyası Belgeleri ({detail.tenderFiles.length})
                          </div>
                          {detail.tenderFiles.map((tf) => (
                            <div
                              key={tf.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="font-semibold text-foreground truncate">
                                  {tf.fileName}
                                </div>
                                <div className="text-[11px] text-muted-foreground tabular-nums">
                                  Kesinleşme: {formatTurkishDateTime(tf.finalizedAt || tf.createdAt)} · SHA-256:{' '}
                                  <span className="font-mono">{tf.documentHash.slice(0, 12)}…</span>
                                </div>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="whitespace-nowrap shrink-0"
                                onClick={async () => {
                                  if (!detail.contract) return;
                                  try {
                                    const r = await downloadContractPdf(
                                      buildPdfInputFromContract(detail.contract)
                                    );
                                    toast.success(`${r.fileName} indirildi.`);
                                  } catch {
                                    toast.error('PDF indirilemedi.');
                                  }
                                }}
                              >
                                <Download className="h-3.5 w-3.5" />
                                PDF İndir
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {detail.load.assignedCarrierId &&
                  (dbUser?.role === 'admin' || detail.load.customerId === dbUser?.id) && (
                    <div className="border-t pt-4">
                      <TenderHybridPaymentCard
                        loadId={detail.load.id}
                        requestCode={detail.load.requestCode}
                        routeLabel={`${detail.load.pickupAddress} → ${detail.load.deliveryAddress}`}
                        tenderAmountTry={
                          detail.contract?.price ??
                          detail.offers.find((o) => o.status === 'accepted')?.price ??
                          detail.load.lowestOffer ??
                          0
                        }
                        customerName={
                          dbUser?.companyName || dbUser?.fullName || detail.load.customerName || 'Müşteri'
                        }
                        customerTaxNo={dbUser?.taxNo || undefined}
                        carrierUid={detail.load.assignedCarrierId}
                        carrierName={detail.load.carrierCompany || detail.load.carrierName}
                      />
                    </div>
                  )}

                <div className="space-y-3 border-t pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-sm font-semibold">
                      <MessageSquare className="h-4 w-4" />{' '}
                      {t('İş Sohbeti & Onay Kartları', 'Job Chat & Approval Cards')}
                    </div>
                    {(dbUser?.role === 'admin' ||
                      detail.load.customerId === dbUser?.id ||
                      detail.load.assignedCarrierId === dbUser?.id) && (
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() =>
                            handleSendMessage(
                              undefined,
                              t(
                                'Yükleme tamamlandı, sevkiyat onayı talep ediliyor.',
                                'Loading complete, dispatch approval requested.'
                              ),
                              'approval_request'
                            )
                          }
                        >
                          {t('Yükleme Onay Kartı', 'Loading Approval Card')}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() =>
                            handleSendMessage(
                              undefined,
                              t(
                                'Teslimat noktasına ulaşıldı, teslimat onayı bekleniyor.',
                                'Arrived at destination, delivery confirmation requested.'
                              ),
                              'approval_request'
                            )
                          }
                        >
                          {t('Teslimat Onay Kartı', 'Delivery Approval Card')}
                        </Button>
                      </div>
                    )}
                  </div>

                  {dbUser?.role === 'admin' ||
                  detail.load.customerId === dbUser?.id ||
                  detail.load.assignedCarrierId === dbUser?.id ||
                  detail.offers.some((o) => o.carrierId === dbUser?.id) ? (
                    <>
                      <div className="max-h-56 space-y-2 overflow-y-auto rounded-lg border bg-muted/20 p-3">
                        {detail.messages.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            {t('Henüz mesaj yok.', 'No messages yet.')}
                          </p>
                        ) : (
                          detail.messages.map((m) => (
                            <div
                              key={m.id}
                              className={`text-xs ${
                                m.kind !== 'message'
                                  ? 'rounded-md border bg-card p-2.5 space-y-1'
                                  : ''
                              }`}
                            >
                              {m.kind !== 'message' && (
                                <div className="text-[11px] font-semibold text-primary">
                                  {m.kind === 'counter_offer'
                                    ? t('Pazarlık Bildirimi', 'Negotiation Update')
                                    : m.kind === 'approval_request'
                                    ? t('Onay Kartı', 'Approval Card')
                                    : t('Durum Güncellemesi', 'Status Update')}
                                </div>
                              )}
                              <div>
                                <span className="font-semibold">{m.senderName}: </span>
                                <span>{m.content}</span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                      <form onSubmit={(e) => handleSendMessage(e)} className="flex gap-2">
                        <Input
                          value={chatText}
                          onChange={(e) => setChatText(e.target.value)}
                          placeholder={t('Mesaj yazın...', 'Write a message...')}
                        />
                        <Button type="submit" size="sm">
                          <Send className="h-3.5 w-3.5" />
                        </Button>
                      </form>
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      {detail.load.status !== 'open'
                        ? t(
                            'Bu ihale taşımaya döndüğü için mesajlaşma yalnızca ilan sahibi ve atanan taşıyıcıya açıktır.',
                            'This load is already in transit; messaging is restricted to the shipper and assigned carrier.'
                          )
                        : t(
                            'İlan sahibiyle mesajlaşabilmek için önce bu ilana teklif verin.',
                            'Submit a bid on this load first to chat with the shipper.'
                          )}
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <Dialog open={Boolean(mapModalLoad)} onOpenChange={(open) => !open && setMapModalLoad(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-primary" />
              {mapModalLoad?.title || t('Teslimat Adresi', 'Delivery Address')}
            </DialogTitle>
            <DialogDescription>
              {t('Teslimat Adresi', 'Delivery Address')}: {mapModalLoad?.deliveryAddress}
            </DialogDescription>
          </DialogHeader>
          {mapModalLoad && (
            <DeliveryGoogleMap
              key={mapModalLoad.id}
              address={mapModalLoad.deliveryAddress}
              pickupAddress={mapModalLoad.pickupAddress}
              initialLat={mapModalLoad.deliveryLat}
              initialLng={mapModalLoad.deliveryLng}
              title={mapModalLoad.title}
              heightClass="h-[380px]"
            />
          )}
        </DialogContent>
      </Dialog>

      <ContractApprovalModal
        contract={detail?.contract ?? null}
        open={contractModalOpen && Boolean(detail?.contract)}
        onOpenChange={setContractModalOpen}
        currentUserId={dbUser?.id ?? ''}
        canApproveAsCustomer={Boolean(detail?.contract && dbUser?.id === detail.contract.customerId)}
        canApproveAsCarrier={Boolean(detail?.contract && dbUser?.id === detail.contract.carrierId)}
        signing={signingContract}
        onApprove={handleApproveDetailContract}
      />
    </div>
  );
}
