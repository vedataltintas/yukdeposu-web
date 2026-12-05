import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Loader2,
  MapPin,
  MessageSquare,
  Package,
  PlusCircle,
  Send,
  Check,
  X,
  Search,
  Truck,
  Handshake,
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
import { DeliveryGoogleMap } from '@/components/DeliveryGoogleMap';
import type { ResolvedDeliveryLocation } from '@/components/DeliveryGoogleMap';
import { MapTracker } from '@/components/MapTracker';
import { apiFetch } from '@/lib/api';
import {
  LOAD_VEHICLE_TYPES,
  offerStatusLabel,
  statusLabel,
  vehicleLabel,
} from '@/lib/constants';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { toast } from 'sonner';

interface LoadItem {
  id: string;
  customerId: string;
  assignedCarrierId: string | null;
  title: string;
  description: string | null;
  vehicleType: string;
  pickupAddress: string;
  deliveryAddress: string;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  weightKg: number | null;
  lengthCm?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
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
    carrierId: string;
    carrierName: string;
    carrierCompany: string | null;
    price: number;
    counterPrice: number | null;
    counterBy: string | null;
    message: string | null;
    status: string;
  }>;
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
    vehiclePlate: string | null;
    vehicleModel: string | null;
    driverName: string | null;
    driverPhone: string | null;
    notes: string | null;
  } | null;
}

export function LoadsPage({ mode = 'list' }: { mode?: 'list' | 'create' }) {
  const { dbUser } = useAuth();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();
  const numLocale = lang === 'en' ? 'en-US' : 'tr-TR';

  const parseScopeParam = (val: string | null): 'all' | 'open' | 'mine' | 'active' | 'completed' => {
    if (val === 'open' || val === 'mine' || val === 'active' || val === 'completed' || val === 'all') {
      return val;
    }
    return 'all';
  };

  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get('load'));
  const [mapModalLoad, setMapModalLoad] = useState<LoadItem | null>(null);
  const [scope, setScope] = useState<'all' | 'open' | 'mine' | 'active' | 'completed'>(() =>
    parseScopeParam(searchParams.get('scope'))
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('');
  const offerInputRef = useRef<HTMLInputElement | null>(null);
  const isCustomer = dbUser?.role === 'musteri';
  const canBidRole =
    dbUser?.role === 'tasiyici' || dbUser?.role === 'surucu' || dbUser?.role === 'admin';

  const scopeParam = searchParams.get('scope');
  const loadParam = searchParams.get('load');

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
  const [vehicleType, setVehicleType] = useState<string>(LOAD_VEHICLE_TYPES[0].value);
  const [loadModes, setLoadModes] = useState<Array<'komple' | 'parsiyel'>>([]);
  const [pickupAddress, setPickupAddress] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryLocation, setDeliveryLocation] = useState<ResolvedDeliveryLocation | null>(null);
  const [weightKg, setWeightKg] = useState('');
  const [palletCount, setPalletCount] = useState('');
  const [lengthCm, setLengthCm] = useState('');
  const [widthCm, setWidthCm] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const toggleLoadMode = (modeKey: 'komple' | 'parsiyel') => {
    setLoadModes((prev) =>
      prev.includes(modeKey) ? prev.filter((m) => m !== modeKey) : [...prev, modeKey]
    );
  };

  const handleDeliveryLocationChange = useCallback((loc: ResolvedDeliveryLocation | null) => {
    setDeliveryLocation(loc);
  }, []);

  // Offer & Negotiation & Message forms
  const [offerPrice, setOfferPrice] = useState('');
  const [offerMessage, setOfferMessage] = useState('');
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

      await apiFetch('/api/loads', {
        method: 'POST',
        body: JSON.stringify({
          title,
          vehicleType,
          pickupAddress,
          deliveryAddress,
          deliveryLat: deliveryLocation?.lat ?? null,
          deliveryLng: deliveryLocation?.lng ?? null,
          weightKg: weightKg ? Number(weightKg) : null,
          lengthCm: lengthCm ? Number(lengthCm) : null,
          widthCm: widthCm ? Number(widthCm) : null,
          heightCm: heightCm ? Number(heightCm) : null,
          description: combinedDescription,
        }),
      });
      toast.success(t('Yük ilanı oluşturuldu.', 'Load request published.'));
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
      await apiFetch(`/api/loads/${selectedId}/offers`, {
        method: 'POST',
        body: JSON.stringify({
          price: Number(offerPrice),
          message: offerMessage,
        }),
      });
      toast.success(t('Teklifiniz gönderildi.', 'Your offer has been submitted.'));
      setOfferPrice('');
      setOfferMessage('');
      qc.invalidateQueries({ queryKey: ['load-detail', selectedId] });
      qc.invalidateQueries({ queryKey: ['loads'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Teklif gönderilemedi.', 'Failed to send offer.')
      );
    } finally {
      setSubmittingOffer(false);
    }
  };

  const handleOfferDecision = async (offerId: string, status: 'accepted' | 'rejected') => {
    try {
      await apiFetch(`/api/offers/${offerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success(
        status === 'accepted'
          ? t('Teklif kabul edildi ve sözleşme oluşturuldu.', 'Offer accepted and contract created.')
          : t('Teklif reddedildi.', 'Offer rejected.')
      );
      qc.invalidateQueries({ queryKey: ['load-detail', selectedId] });
      qc.invalidateQueries({ queryKey: ['loads'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('İşlem başarısız.', 'Action failed.'));
    }
  };

  const handleCounterOffer = async (offerId: string) => {
    const val = Number(counterOfferMap[offerId]);
    if (!val || val <= 0) {
      toast.error(t('Geçerli bir karşı teklif tutarı girin.', 'Enter a valid counter-offer amount.'));
      return;
    }
    try {
      await apiFetch(`/api/offers/${offerId}/counter`, {
        method: 'PATCH',
        body: JSON.stringify({ counterPrice: val }),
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
            <CardTitle>{t('Yeni Yük İlanı Oluştur', 'Create New Load Request')}</CardTitle>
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
                  <Input
                    id="load-pickup"
                    required
                    value={pickupAddress}
                    onChange={(e) => setPickupAddress(e.target.value)}
                    placeholder={t('İl / İlçe / Depo', 'City / District / Warehouse')}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="load-delivery">{t('Teslimat Adresi *', 'Delivery Address *')}</Label>
                  <Input
                    id="load-delivery"
                    required
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder={t('İl / İlçe / Adres', 'City / District / Address')}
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

                <div className="space-y-1.5">
                  <Label htmlFor="load-desc">{t('Açıklama', 'Description')}</Label>
                  <Textarea
                    id="load-desc"
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t(
                      'Palet sayısı, yük ölçüleri, yükleme saati, paketleme veya ek gereksinimler',
                      'Pallet count, cargo dimensions, loading window, packaging, or special instructions'
                    )}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label>{t('Teslimat Adresi Haritası (Google Maps)', 'Delivery Address Map (Google Maps)')}</Label>
                <DeliveryGoogleMap
                  address={deliveryAddress}
                  interactive
                  heightClass="h-[280px]"
                  title={t('Teslimat Adresi', 'Delivery Address')}
                  onLocationChange={handleDeliveryLocationChange}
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
                  'Yalnızca kendi oluşturduğunuz yük taleplerini görüntüleyin, gelen teklifleri karşılaştırın ve sevkiyatları takip edin.',
                  'View your own load requests, compare incoming bids, and track shipments.'
                )
              : t(
                  'Vitrindeki ihaleleri filtreleyin, açık ilanlara teklif verin ve pazarlık yapın.',
                  'Filter showcase tenders, submit offers on open loads, and negotiate directly.'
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
            placeholder={t('Başlık veya şehir ara...', 'Search title or city...')}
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
                          ? ` · ${t('En düşük', 'Lowest')} ${item.lowestOffer.toLocaleString(numLocale)} TL`
                          : ''}
                      </span>
                    </div>
                    <div className="mt-1 font-semibold text-foreground">{item.title}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {item.pickupAddress} → {item.deliveryAddress}
                    </div>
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
                    <CardTitle>{detail.load.title}</CardTitle>
                    <CardDescription>
                      {detail.load.pickupAddress} → {detail.load.deliveryAddress}
                      {detail.load.weightKg ? ` (${detail.load.weightKg} kg)` : ''}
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
                {detail.load.description && (
                  <p className="whitespace-pre-line text-sm text-muted-foreground">
                    {detail.load.description}
                  </p>
                )}

                {detail.load.assignedCarrierId && (
                  <div className="rounded-lg border bg-muted/20 p-4 space-y-1.5 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-sm text-foreground">
                      <Truck className="h-4 w-4 text-primary" />{' '}
                      {t('Atanan Taşıyıcı & Filo Kartı', 'Assigned Carrier & Fleet Card')}
                    </div>
                    <div>
                      {t('Taşıyıcı', 'Carrier')}:{' '}
                      <span className="font-medium">
                        {detail.load.carrierCompany || detail.load.carrierName}
                      </span>
                      {detail.load.carrierPhone ? ` · ${detail.load.carrierPhone}` : ''}
                    </div>
                    {detail.assignment && (
                      <div className="text-muted-foreground">
                        {detail.assignment.vehiclePlate && (
                          <span>
                            {t('Araç', 'Vehicle')}: {detail.assignment.vehiclePlate} (
                            {detail.assignment.vehicleModel || '-'}) ·{' '}
                          </span>
                        )}
                        {detail.assignment.driverName && (
                          <span>
                            {t('Sürücü', 'Driver')}: {detail.assignment.driverName}{' '}
                            {detail.assignment.driverPhone || ''}
                          </span>
                        )}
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

                {(dbUser?.role === 'admin' ||
                  detail.load.customerId === dbUser?.id ||
                  detail.load.assignedCarrierId === dbUser?.id) &&
                  detail.load.status !== 'open' && (
                    <div className="flex flex-wrap items-center gap-2 border-t pt-4">
                      <span className="text-xs font-medium text-muted-foreground">
                        {t('Durum Güncelle:', 'Update Status:')}
                      </span>
                      {(['assigned', 'in_transit', 'completed', 'cancelled'] as const).map((st) => (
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
                    <form onSubmit={handleSubmitOffer} className="space-y-3 rounded-lg border p-4 bg-muted/20">
                      <div className="text-sm font-semibold">{t('Teklif Ver', 'Submit a Bid')}</div>
                      <div className="grid gap-3 md:grid-cols-3">
                        <Input
                          ref={offerInputRef}
                          type="number"
                          required
                          min="1"
                          value={offerPrice}
                          onChange={(e) => setOfferPrice(e.target.value)}
                          placeholder={t('Fiyat (TL)', 'Price (TL)')}
                        />
                        <Input
                          className="md:col-span-2"
                          value={offerMessage}
                          onChange={(e) => setOfferMessage(e.target.value)}
                          placeholder={t(
                            'Not (ör. Yarın sabah yükleyebiliriz)',
                            'Note (e.g. Ready for pickup tomorrow morning)'
                          )}
                        />
                      </div>
                      <Button type="submit" size="sm" disabled={submittingOffer}>
                        {t('Teklif Ver', 'Place Bid')}
                      </Button>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/25 p-4">
                      <div className="space-y-0.5">
                        <div className="text-sm font-semibold text-foreground">
                          {statusLabel(detail.load.status, lang)}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {t(
                            'Bu ihale taşımaya döndüğü için vitrinde görüntülenir ancak yeni tekliflere kapalıdır.',
                            'This tender has transitioned to active transit and is no longer accepting new bids.'
                          )}
                        </p>
                      </div>
                      <Button type="button" size="sm" variant="secondary" disabled className="opacity-60">
                        {t('Teklif Ver', 'Place Bid')}
                      </Button>
                    </div>
                  )
                )}

                <div className="space-y-2 border-t pt-4">
                  <div className="text-sm font-semibold">
                    {t('Teklif Sıralaması & Pazarlık', 'Ranked Bids & Negotiation')} ({detail.offers.length})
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
                          <div key={o.id} className="space-y-2 rounded-lg border p-3 text-sm">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <div className="text-xs text-muted-foreground">
                                  {t('Sıra', 'Rank')} #{o.rank} · {offerStatusLabel(o.status, lang)}
                                </div>
                                <div className="font-semibold tabular-nums">
                                  {o.price.toLocaleString(numLocale)} TL ·{' '}
                                  <span className="font-normal text-muted-foreground">
                                    {o.carrierCompany || o.carrierName}
                                  </span>
                                </div>
                                {o.counterPrice !== null && (
                                  <div className="text-xs font-medium text-primary tabular-nums">
                                    {t('Karşı Teklif', 'Counter-Offer')}:{' '}
                                    {o.counterPrice.toLocaleString(numLocale)} TL
                                  </div>
                                )}
                                {o.message && (
                                  <div className="text-xs text-muted-foreground">{o.message}</div>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                {canAccept && (
                                  <Button
                                    size="sm"
                                    onClick={() => handleOfferDecision(o.id, 'accepted')}
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    {customerCountered
                                      ? t('Karşı Teklifi Onayla', 'Accept Counter-Offer')
                                      : t('Kabul Et', 'Accept')}
                                  </Button>
                                )}
                                {o.status === 'pending' &&
                                  (detail.load.customerId === dbUser?.id ||
                                    dbUser?.role === 'admin') && (
                                    <Button
                                      size="sm"
                                      variant="outline"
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
                                  className="h-8 text-xs"
                                  value={counterOfferMap[o.id] ?? ''}
                                  onChange={(e) =>
                                    setCounterOfferMap((prev) => ({
                                      ...prev,
                                      [o.id]: e.target.value,
                                    }))
                                  }
                                  placeholder={t(
                                    'Pazarlık / karşı teklif (TL)',
                                    'Negotiate / counter-offer (TL)'
                                  )}
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleCounterOffer(o.id)}
                                >
                                  <Handshake className="h-3.5 w-3.5" />{' '}
                                  {t('Pazarlık Yap', 'Counter')}
                                </Button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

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
              initialLat={mapModalLoad.deliveryLat}
              initialLng={mapModalLoad.deliveryLng}
              title={mapModalLoad.title}
              heightClass="h-[380px]"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
