import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Award,
  Bell,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileSignature,
  FileText,
  FolderArchive,
  Navigation,
  Package,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Star,
  TrendingDown,
  Truck,
  User,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  ContractApprovalModal,
  buildPdfInputFromContract,
} from '@/components/ContractApprovalModal';
import { ServiceContractTemplateCard } from '@/components/ServiceContractTemplateCard';
import { LOAD_VEHICLE_TYPES, statusLabel, vehicleLabel } from '@/lib/constants';
import { downloadContractPdf } from '@/lib/contract-pdf';
import { evaluateFleetAssignmentCompliance } from '@/lib/fleet-compliance';
import { getLiveRankMessage, getRankBadgeClasses } from '@/lib/identifiers';
import {
  formatTurkishDateTime,
  getContractStatusLabelTr,
  resolveClientAuditIp,
} from '@/lib/service-contract';
import {
  acceptLoadBid,
  approveAuctionContract,
  assignFleetToWonLoad,
  completeShipment,
  createCustomerLoad,
  driverStartShipment,
  getBidderLiveStanding,
  getRankedBidsForLoad,
  loadReverseAuctionState,
  resetReverseAuctionState,
  saveReverseAuctionState,
  submitOrUpdateBid,
  updateAuctionContractTemplate,
  type AuctionUser,
  type ReverseAuctionState,
} from '@/lib/reverse-auction-store';
import { PaymentPreferenceSelector } from '@/components/PaymentPreferenceSelector';
import {
  getPaymentBadgeClasses,
  getPaymentBadgeLabel,
  type LoadPaymentMethod,
  type LoadPaymentTerm,
} from '@/lib/payment-terms';
import { useLanguage } from '@/hooks/useLanguage';
import { useCurrency } from '@/hooks/useCurrency';
import { useExchangeRate } from '@/hooks/useExchangeRate';
import {
  formatCurrency,
  getCurrencySymbol,
  normalizeCurrency,
  type AppCurrency,
} from '@/lib/currency';
import {
  convertCurrencyAmount,
  formatBidAmountWithConversion,
} from '@/lib/exchange-rates';

function roleDisplayLabel(u: AuctionUser, lang: 'tr' | 'en'): string {
  if (u.role === 'customer') return lang === 'en' ? 'Customer (Shipper)' : 'Müşteri (Yük Sahibi)';
  if (u.role === 'company') return lang === 'en' ? 'Logistics Company' : 'Lojistik Şirketi';
  if (u.company_id) return lang === 'en' ? 'Company Driver' : 'Şirket Sürücüsü';
  return lang === 'en' ? 'Independent Driver' : 'Bireysel Sürücü';
}

export function ReverseAuctionPage() {
  const { lang, t } = useLanguage();
  const { currency: activeCurrency } = useCurrency();
  const { eurToTry, formattedRate } = useExchangeRate();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const numLocale = lang === 'en' ? 'en-US' : 'tr-TR';

  const [state, setState] = useState<ReverseAuctionState>(() => loadReverseAuctionState());
  const initialLoadFromQuery = searchParams.get('load');
  const [selectedLoadId, setSelectedLoadId] = useState<string>(() => {
    if (initialLoadFromQuery && state.loads.some((l) => l.id === initialLoadFromQuery)) {
      return initialLoadFromQuery;
    }
    return state.loads[0]?.id ?? '';
  });
  const [bidderTab, setBidderTab] = useState<'open' | 'my-bids' | 'won-fleet'>('open');

  useEffect(() => {
    const qLoad = searchParams.get('load');
    if (qLoad && state.loads.some((l) => l.id === qLoad)) {
      setSelectedLoadId(qLoad);
      setBidderTab('open');
    }
  }, [searchParams, state.loads]);
  const [showNewLoadForm, setShowNewLoadForm] = useState(false);
  const [showContractTemplate, setShowContractTemplate] = useState(false);
  const [activeContractId, setActiveContractId] = useState<string | null>(null);
  const [signingContract, setSigningContract] = useState(false);

  // Customer create load form
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [cargoType, setCargoType] = useState('Paletli Kuru Yük');
  const [cargoInfo, setCargoInfo] = useState('');
  const [weight, setWeight] = useState('');
  const [vehicleType, setVehicleType] = useState<string>('tir');
  const [targetDate, setTargetDate] = useState('2026-12-15');
  const [paymentMethod, setPaymentMethod] = useState<LoadPaymentMethod>('CREDIT_CARD');
  const [paymentTerm, setPaymentTerm] = useState<LoadPaymentTerm>('UPFRONT');

  // Bid form (new or renew)
  const [bidAmount, setBidAmount] = useState('');
  const [bidCurrency, setBidCurrency] = useState<AppCurrency>(activeCurrency);
  const [bidEstDelivery, setBidEstDelivery] = useState('16 Saat');
  const [bidNote, setBidNote] = useState('');
  const [renewPriceMap, setRenewPriceMap] = useState<Record<string, string>>({});

  // Company vehicle + driver assignment map per won load
  const [assignVehicleMap, setAssignVehicleMap] = useState<Record<string, string>>({});
  const [assignDriverMap, setAssignDriverMap] = useState<Record<string, string>>({});

  useEffect(() => {
    saveReverseAuctionState(state);
  }, [state]);

  const activeUser = useMemo(
    () => state.users.find((u) => u.id === state.activeUserId) ?? state.users[0],
    [state.users, state.activeUserId]
  );

  const isCustomer = activeUser.role === 'customer';
  const isCompany = activeUser.role === 'company';
  const isCompanyDriver = activeUser.role === 'driver' && Boolean(activeUser.company_id);
  const isIndependentDriver = activeUser.role === 'driver' && !activeUser.company_id;
  const canBid = isCompany || isIndependentDriver;

  const userMap = useMemo(() => new Map(state.users.map((u) => [u.id, u])), [state.users]);
  const vehicleMap = useMemo(() => new Map(state.vehicles.map((v) => [v.id, v])), [state.vehicles]);

  const visibleLoads = useMemo(() => {
    if (isCustomer) {
      return state.loads.filter((l) => l.customer_id === activeUser.id);
    }
    if (isCompanyDriver) {
      return state.loads.filter((l) => l.assigned_driver_id === activeUser.id);
    }
    return state.loads;
  }, [state.loads, isCustomer, isCompanyDriver, activeUser.id]);

  const selectedLoad = useMemo(() => {
    const found = visibleLoads.find((l) => l.id === selectedLoadId);
    return found ?? visibleLoads[0] ?? null;
  }, [visibleLoads, selectedLoadId]);

  useEffect(() => {
    if (selectedLoad) {
      setBidCurrency(normalizeCurrency(selectedLoad.currency, 'TRY'));
    }
  }, [selectedLoad?.id, selectedLoad?.currency]);

  const companyVehicles = useMemo(
    () => state.vehicles.filter((v) => v.company_id === activeUser.id),
    [state.vehicles, activeUser.id]
  );
  const companyDrivers = useMemo(
    () => state.users.filter((u) => u.role === 'driver' && u.company_id === activeUser.id),
    [state.users, activeUser.id]
  );

  const myBids = useMemo(() => {
    return state.bids
      .filter((b) => b.bidder_id === activeUser.id)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }, [state.bids, activeUser.id]);

  const companyWonLoads = useMemo(() => {
    if (!isCompany) return [];
    return state.loads.filter((l) => {
      if (!l.accepted_bid_id) return false;
      const winBid = state.bids.find((b) => b.id === l.accepted_bid_id);
      return winBid?.bidder_id === activeUser.id;
    });
  }, [state.loads, state.bids, isCompany, activeUser.id]);

  const independentWonLoads = useMemo(() => {
    if (!isIndependentDriver) return [];
    return state.loads.filter((l) => {
      if (!l.accepted_bid_id) return false;
      const winBid = state.bids.find((b) => b.id === l.accepted_bid_id);
      return winBid?.bidder_id === activeUser.id;
    });
  }, [state.loads, state.bids, isIndependentDriver, activeUser.id]);

  const driverAlerts = useMemo(
    () => state.alerts.filter((a) => a.driver_id === activeUser.id),
    [state.alerts, activeUser.id]
  );

  const myContracts = useMemo(() => {
    if (isCompanyDriver) return [];
    return state.contracts.filter(
      (c) => c.customerId === activeUser.id || c.carrierId === activeUser.id
    );
  }, [state.contracts, isCompanyDriver, activeUser.id]);

  const myTenderFiles = useMemo(() => {
    if (isCompanyDriver) return [];
    return state.tenderFiles.filter(
      (f) => f.customerId === activeUser.id || f.carrierId === activeUser.id
    );
  }, [state.tenderFiles, isCompanyDriver, activeUser.id]);

  const activeContract = useMemo(
    () => state.contracts.find((c) => c.id === activeContractId) ?? null,
    [state.contracts, activeContractId]
  );

  const handleSwitchUser = (userId: string) => {
    setState((prev) => ({ ...prev, activeUserId: userId }));
    setBidderTab('open');
    setShowNewLoadForm(false);
  };

  const handleResetDemo = () => {
    const fresh = resetReverseAuctionState();
    setState(fresh);
    setSelectedLoadId(fresh.loads[0]?.id ?? '');
    toast.success(t('Örnek veriler sıfırlandı.', 'Sample data reset.'));
  };

  const handleCreateLoad = (e: React.FormEvent) => {
    e.preventDefault();
    if (!origin.trim() || !destination.trim() || !cargoInfo.trim() || !weight) {
      toast.error(t('Lütfen tüm zorunlu ilan alanlarını doldurun.', 'Please fill all required fields.'));
      return;
    }
    try {
      const next = createCustomerLoad(state, {
        customer_id: activeUser.id,
        origin,
        destination,
        cargo_type: cargoType,
        cargo_info: cargoInfo,
        weight: Number(weight),
        vehicle_type: vehicleType,
        target_date: targetDate,
        currency: activeCurrency,
        payment_method: paymentMethod,
        payment_term: paymentTerm,
      });
      setState(next);
      setSelectedLoadId(next.loads[0].id);
      setOrigin('');
      setDestination('');
      setCargoInfo('');
      setWeight('');
      setPaymentMethod('CREDIT_CARD');
      setPaymentTerm('UPFRONT');
      setShowNewLoadForm(false);
      toast.success(
        t(
          `Yeni yük ilanı yayınlandı (${next.loads[0].request_code}).`,
          `New load listing published (${next.loads[0].request_code}).`
        )
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('İlan oluşturulamadı.', 'Could not publish load.')
      );
    }
  };

  const handlePlaceBid = (e: React.FormEvent, loadId: string) => {
    e.preventDefault();
    const numericAmount = Number(bidAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast.error(
        t(
          `Geçerli bir teklif fiyatı (${bidCurrency}) girin.`,
          `Enter a valid bid amount (${bidCurrency}).`
        )
      );
      return;
    }
    try {
      const next = submitOrUpdateBid(state, {
        load_id: loadId,
        bidder_id: activeUser.id,
        amount: numericAmount,
        currency: bidCurrency,
        eurToTry,
        estimated_delivery: bidEstDelivery,
        note: bidNote,
      });
      setState(next);
      const standing = getBidderLiveStanding(next.bids, loadId, activeUser.id);
      setBidAmount('');
      setBidNote('');
      toast.success(
        standing.rank === 1
          ? t('Teklifiniz kaydedildi — 1. sıraya yükseldiniz!', 'Bid submitted — You are now #1!')
          : t(
              `Teklifiniz kaydedildi — Güncel sıranız: ${standing.rank}. Sıra`,
              `Bid submitted — Current rank: #${standing.rank}`
            )
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Teklif verilemedi.', 'Bid failed.'));
    }
  };

  const handleRenewBid = (loadId: string, currentPrice: number, currentCurrency: AppCurrency = 'TRY') => {
    const raw = renewPriceMap[loadId];
    const nextAmount = Number(raw);
    if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
      toast.error(t('Yeni teklif tutarını girin.', 'Enter your new bid price.'));
      return;
    }
    if (nextAmount >= currentPrice) {
      toast.error(
        t(
          'Ters açık artırmada sıranızı yükseltmek için mevcut teklifinizden daha düşük bir fiyat girin.',
          'Enter a lower price than your current bid to improve your rank.'
        )
      );
      return;
    }
    try {
      const next = submitOrUpdateBid(state, {
        load_id: loadId,
        bidder_id: activeUser.id,
        amount: nextAmount,
        currency: currentCurrency,
        eurToTry,
        estimated_delivery: bidEstDelivery,
        note: `Teklif yenilendi (${formatCurrency(nextAmount, currentCurrency)})`,
      });
      setState(next);
      setRenewPriceMap((prev) => ({ ...prev, [loadId]: '' }));
      const standing = getBidderLiveStanding(next.bids, loadId, activeUser.id);
      toast.success(
        standing.rank === 1
          ? t('Tebrikler! Teklifinizi düşürerek 1. sıraya yükseldiniz.', 'Congratulations! You climbed to #1.')
          : t(
              `Teklifiniz güncellendi. Yeni sıranız: ${standing.rank}. Sıra`,
              `Bid updated. New rank: #${standing.rank}`
            )
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Teklif yenilenemedi.', 'Could not renew bid.'));
    }
  };

  const handleAcceptBid = (loadId: string, bidId: string) => {
    try {
      const next = acceptLoadBid(state, loadId, bidId);
      setState(next);
      saveReverseAuctionState(next);
      toast.success(
        'Teklif onaylandı! Emanet (Escrow) ödeme sayfasına yönlendiriliyorsunuz.'
      );
      navigate(`/odeme/${encodeURIComponent(loadId)}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('İşlem başarısız.', 'Action failed.'));
    }
  };

  const handleSaveTemplate = (next: { title: string; contentHtml: string }) => {
    const updated = updateAuctionContractTemplate(state, {
      title: next.title,
      contentHtml: next.contentHtml,
      updatedByName: activeUser.name,
    });
    setState(updated);
    toast.success(
      `Hizmet Sözleşmesi şablonu (v${updated.contractTemplate.version}) kaydedildi. Yeni kabul edilecek ihalelerde güncel metin geçerli olacak.`
    );
  };

  const handleApproveAuctionContract = async (contractId: string) => {
    setSigningContract(true);
    try {
      const clientIp = await resolveClientAuditIp();
      const res = await approveAuctionContract(state, {
        contractId,
        userId: activeUser.id,
        clientIp,
      });
      setState(res.state);
      if (res.finalized) {
        toast.success(
          `Her iki taraf dijital onay verdi! Sözleşme kesinleşti ve "${res.pdfFileName}" olarak İhale Dosyasına kaydedildi.`
        );
      } else {
        toast.success(
          'Dijital onayınız zaman damgasıyla kaydedildi. Durum: Karşı Tarafın Onayı Bekleniyor.'
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sözleşme onaylanamadı.');
    } finally {
      setSigningContract(false);
    }
  };

  const handleCompanyAssign = (loadId: string) => {
    const vehicleId = assignVehicleMap[loadId];
    const driverId = assignDriverMap[loadId];
    if (!vehicleId || !driverId) {
      toast.error(
        t('Lütfen hem bir araç hem de bir şirket sürücüsü seçin.', 'Please select both a vehicle and a company driver.')
      );
      return;
    }
    try {
      const next = assignFleetToWonLoad(state, {
        load_id: loadId,
        vehicle_id: vehicleId,
        driver_id: driverId,
      });
      setState(next);
      const drv = userMap.get(driverId);
      const veh = vehicleMap.get(vehicleId);
      toast.success(
        t(
          `${veh?.plate_number} ve ${drv?.name} eşleştirildi! Sürücünün ekranına "Yeni Atanan Sefer" kartı düştü.`,
          `${veh?.plate_number} paired with ${drv?.name}! The driver received a New Assigned Trip card.`
        )
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Atama yapılamadı.', 'Assignment failed.'));
    }
  };

  const handleDriverStart = (loadId: string) => {
    setState((prev) => driverStartShipment(prev, loadId));
    toast.success(
      t(
        'Görev teslim alındı ve sevkiyat başlatıldı (Yolda / in_transit).',
        'Job received and shipment started (in_transit).'
      )
    );
  };

  const handleDriverComplete = (loadId: string) => {
    setState((prev) => completeShipment(prev, loadId));
    toast.success(t('Sevkiyat başarıyla tamamlandı.', 'Shipment completed successfully.'));
  };

  return (
    <div className="container mx-auto px-4 py-8 space-y-6">
      {/* Top Role Switcher & Architecture Header */}
      <div className="flex flex-col gap-4 border-b border-border pb-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {t('Ters Açık Artırma & Rol Tabanlı İhale Merkezi', 'Reverse Auction & Role-Based Marketplace')}
            </h1>
            <p className="text-sm text-muted-foreground">
              {t(
                'Müşteri, Bireysel Sürücü, Lojistik Şirketi ve Şirket Sürücüsü rollerini anında değiştirerek canlı ihale sıralamasını ve filo eşleştirmesini deneyimleyin.',
                'Switch seamlessly between Customer, Independent Driver, Logistics Company, and Company Driver roles to test live reverse-auction ranking and fleet dispatch.'
              )}
            </p>
          </div>
          <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 md:w-auto">
            <Button
              type="button"
              variant={showContractTemplate ? 'default' : 'outline'}
              size="sm"
              className="whitespace-nowrap shrink-0"
              onClick={() => setShowContractTemplate((prev) => !prev)}
            >
              <FileText className="h-3.5 w-3.5" />
              Hizmet Sözleşmesi Şablonu (v{state.contractTemplate.version})
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="whitespace-nowrap shrink-0"
              onClick={handleResetDemo}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t('Örnek Verileri Sıfırla', 'Reset Sample Data')}
            </Button>
          </div>
        </div>

        {/* Role Selector Strip */}
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              userId: 'usr-cust-1',
              icon: Package,
              roleTag: 'customer',
              title: 'Müşteri (Yük Sahibi)',
              subtitle: 'Anadolu Gıda Sanayi A.Ş.',
            },
            {
              userId: 'usr-drv-ind-1',
              icon: User,
              roleTag: 'driver',
              title: 'Bireysel Sürücü',
              subtitle: 'Murat Demir · 41 MRD 782',
            },
            {
              userId: 'usr-comp-1',
              icon: Building2,
              roleTag: 'company',
              title: 'Lojistik Şirketi',
              subtitle: 'Marmara Ekspres Lojistik A.Ş.',
            },
            {
              userId: 'usr-drv-emp-1',
              icon: Truck,
              roleTag: 'driver + company_id',
              title: 'Şirket Sürücüsü',
              subtitle: 'Kemal Arslan (Marmara Ekspres)',
            },
          ].map((preset) => {
            const selected = activeUser.id === preset.userId;
            const alertCount = state.alerts.filter(
              (a) => a.driver_id === preset.userId && !a.read
            ).length;
            const pendingFleetAssignCount =
              preset.userId === 'usr-comp-1'
                ? state.loads.filter((l) => {
                    if (l.status !== 'assigned' || l.assigned_driver_id) return false;
                    const win = state.bids.find((b) => b.id === l.accepted_bid_id);
                    return win?.bidder_id === preset.userId;
                  }).length
                : 0;

            return (
              <button
                key={preset.userId}
                type="button"
                onClick={() => handleSwitchUser(preset.userId)}
                className={`relative flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                  selected
                    ? 'border-primary bg-primary/5 ring-1 ring-primary shadow-xs'
                    : 'border-border bg-card hover:border-primary/40 hover:bg-muted/30'
                }`}
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    selected
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  <preset.icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-sm font-semibold text-foreground truncate">
                      {preset.title}
                    </span>
                    {(alertCount > 0 || pendingFleetAssignCount > 0) && (
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground tabular-nums">
                        {alertCount || pendingFleetAssignCount}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground truncate">{preset.subtitle}</div>
                  <div className="mt-1 font-mono text-[10px] text-muted-foreground">
                    role: {preset.roleTag}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Persona Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-foreground">{activeUser.name}</span>
            <span className="text-muted-foreground">·</span>
            <span className="text-muted-foreground">{roleDisplayLabel(activeUser, lang)}</span>
            <span className="text-muted-foreground">·</span>
            <span className="inline-flex items-center gap-1 font-medium text-foreground tabular-nums">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
              {activeUser.rating.toFixed(1)}
            </span>
            {activeUser.company_id && (
              <>
                <span className="text-muted-foreground">·</span>
                <span className="text-muted-foreground">
                  {t('Bağlı Şirket', 'Company')}:{' '}
                  <strong className="text-foreground">
                    {userMap.get(activeUser.company_id)?.name}
                  </strong>
                </span>
              </>
            )}
          </div>
          <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 sm:w-auto">
            <label htmlFor="all-persona-select" className="shrink-0 text-muted-foreground">
              {t('Diğer Hesap:', 'Other Account:')}
            </label>
            <select
              id="all-persona-select"
              value={activeUser.id}
              onChange={(e) => handleSwitchUser(e.target.value)}
              className="h-9 w-full min-w-0 max-w-full rounded-md border border-input bg-background px-2 text-base sm:h-7 sm:w-auto sm:max-w-xs sm:text-xs"
            >
              {state.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({roleDisplayLabel(u, lang)})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Hizmet Sözleşmesi Şablon Yönetimi (Açılır Kart) */}
        {showContractTemplate && (
          <ServiceContractTemplateCard
            template={state.contractTemplate}
            canEdit
            onSaveTemplate={handleSaveTemplate}
          />
        )}

        {/* Aktif Kullanıcının Hizmet Sözleşmeleri ve İhale Dosyası (PDF Belgeleri) */}
        {!isCompanyDriver && myContracts.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <FolderArchive className="h-4 w-4 text-primary" />
                  Hizmet Sözleşmeleri ve İhale Dosyası ({myContracts.length})
                </CardTitle>
                <span className="text-xs text-muted-foreground tabular-nums">
                  Kesinleşmiş PDF: <strong className="text-emerald-700 dark:text-emerald-400">{myTenderFiles.length}</strong>
                </span>
              </div>
              <CardDescription>
                Kabul edilen teklifler için otomatik oluşturulan sözleşmeleri çift taraflı dijital onaylayın; her iki taraf onayladığında Türkçe PDF otomatik olarak İhale Dosyasına kaydedilir.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {myContracts.map((c) => {
                const isFinalized = Boolean(c.fullySignedAt);
                const needsMySign =
                  !isFinalized &&
                  ((c.customerId === activeUser.id && !c.customerApprovedAt) ||
                    (c.carrierId === activeUser.id && !c.carrierApprovedAt));
                return (
                  <div
                    key={c.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-xs ${
                      isFinalized
                        ? 'border-emerald-500/35 bg-emerald-500/5'
                        : needsMySign
                        ? 'border-primary/40 bg-primary/5'
                        : 'border-amber-500/35 bg-amber-500/5'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-foreground">
                          {c.requestCode}
                        </span>
                        <span
                          className={`font-semibold ${
                            isFinalized
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : c.customerApprovedAt || c.carrierApprovedAt
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-primary'
                          }`}
                        >
                          {getContractStatusLabelTr(
                            c.status,
                            Boolean(c.customerApprovedAt),
                            Boolean(c.carrierApprovedAt)
                          )}
                        </span>
                        <span className="text-muted-foreground tabular-nums">
                          · {formatCurrency(c.price, normalizeCurrency(c.currency, 'TRY'))}
                        </span>
                      </div>
                      <div className="font-medium text-foreground truncate">{c.loadTitle}</div>
                      <div className="text-muted-foreground">
                        Müşteri: <strong>{c.customerApprovedAt ? 'Onaylı' : 'Bekliyor'}</strong> · Taşıyıcı:{' '}
                        <strong>{c.carrierApprovedAt ? 'Onaylı' : 'Bekliyor'}</strong>
                        {c.pdfFileName && (
                          <>
                            {' '}
                            · İhale Dosyası: <strong className="font-mono text-foreground">{c.pdfFileName}</strong>
                          </>
                        )}
                        {c.fullySignedAt && (
                          <> · {formatTurkishDateTime(c.fullySignedAt)}</>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isFinalized && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="whitespace-nowrap"
                          onClick={async () => {
                            try {
                              const r = await downloadContractPdf(buildPdfInputFromContract(c));
                              toast.success(`${r.fileName} indirildi.`);
                            } catch {
                              toast.error('PDF oluşturulamadı.');
                            }
                          }}
                        >
                          <Download className="h-3.5 w-3.5" />
                          İhale Dosyası PDF İndir
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant={needsMySign ? 'hero' : 'outline'}
                        className="whitespace-nowrap"
                        onClick={() => setActiveContractId(c.id)}
                      >
                        <FileSignature className="h-3.5 w-3.5" />
                        {needsMySign
                          ? 'Sözleşmeyi İncele ve Onayla'
                          : isFinalized
                          ? 'PDF Önizle / Detay'
                          : 'Sözleşmeyi Gör'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        )}
      </div>

      {/* ==================== 1. CUSTOMER SCREEN ==================== */}
      {isCustomer && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-foreground">
                {t('Yük İlanlarım & Gelen Teklif Sıralaması', 'My Load Listings & Ranked Incoming Bids')}
              </h2>
              <p className="text-xs text-muted-foreground">
                {t(
                  'Teklifler en düşük fiyattan (1. Sıra — En İyi Fiyat) en yükseğe doğru otomatik sıralanır. Eşit fiyatlarda daha erken verilen teklif üstte yer alır.',
                  'Bids are automatically ranked lowest-first (#1 Best Price). Ties are broken by earliest submission time.'
                )}
              </p>
            </div>
            <Button
              type="button"
              variant="hero"
              size="sm"
              className="whitespace-nowrap"
              onClick={() => setShowNewLoadForm((v) => !v)}
            >
              <PlusCircle className="h-4 w-4" />
              {showNewLoadForm ? t('Formu Gizle', 'Hide Form') : t('Yeni Yük İlanı Oluştur', 'Create New Load')}
            </Button>
          </div>

          {showNewLoadForm && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  {t('Yeni Yük İlanı Yayınla (status: open)', 'Publish New Load Listing (status: open)')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateLoad} className="grid gap-4 md:grid-cols-6">
                  <div className="space-y-1.5 md:col-span-3">
                    <Label htmlFor="ra-origin">{t('Kalkış Noktası *', 'Origin *')}</Label>
                    <Input
                      id="ra-origin"
                      required
                      value={origin}
                      onChange={(e) => setOrigin(e.target.value)}
                      placeholder="İstanbul · Hadımköy Depo"
                    />
                  </div>
                  <div className="space-y-1.5 md:col-span-3">
                    <Label htmlFor="ra-dest">{t('Varış Noktası *', 'Destination *')}</Label>
                    <Input
                      id="ra-dest"
                      required
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      placeholder="İzmir · Aliağa Lojistik"
                    />
                  </div>
                  <div className="space-y-1.5 md:col-span-2">
                    <Label htmlFor="ra-cargo-type">{t('Yük Tipi', 'Cargo Type')}</Label>
                    <Input
                      id="ra-cargo-type"
                      value={cargoType}
                      onChange={(e) => setCargoType(e.target.value)}
                      placeholder="Kuru Gıda / Tekstil / Makina"
                    />
                  </div>
                  <div className="space-y-1.5 md:col-span-1">
                    <Label htmlFor="ra-weight">{t('Ağırlık (kg) *', 'Weight (kg) *')}</Label>
                    <Input
                      id="ra-weight"
                      type="number"
                      min="1"
                      required
                      value={weight}
                      onChange={(e) => setWeight(e.target.value)}
                      placeholder="11000"
                    />
                  </div>
                  <div className="space-y-1.5 md:col-span-2">
                    <Label htmlFor="ra-vtype">{t('Araç Tipi Beklentisi', 'Expected Vehicle Type')}</Label>
                    <select
                      id="ra-vtype"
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
                  <div className="space-y-1.5 md:col-span-1">
                    <Label htmlFor="ra-date">{t('Hedef Tarih', 'Target Date')}</Label>
                    <Input
                      id="ra-date"
                      type="date"
                      value={targetDate}
                      onChange={(e) => setTargetDate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5 md:col-span-6">
                    <Label htmlFor="ra-cargo-info">{t('Yük Detayı *', 'Cargo Description *')}</Label>
                    <Input
                      id="ra-cargo-info"
                      required
                      value={cargoInfo}
                      onChange={(e) => setCargoInfo(e.target.value)}
                      placeholder="16 Palet Paketli Ürün · Forklift ile Yükleme"
                    />
                  </div>
                  <div className="md:col-span-6">
                    <PaymentPreferenceSelector
                      paymentMethod={paymentMethod}
                      paymentTerm={paymentTerm}
                      isCorporateVerified={Boolean(activeUser.isCorporateVerified)}
                      onChange={(next) => {
                        setPaymentMethod(next.paymentMethod);
                        setPaymentTerm(next.paymentTerm);
                      }}
                    />
                  </div>
                  <div className="flex justify-end md:col-span-6">
                    <Button type="submit" variant="hero" className="whitespace-nowrap">
                      {t('İlanı Yayınla', 'Publish Load')}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Customer Loads List */}
            <div className="lg:col-span-5 space-y-3">
              {visibleLoads.map((load) => {
                const ranked = getRankedBidsForLoad(state.bids, load.id);
                const best = ranked[0] ?? null;
                const active = selectedLoad?.id === load.id;
                return (
                  <button
                    key={load.id}
                    type="button"
                    onClick={() => setSelectedLoadId(load.id)}
                    className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-primary bg-primary/5'
                        : 'border-border bg-card hover:bg-muted/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="font-mono">{load.request_code}</span>
                      <span className="font-medium text-foreground">{statusLabel(load.status, lang)}</span>
                    </div>
                    <div className="mt-1.5 font-semibold text-foreground">
                      {load.origin} → {load.destination}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {load.cargo_type} · {load.weight.toLocaleString(numLocale)} kg ·{' '}
                      {vehicleLabel(load.vehicle_type, lang)}
                    </div>
                    <div className="mt-1.5">
                      <span
                        className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getPaymentBadgeClasses(
                          load.payment_method,
                          load.payment_term
                        )}`}
                      >
                        {getPaymentBadgeLabel(
                          load.payment_method,
                          load.payment_term,
                          lang === 'en' ? 'en' : 'tr'
                        )}
                      </span>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border/60 pt-2 text-xs">
                      <span className="inline-flex items-center gap-1 text-muted-foreground tabular-nums">
                        <Calendar className="h-3.5 w-3.5" /> {load.target_date}
                      </span>
                      <span className="font-semibold text-foreground tabular-nums">
                        {ranked.length} {t('teklif', 'bids')}
                        {best
                          ? ` · ${t('En iyi', 'Best')}: ${
                              formatBidAmountWithConversion(
                                best.amount,
                                best.currency,
                                best.convertedAmount,
                                best.targetCurrency ?? load.currency
                              ).combined
                            }`
                          : ''}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Customer Incoming Offers Ranked Panel */}
            <div className="lg:col-span-7">
              {selectedLoad ? (
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          <span className="font-mono">{selectedLoad.request_code}</span> ·{' '}
                          {selectedLoad.cargo_type} · {selectedLoad.weight.toLocaleString(numLocale)} kg ·{' '}
                          {vehicleLabel(selectedLoad.vehicle_type, lang)}
                          <span
                            className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getPaymentBadgeClasses(
                              selectedLoad.payment_method,
                              selectedLoad.payment_term
                            )}`}
                          >
                            {getPaymentBadgeLabel(
                              selectedLoad.payment_method,
                              selectedLoad.payment_term,
                              lang === 'en' ? 'en' : 'tr'
                            )}
                          </span>
                        </div>
                        <CardTitle className="mt-1 text-lg">
                          {selectedLoad.origin} → {selectedLoad.destination}
                        </CardTitle>
                        <CardDescription className="mt-1">
                          {selectedLoad.cargo_info} · {t('Hedef Tarih', 'Target Date')}: {selectedLoad.target_date}
                        </CardDescription>
                      </div>
                      <span className="rounded-md border border-border bg-muted px-2.5 py-1 text-xs font-semibold text-foreground">
                        {statusLabel(selectedLoad.status, lang)}
                      </span>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {selectedLoad.assigned_driver_id && (
                      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs space-y-1">
                        <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                          {t('Atanan Araç ve Sürücü Bilgisi', 'Assigned Vehicle & Driver')}
                        </div>
                        <div className="text-foreground">
                          {selectedLoad.assigned_vehicle_id && (
                            <span className="font-mono font-semibold mr-2">
                              {vehicleMap.get(selectedLoad.assigned_vehicle_id)?.plate_number}
                            </span>
                          )}
                          {userMap.get(selectedLoad.assigned_driver_id)?.name} ·{' '}
                          {statusLabel(selectedLoad.status, lang)}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-foreground">
                        {t('Gelen Teklifler (Ucuzdan Pahalıya)', 'Incoming Bids (Lowest to Highest)')}
                      </h3>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {getRankedBidsForLoad(state.bids, selectedLoad.id).length} {t('teklif', 'bids')}
                      </span>
                    </div>

                    {getRankedBidsForLoad(state.bids, selectedLoad.id).length === 0 ? (
                      <div className="rounded-lg border border-dashed p-8 text-center text-xs text-muted-foreground">
                        {t(
                          'Bu ilana henüz teklif gelmedi. Üstten "Bireysel Sürücü" veya "Lojistik Şirketi" rolüne geçip teklif verebilirsiniz.',
                          'No bids yet. Switch to Independent Driver or Logistics Company above to place a bid.'
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {getRankedBidsForLoad(state.bids, selectedLoad.id).map((bid) => {
                          const bidder = userMap.get(bid.bidder_id);
                          const isAccepted = bid.status === 'accepted';
                          const isRejected = bid.status === 'rejected';
                          return (
                            <div
                              key={bid.id}
                              className={`rounded-xl border p-4 transition-colors ${
                                isAccepted
                                  ? 'border-emerald-500/50 bg-emerald-500/5'
                                  : bid.isBestPrice && selectedLoad.status === 'open'
                                  ? 'border-emerald-500/35 bg-emerald-500/[0.03]'
                                  : 'border-border bg-card'
                              }`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="space-y-1.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span
                                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-bold tabular-nums ${getRankBadgeClasses(
                                        bid.rank
                                      )}`}
                                    >
                                      {bid.rank}. {t('Sıra', 'Place')}
                                    </span>
                                    {bid.isBestPrice && !isRejected && (
                                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                                        <Award className="h-3 w-3" />
                                        {t('En İyi Fiyat', 'Best Price')}
                                      </span>
                                    )}
                                    <span className="text-xs font-medium text-muted-foreground">
                                      {bid.bidder_role === 'company'
                                        ? t('Lojistik Şirketi', 'Logistics Company')
                                        : t('Bireysel Sürücü', 'Independent Driver')}
                                    </span>
                                    {bidder && (
                                      <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-foreground tabular-nums">
                                        <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                                        {bidder.rating.toFixed(1)}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-baseline gap-2">
                                    {(() => {
                                      const bidFmt = formatBidAmountWithConversion(
                                        bid.amount,
                                        bid.currency,
                                        bid.convertedAmount,
                                        bid.targetCurrency ?? selectedLoad.currency
                                      );
                                      return (
                                        <span className="text-xl font-bold text-foreground tabular-nums">
                                          {bidFmt.primary}
                                          {bidFmt.secondary && (
                                            <span className="ml-1.5 text-xs font-medium text-muted-foreground">
                                              (≈ {bidFmt.secondary})
                                            </span>
                                          )}
                                        </span>
                                      );
                                    })()}
                                    <span className="text-sm font-medium text-foreground">
                                      · {bidder?.name ?? bid.bidder_id}
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                    <span className="inline-flex items-center gap-1">
                                      <Truck className="h-3.5 w-3.5" /> {bid.vehicle_info}
                                    </span>
                                    <span className="inline-flex items-center gap-1">
                                      <Clock className="h-3.5 w-3.5" /> {t('Tahmini Teslim', 'Est. Delivery')}:{' '}
                                      {bid.estimated_delivery}
                                    </span>
                                  </div>

                                  {bid.note && (
                                    <p className="text-xs text-muted-foreground">{bid.note}</p>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  {selectedLoad.status === 'open' && bid.status === 'pending' ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant={bid.isBestPrice ? 'hero' : 'default'}
                                      className="whitespace-nowrap"
                                      onClick={() => handleAcceptBid(selectedLoad.id, bid.id)}
                                    >
                                      <Check className="h-4 w-4" />
                                      {t('Onayla ve Ödemeye Geç', 'Approve & Checkout')}
                                    </Button>
                                  ) : isAccepted ? (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      {t('Kabul Edildi', 'Accepted')}
                                    </span>
                                  ) : (
                                    <span className="rounded-md border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                                      {t('Reddedildi', 'Rejected')}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* ==================== 2 & 3. INDEPENDENT DRIVER & LOGISTICS COMPANY SCREEN ==================== */}
      {canBid && (
        <div className="space-y-6">
          {/* Sub-navigation Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center rounded-lg bg-muted p-1 text-xs">
              <button
                type="button"
                onClick={() => setBidderTab('open')}
                className={`rounded-md px-3 py-1.5 font-medium whitespace-nowrap transition-colors ${
                  bidderTab === 'open'
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t('Açık İlanlar & İhale', 'Open Loads & Bidding')} ({state.loads.filter((l) => l.status === 'open').length})
              </button>
              <button
                type="button"
                onClick={() => setBidderTab('my-bids')}
                className={`rounded-md px-3 py-1.5 font-medium whitespace-nowrap transition-colors ${
                  bidderTab === 'my-bids'
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t('Tekliflerim (Canlı Sıra)', 'My Bids (Live Rank)')} ({myBids.length})
              </button>
              <button
                type="button"
                onClick={() => setBidderTab('won-fleet')}
                className={`rounded-md px-3 py-1.5 font-medium whitespace-nowrap transition-colors ${
                  bidderTab === 'won-fleet'
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {isCompany
                  ? `${t('Araç ve Sürücü Ata & Filo', 'Assign Vehicle & Driver')} (${companyWonLoads.length})`
                  : `${t('Kazandığım Seferler', 'My Won Trips')} (${independentWonLoads.length})`}
              </button>
            </div>
          </div>

          {/* TAB 1: Open Loads + Live Privacy-Safe Rank + Bid Form */}
          {bidderTab === 'open' && (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-5 space-y-3">
                {state.loads.map((load) => {
                  const standing = getBidderLiveStanding(state.bids, load.id, activeUser.id);
                  const active = selectedLoad?.id === load.id;
                  return (
                    <button
                      key={load.id}
                      type="button"
                      onClick={() => setSelectedLoadId(load.id)}
                      className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-primary bg-primary/5'
                          : 'border-border bg-card hover:bg-muted/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-muted-foreground">{load.request_code}</span>
                        <div className="flex items-center gap-1.5">
                          {standing.rank !== null && (
                            <span
                              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${getRankBadgeClasses(
                                standing.rank
                              )}`}
                            >
                              {standing.rank}. {t('Sıra', 'Place')}
                            </span>
                          )}
                          <span className="font-medium text-muted-foreground">
                            {statusLabel(load.status, lang)}
                          </span>
                        </div>
                      </div>
                      <div className="mt-1.5 font-semibold text-foreground">
                        {load.origin} → {load.destination}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {load.cargo_type} · {load.weight.toLocaleString(numLocale)} kg ·{' '}
                        {vehicleLabel(load.vehicle_type, lang)}
                      </div>
                      <div className="mt-1.5">
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getPaymentBadgeClasses(
                            load.payment_method,
                            load.payment_term
                          )}`}
                        >
                          {getPaymentBadgeLabel(
                            load.payment_method,
                            load.payment_term,
                            lang === 'en' ? 'en' : 'tr'
                          )}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                        <span>{t('Hedef Tarih', 'Target')}: {load.target_date}</span>
                        <span>{standing.totalBids} {t('aktif teklif', 'active bids')}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="lg:col-span-7">
                {selectedLoad && (() => {
                  const standing = getBidderLiveStanding(state.bids, selectedLoad.id, activeUser.id);
                  const customer = userMap.get(selectedLoad.customer_id);
                  return (
                    <Card>
                      <CardHeader>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                              <span className="font-mono">{selectedLoad.request_code}</span> ·{' '}
                              {t('Yük Sahibi', 'Customer')}: {customer?.name}
                              <span
                                className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getPaymentBadgeClasses(
                                  selectedLoad.payment_method,
                                  selectedLoad.payment_term
                                )}`}
                              >
                                {getPaymentBadgeLabel(
                                  selectedLoad.payment_method,
                                  selectedLoad.payment_term,
                                  lang === 'en' ? 'en' : 'tr'
                                )}
                              </span>
                            </div>
                            <CardTitle className="mt-1 text-lg">
                              {selectedLoad.origin} → {selectedLoad.destination}
                            </CardTitle>
                            <CardDescription className="mt-1">
                              {selectedLoad.cargo_info} · {selectedLoad.weight.toLocaleString(numLocale)} kg ·{' '}
                              {vehicleLabel(selectedLoad.vehicle_type, lang)} ·{' '}
                              {t('Hedef Tarih', 'Target Date')}: {selectedLoad.target_date}
                            </CardDescription>
                          </div>
                          <span className="rounded-md border border-border bg-muted px-2.5 py-1 text-xs font-semibold">
                            {statusLabel(selectedLoad.status, lang)}
                          </span>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-5">
                        {/* Live Privacy-Safe Auction Rank Card */}
                        {standing.myBid && (
                          <div className="rounded-xl border border-border bg-muted/25 p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-bold tabular-nums ${getRankBadgeClasses(
                                    standing.rank ?? 99
                                  )}`}
                                >
                                  {standing.rank}. {t('Sıra', 'Place')}
                                </span>
                                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                                  ({standing.totalBids} {t('teklif arasında', 'total bids')})
                                </span>
                              </div>
                              <span className="text-base font-bold text-foreground tabular-nums">
                                {t('Mevcut Teklifiniz', 'Your Bid')}:{' '}
                                {
                                  formatBidAmountWithConversion(
                                    standing.myBid.amount,
                                    standing.myBid.currency,
                                    standing.myBid.convertedAmount,
                                    standing.myBid.targetCurrency ?? selectedLoad.currency
                                  ).combined
                                }
                              </span>
                            </div>

                            <p className="text-sm font-medium text-foreground">
                              {getLiveRankMessage(
                                standing.rank,
                                standing.totalBids,
                                standing.myBid.convertedAmount ?? standing.myBid.amount,
                                standing.leaderAmount,
                                lang
                              )}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {t(
                                'Gizlilik kuralı gereği rakip firmaların/sürücülerin kimlikleri ve teklif detayları gizlidir.',
                                'Per reverse-auction privacy rules, rival bidder identities are hidden.'
                              )}
                            </p>

                            {selectedLoad.status === 'open' && standing.myBid.status === 'pending' && (() => {
                              const myBidCur = normalizeCurrency(
                                standing.myBid.currency,
                                normalizeCurrency(selectedLoad.currency, 'TRY')
                              );
                              return (
                                <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                                  <Input
                                    type="number"
                                    min="1"
                                    step="any"
                                    max={standing.myBid.amount - 1}
                                    value={renewPriceMap[selectedLoad.id] ?? ''}
                                    onChange={(e) =>
                                      setRenewPriceMap((prev) => ({
                                        ...prev,
                                        [selectedLoad.id]: e.target.value,
                                      }))
                                    }
                                    placeholder={t(
                                      `Daha düşük tutar (< ${formatCurrency(standing.myBid.amount, myBidCur)})`,
                                      `Lower price (< ${formatCurrency(standing.myBid.amount, myBidCur)})`
                                    )}
                                    className="max-w-xs bg-background"
                                  />
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="hero"
                                    className="whitespace-nowrap"
                                    onClick={() =>
                                      handleRenewBid(selectedLoad.id, standing.myBid!.amount, myBidCur)
                                    }
                                  >
                                    <TrendingDown className="h-4 w-4" />
                                    {t('Teklif Yenile', 'Renew Bid')}
                                  </Button>
                                </div>
                              );
                            })()}
                          </div>
                        )}

                        {/* Submit New Bid Form */}
                        {selectedLoad.status === 'open' && !standing.myBid && (() => {
                          const selectedLoadCur = normalizeCurrency(selectedLoad.currency, 'TRY');
                          const numBid = Number(bidAmount);
                          const crossPreview =
                            bidCurrency !== selectedLoadCur &&
                            Number.isFinite(numBid) &&
                            numBid > 0
                              ? convertCurrencyAmount(numBid, bidCurrency, selectedLoadCur, eurToTry)
                              : null;

                          return (
                            <form
                              onSubmit={(e) => handlePlaceBid(e, selectedLoad.id)}
                              className="rounded-xl border border-border bg-muted/20 p-4 space-y-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="text-sm font-semibold text-foreground">
                                  {isCompany
                                    ? t('Şirket Adına Teklif Ver', 'Submit Bid as Logistics Company')
                                    : t('Bireysel Aracınızla Teklif Verin', 'Submit Direct Driver Bid')}
                                </div>
                                <div className="flex items-center gap-1 rounded-lg border border-border bg-background p-0.5 text-xs">
                                  {(['TRY', 'EUR'] as const).map((cur) => (
                                    <button
                                      key={cur}
                                      type="button"
                                      onClick={() => setBidCurrency(cur)}
                                      className={`rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                                        bidCurrency === cur
                                          ? 'bg-primary text-primary-foreground shadow-xs'
                                          : 'text-muted-foreground hover:text-foreground'
                                      }`}
                                    >
                                      {cur === 'TRY' ? 'TRY (₺)' : 'EUR (€)'}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-1">
                                  <Label htmlFor="ra-bid-amount">
                                    {t(
                                      `Fiyat Teklifi (${bidCurrency} ${getCurrencySymbol(bidCurrency)}) *`,
                                      `Bid Price (${bidCurrency} ${getCurrencySymbol(bidCurrency)}) *`
                                    )}
                                  </Label>
                                  <Input
                                    id="ra-bid-amount"
                                    type="number"
                                    min="1"
                                    step="any"
                                    required
                                    value={bidAmount}
                                    onChange={(e) => setBidAmount(e.target.value)}
                                    placeholder={bidCurrency === 'EUR' ? '650' : '23500'}
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor="ra-bid-eta">{t('Tahmini Teslim Süresi *', 'Estimated Delivery *')}</Label>
                                  <Input
                                    id="ra-bid-eta"
                                    required
                                    value={bidEstDelivery}
                                    onChange={(e) => setBidEstDelivery(e.target.value)}
                                    placeholder="14 Saat"
                                  />
                                </div>
                              </div>
                              <div className="space-y-1">
                                <Label htmlFor="ra-bid-note">{t('Teklif Notu', 'Bid Note')}</Label>
                                <Input
                                  id="ra-bid-note"
                                  value={bidNote}
                                  onChange={(e) => setBidNote(e.target.value)}
                                  placeholder={t(
                                    'Ör. Yarın sabah yükleyip aynı gün teslim edebiliriz.',
                                    'e.g. Ready for pickup tomorrow morning.'
                                  )}
                                />
                              </div>
                              {crossPreview && (
                                <div className="rounded-lg border border-sky-300/80 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100">
                                  {t(
                                    `TCMB Güncel Kuru (1 € = ${formattedRate} ₺) üzerinden ilan para birimi karşılığı: ${formatCurrency(
                                      crossPreview.convertedAmount,
                                      selectedLoadCur
                                    )}`,
                                    `Equivalent in load currency via TCMB Rate (1 € = ${formattedRate} ₺): ${formatCurrency(
                                      crossPreview.convertedAmount,
                                      selectedLoadCur
                                    )}`
                                  )}
                                </div>
                              )}
                              <Button type="submit" size="sm" variant="hero">
                                {t('Teklif Gönder', 'Submit Bid')}
                              </Button>
                            </form>
                          );
                        })()}
                      </CardContent>
                    </Card>
                  );
                })()}
              </div>
            </div>
          )}

          {/* TAB 2: My Bids with Live Rank & Renew Bid */}
          {bidderTab === 'my-bids' && (
            <div className="space-y-3">
              {myBids.length === 0 ? (
                <Card>
                  <CardContent className="py-10 text-center text-sm text-muted-foreground">
                    {t('Henüz vermiş olduğunuz bir teklif bulunmuyor.', 'You have not placed any bids yet.')}
                  </CardContent>
                </Card>
              ) : (
                myBids.map((bid) => {
                  const load = state.loads.find((l) => l.id === bid.load_id);
                  if (!load) return null;
                  const standing = getBidderLiveStanding(state.bids, load.id, activeUser.id);
                  const currentRank = standing.rank;
                  return (
                    <Card key={bid.id}>
                      <CardContent className="p-5 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs text-muted-foreground">
                                {load.request_code}
                              </span>
                              {currentRank !== null && bid.status !== 'rejected' && (
                                <span
                                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-bold tabular-nums ${getRankBadgeClasses(
                                    currentRank
                                  )}`}
                                >
                                  {currentRank}. {t('Sıra', 'Place')}
                                </span>
                              )}
                              <span className="text-xs font-medium text-muted-foreground">
                                {bid.status === 'accepted'
                                  ? t('Kazanıldı', 'Won')
                                  : bid.status === 'rejected'
                                  ? t('Reddedildi', 'Rejected')
                                  : t('İhale Devam Ediyor', 'Auction Active')}
                              </span>
                            </div>
                            <div className="font-semibold text-foreground">
                              {load.origin} → {load.destination}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {load.cargo_info} · {t('Tahmini Teslim', 'Est. Delivery')}: {bid.estimated_delivery}
                            </div>
                          </div>

                          <div className="text-right">
                            {(() => {
                              const bidFmt = formatBidAmountWithConversion(
                                bid.amount,
                                bid.currency,
                                bid.convertedAmount,
                                bid.targetCurrency ?? load.currency
                              );
                              return (
                                <div className="text-xl font-bold text-foreground tabular-nums">
                                  {bidFmt.primary}
                                  {bidFmt.secondary && (
                                    <div className="text-xs font-medium text-muted-foreground">
                                      ≈ {bidFmt.secondary}
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                            {currentRank !== null && bid.status === 'pending' && (
                              <div className="text-xs text-muted-foreground mt-0.5">
                                {getLiveRankMessage(
                                  currentRank,
                                  standing.totalBids,
                                  bid.convertedAmount ?? bid.amount,
                                  standing.leaderAmount,
                                  lang
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {load.status === 'open' && bid.status === 'pending' && (() => {
                          const bidCur = normalizeCurrency(
                            bid.currency,
                            normalizeCurrency(load.currency, 'TRY')
                          );
                          return (
                            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
                              <span className="text-xs text-muted-foreground">
                                {currentRank === 1
                                  ? t(
                                      'Şu an en avantajlı fiyata sahipsiniz.',
                                      'You currently hold the lowest price.'
                                    )
                                  : t(
                                      'Fiyatınızı düşürerek 1. sıraya yükselebilirsiniz:',
                                      'Lower your price to climb to #1:'
                                    )}
                              </span>
                              <div className="flex items-center gap-2">
                                <Input
                                  type="number"
                                  min="1"
                                  step="any"
                                  max={bid.amount - 1}
                                  value={renewPriceMap[load.id] ?? ''}
                                  onChange={(e) =>
                                    setRenewPriceMap((prev) => ({
                                      ...prev,
                                      [load.id]: e.target.value,
                                    }))
                                  }
                                  placeholder={t(
                                    `Yeni fiyat (${getCurrencySymbol(bidCur)})`,
                                    `New price (${getCurrencySymbol(bidCur)})`
                                  )}
                                  className="h-8 w-40"
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="hero"
                                  className="whitespace-nowrap"
                                  onClick={() => handleRenewBid(load.id, bid.amount, bidCur)}
                                >
                                  <TrendingDown className="h-3.5 w-3.5" />
                                  {t('Teklif Yenile', 'Renew Bid')}
                                </Button>
                              </div>
                            </div>
                          );
                        })()}
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 3: Company Fleet Vehicle-Driver Assignment OR Independent Driver Won Trips */}
          {bidderTab === 'won-fleet' && isCompany && (
            <div className="space-y-6">
              <div className="space-y-3">
                <h2 className="text-base font-semibold text-foreground">
                  {t('Kazanılan İhaleler — Araç ve Sürücü Ata Paneli', 'Won Tenders — Assign Vehicle & Driver')}
                </h2>
                {companyWonLoads.length === 0 ? (
                  <Card>
                    <CardContent className="py-8 text-center text-sm text-muted-foreground">
                      {t('Henüz kazanılmış ihale bulunmuyor.', 'No won tenders yet.')}
                    </CardContent>
                  </Card>
                ) : (
                  companyWonLoads.map((load) => {
                    const assignedVehicle = load.assigned_vehicle_id
                      ? vehicleMap.get(load.assigned_vehicle_id)
                      : null;
                    const assignedDriver = load.assigned_driver_id
                      ? userMap.get(load.assigned_driver_id)
                      : null;
                    const winBid = state.bids.find((b) => b.id === load.accepted_bid_id);

                    return (
                      <Card key={load.id} className="border-primary/30">
                        <CardHeader className="pb-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-xs text-muted-foreground">
                              {load.request_code} · {statusLabel(load.status, lang)}
                            </span>
                            {winBid && (
                              <span className="text-sm font-bold text-primary tabular-nums">
                                {
                                  formatBidAmountWithConversion(
                                    winBid.amount,
                                    winBid.currency,
                                    winBid.convertedAmount,
                                    winBid.targetCurrency ?? load.currency
                                  ).combined
                                }
                              </span>
                            )}
                          </div>
                          <CardTitle className="text-base">
                            {load.origin} → {load.destination}
                          </CardTitle>
                          <CardDescription>
                            {load.cargo_info} · {load.weight.toLocaleString(numLocale)} kg ·{' '}
                            {t('Hedef Tarih', 'Target Date')}: {load.target_date}
                          </CardDescription>
                        </CardHeader>

                        <CardContent className="space-y-4">
                          {assignedVehicle && assignedDriver ? (
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs">
                              <div className="space-y-1">
                                <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                                  {t('Araç ve Sürücü Eşleştirildi', 'Vehicle & Driver Paired')}
                                </div>
                                <div className="text-foreground">
                                  <span className="font-mono font-bold mr-2">
                                    {assignedVehicle.plate_number}
                                  </span>
                                  ({assignedVehicle.model}) → <strong>{assignedDriver.name}</strong>
                                </div>
                                <div className="text-muted-foreground">
                                  {load.status === 'in_transit'
                                    ? t('Sürücü görevi teslim aldı ve yolda (in_transit).', 'Driver started shipment (in_transit).')
                                    : load.status === 'completed'
                                    ? t('Sevkiyat tamamlandı.', 'Shipment completed.')
                                    : t(
                                        'Sürücünün mobil ekranına "Yeni Atanan Sefer" kartı iletildi; onay bekleniyor.',
                                        'Driver received "New Assigned Trip" card; awaiting confirmation.'
                                      )}
                                </div>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="whitespace-nowrap"
                                onClick={() => handleSwitchUser(assignedDriver.id)}
                              >
                                <Users className="h-3.5 w-3.5" />
                                {t('Sürücü Ekranına Geç', 'View Driver Screen')}
                              </Button>
                            </div>
                          ) : (
                            (() => {
                              const pickedVeh = companyVehicles.find((v) => v.id === assignVehicleMap[load.id]) || null;
                              const pickedDrv = companyDrivers.find((d) => d.id === assignDriverMap[load.id]) || null;
                              const compliance = evaluateFleetAssignmentCompliance({
                                driver: pickedDrv
                                  ? {
                                      srcApproved: pickedDrv.srcApproved,
                                      psikoteknikApproved: pickedDrv.psikoteknikApproved,
                                      documentsVerified: Boolean(
                                        pickedDrv.srcApproved && pickedDrv.psikoteknikApproved
                                      ),
                                    }
                                  : null,
                                vehicle: pickedVeh
                                  ? {
                                      plate: pickedVeh.plate_number,
                                      brandModel: pickedVeh.model,
                                      vehicleType: pickedVeh.vehicle_type,
                                      loadCapacityKg: pickedVeh.capacity_kg ?? null,
                                    }
                                  : null,
                                load: {
                                  vehicleType: load.vehicle_type,
                                  weightKg: load.weight,
                                },
                              });
                              const isBlocked = Boolean((pickedVeh || pickedDrv) && !compliance.allowed);
                              return (
                                <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="text-sm font-semibold text-foreground">
                                      {t('Araç ve Sürücü Ata', 'Assign Vehicle and Driver')}
                                    </div>
                                    <span className="text-[11px] font-medium text-muted-foreground">
                                      {t('Gerekli Araç:', 'Required:')} {vehicleLabel(load.vehicle_type, lang)} ·{' '}
                                      {load.weight.toLocaleString(numLocale)} kg
                                    </span>
                                  </div>
                                  <div className="grid gap-3 md:grid-cols-3">
                                    <div className="space-y-1">
                                      <Label>{t('Şirket Aracı (Plaka)', 'Company Vehicle (Plate)')}</Label>
                                      <select
                                        value={assignVehicleMap[load.id] ?? ''}
                                        onChange={(e) =>
                                          setAssignVehicleMap((prev) => ({
                                            ...prev,
                                            [load.id]: e.target.value,
                                          }))
                                        }
                                        className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                                      >
                                        <option value="">{t('Araç seçin...', 'Select vehicle...')}</option>
                                        {companyVehicles.map((v) => (
                                          <option key={v.id} value={v.id}>
                                            {v.plate_number} · {v.model}
                                            {v.capacity_kg ? ` (${v.capacity_kg.toLocaleString(numLocale)} kg)` : ''} ({v.status})
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    <div className="space-y-1">
                                      <Label>{t('Şirket Sürücüsü (SRC / Psikoteknik)', 'Company Driver (SRC / Psychotech)')}</Label>
                                      <select
                                        value={assignDriverMap[load.id] ?? ''}
                                        onChange={(e) =>
                                          setAssignDriverMap((prev) => ({
                                            ...prev,
                                            [load.id]: e.target.value,
                                          }))
                                        }
                                        className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                                      >
                                        <option value="">{t('Sürücü seçin...', 'Select driver...')}</option>
                                        {companyDrivers.map((d) => {
                                          const docsOk = Boolean(d.srcApproved && d.psikoteknikApproved);
                                          return (
                                            <option key={d.id} value={d.id}>
                                              {d.name} · {docsOk ? '✓ SRC & Psikoteknik Onaylı' : '⚠ SRC/Psikoteknik Eksik'}
                                            </option>
                                          );
                                        })}
                                      </select>
                                    </div>

                                    <div className="flex items-end">
                                      <Button
                                        type="button"
                                        variant="hero"
                                        disabled={!pickedVeh || !pickedDrv || isBlocked}
                                        className="w-full whitespace-nowrap"
                                        onClick={() => handleCompanyAssign(load.id)}
                                      >
                                        <CheckCircle2 className="h-4 w-4" />
                                        {t('Eşleştir ve Sürücüye Gönder', 'Pair & Notify Driver')}
                                      </Button>
                                    </div>
                                  </div>

                                  {isBlocked && (
                                    <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs text-rose-900 space-y-1">
                                      <div className="flex items-center gap-1.5 font-bold text-rose-800">
                                        <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
                                        {t('Atama Kilitlendi — Kurumsal Uyumluluk Uyarısı', 'Assignment Locked — Compliance Warning')}
                                      </div>
                                      {compliance.errors.map((errText, idx) => (
                                        <p key={idx} className="pl-5 font-medium">
                                          • {errText}
                                        </p>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })()
                          )}
                        </CardContent>
                      </Card>
                    );
                  })
                )}
              </div>

              {/* Company Fleet Inventory */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">
                    {t('Şirket Filosu (Vehicles)', 'Company Fleet (Vehicles)')}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b bg-muted/40 text-muted-foreground">
                          <th className="px-3 py-2 font-medium">{t('Plaka', 'Plate')}</th>
                          <th className="px-3 py-2 font-medium">{t('Araç Tipi / Model', 'Type / Model')}</th>
                          <th className="px-3 py-2 font-medium">{t('Atanan Sürücü', 'Assigned Driver')}</th>
                          <th className="px-3 py-2 font-medium">{t('Durum', 'Status')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {companyVehicles.map((v) => (
                          <tr key={v.id}>
                            <td className="px-3 py-2.5 font-mono font-semibold text-foreground">
                              {v.plate_number}
                            </td>
                            <td className="px-3 py-2.5 text-muted-foreground">
                              {vehicleLabel(v.vehicle_type, lang)} · {v.model}
                            </td>
                            <td className="px-3 py-2.5 text-foreground">
                              {v.assigned_driver_id
                                ? userMap.get(v.assigned_driver_id)?.name ?? v.assigned_driver_id
                                : '—'}
                            </td>
                            <td className="px-3 py-2.5 font-medium">
                              <span
                                className={
                                  v.status === 'seferde'
                                    ? 'text-primary'
                                    : 'text-emerald-700 dark:text-emerald-400'
                                }
                              >
                                {v.status === 'seferde' ? t('Seferde', 'In Transit') : t('Boşta', 'Idle')}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {bidderTab === 'won-fleet' && isIndependentDriver && (
            <div className="space-y-4">
              {independentWonLoads.length === 0 ? (
                <Card>
                  <CardContent className="py-10 text-center text-sm text-muted-foreground">
                    {t(
                      'Henüz kazandığınız bir sefer bulunmuyor. Müşteri teklifinizi onayladığında burada görünür.',
                      'No won trips yet. Once a customer accepts your bid, it appears here.'
                    )}
                  </CardContent>
                </Card>
              ) : (
                independentWonLoads.map((load) => (
                  <Card key={load.id} className="border-primary/35">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="font-mono">{load.request_code}</span>
                        <span className="font-semibold text-primary">
                          {statusLabel(load.status, lang)}
                        </span>
                      </div>
                      <CardTitle className="text-lg">
                        {t('Yeni Atanan Sefer', 'New Assigned Trip')}: {load.origin} → {load.destination}
                      </CardTitle>
                      <CardDescription>
                        {load.cargo_info} · {load.weight.toLocaleString(numLocale)} kg ·{' '}
                        {activeUser.vehicleSummary}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-wrap items-center gap-3">
                      {load.status === 'assigned' && (
                        <Button
                          type="button"
                          variant="hero"
                          onClick={() => handleDriverStart(load.id)}
                        >
                          <Navigation className="h-4 w-4" />
                          {t('Görevi Teslim Al ve Başlat', 'Receive Job & Start Transit')}
                        </Button>
                      )}
                      {load.status === 'in_transit' && (
                        <Button
                          type="button"
                          variant="default"
                          onClick={() => handleDriverComplete(load.id)}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          {t('Teslimatı Tamamla', 'Complete Delivery')}
                        </Button>
                      )}
                      {load.status === 'completed' && (
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          {t('Sefer başarıyla tamamlandı.', 'Trip completed successfully.')}
                        </span>
                      )}
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== 4. COMPANY DRIVER MOBILE SCREEN ==================== */}
      {isCompanyDriver && (
        <div className="space-y-5">
          <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground flex flex-wrap items-center justify-between gap-2">
            <span>
              {t(
                'Şirket sürücüsü ekranındasınız. İhale teklifi şirket yöneticisi tarafından verilir; size atanan seferler anında aşağıya düşer.',
                'Company Driver view. Bidding is managed by your logistics company; assigned trips appear below immediately.'
              )}
            </span>
            {driverAlerts.length > 0 && (
              <span className="inline-flex items-center gap-1 font-semibold text-primary">
                <Bell className="h-3.5 w-3.5" />
                {driverAlerts.length} {t('bildirim', 'notifications')}
              </span>
            )}
          </div>

          {visibleLoads.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-12 text-center space-y-3">
                <Truck className="mx-auto h-8 w-8 text-muted-foreground/50" />
                <div className="text-sm font-semibold text-foreground">
                  {t('Henüz size atanmış aktif bir sefer bulunmuyor', 'No assigned trips yet')}
                </div>
                <p className="mx-auto max-w-md text-xs text-muted-foreground">
                  {t(
                    'Test etmek için üstten "Lojistik Şirketi" (Marmara Ekspres) rolüne geçin, "Araç ve Sürücü Ata & Filo" sekmesinden kazanılan TLP-103C42 ihalesine bir araç ve Kemal Arslan sürücüsünü atayın.',
                    'To test: switch to Logistics Company above, open Assign Vehicle & Driver, and pair a vehicle with Kemal Arslan on won load TLP-103C42.'
                  )}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    handleSwitchUser('usr-comp-1');
                    setBidderTab('won-fleet');
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {t('Lojistik Şirketi Atama Ekranına Git', 'Go to Company Assignment Screen')}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {visibleLoads.map((load) => {
                const veh = load.assigned_vehicle_id
                  ? vehicleMap.get(load.assigned_vehicle_id)
                  : null;
                return (
                  <Card
                    key={load.id}
                    className={
                      load.status === 'assigned'
                        ? 'border-2 border-primary bg-primary/5 shadow-sm'
                        : load.status === 'in_transit'
                        ? 'border-emerald-500/40 bg-emerald-500/5'
                        : 'border-border'
                    }
                  >
                    <CardHeader className="pb-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-primary">
                          {load.status === 'assigned'
                            ? t('Yeni Atanan Sefer', 'New Assigned Trip')
                            : load.status === 'in_transit'
                            ? t('Sevkiyat Devam Ediyor (in_transit)', 'Shipment In Transit')
                            : t('Tamamlanan Sefer', 'Completed Trip')}
                        </span>
                        <span className="font-mono text-muted-foreground">{load.request_code}</span>
                      </div>
                      <CardTitle className="mt-1 text-xl">
                        {load.origin} → {load.destination}
                      </CardTitle>
                      <CardDescription>
                        {load.cargo_info} · {load.weight.toLocaleString(numLocale)} kg ·{' '}
                        {t('Hedef Tarih', 'Target Date')}: {load.target_date}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {veh && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border bg-card px-3.5 py-2.5 text-xs">
                          <span className="font-mono text-sm font-bold text-foreground">
                            {veh.plate_number}
                          </span>
                          <span className="text-muted-foreground">{veh.model}</span>
                          <span className="text-muted-foreground">
                            {t('Araç Durumu', 'Vehicle Status')}: <strong>{veh.status}</strong>
                          </span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-3">
                        {load.status === 'assigned' && (
                          <Button
                            type="button"
                            variant="hero"
                            onClick={() => handleDriverStart(load.id)}
                          >
                            <Navigation className="h-4 w-4" />
                            {t('Görevi Teslim Al ve Başlat', 'Receive Job & Start Transit')}
                          </Button>
                        )}
                        {load.status === 'in_transit' && (
                          <>
                            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              {t('Sevkiyat aktif (in_transit) · GPS paylaşımı açık', 'In transit · GPS active')}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => handleDriverComplete(load.id)}
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              {t('Teslimatı Tamamla', 'Complete Delivery')}
                            </Button>
                          </>
                        )}
                        {load.status === 'completed' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-4 w-4" />
                            {t('Teslimat tamamlandı ve araç tekrar boşta.', 'Completed and vehicle returned to idle.')}
                          </span>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Çift Taraflı Dijital Onay & Türkçe PDF İhale Dosyası Modalı */}
      <ContractApprovalModal
        contract={activeContract}
        open={Boolean(activeContract)}
        onOpenChange={(open) => {
          if (!open) setActiveContractId(null);
        }}
        currentUserId={activeUser.id}
        canApproveAsCustomer={Boolean(activeContract && activeContract.customerId === activeUser.id)}
        canApproveAsCarrier={Boolean(activeContract && activeContract.carrierId === activeUser.id)}
        signing={signingContract}
        onApprove={handleApproveAuctionContract}
      />
    </div>
  );
}
