import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Check, Clock, Star, TrendingDown, Truck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';
import { offerStatusLabel } from '@/lib/constants';
import {
  getLiveRankMessage,
  getRankBadgeClasses,
  isCompanyDriverProfile,
} from '@/lib/identifiers';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { getCurrencySymbol, normalizeCurrency, type AppCurrency } from '@/lib/currency';
import { formatBidAmountWithConversion } from '@/lib/exchange-rates';
import { getPaymentBadgeClasses, getPaymentBadgeLabel } from '@/lib/payment-terms';
import { toast } from 'sonner';

interface OfferRow {
  id: string;
  requestId: string;
  requestCode?: string;
  loadTitle: string;
  loadStatus?: string;
  pickupAddress?: string;
  deliveryAddress?: string;
  targetDate?: string | null;
  paymentMethod?: string | null;
  paymentTerm?: string | null;
  carrierId?: string;
  carrierName?: string;
  carrierCompany?: string | null;
  bidderRole?: 'company' | 'driver';
  bidderRating?: number;
  estimatedDelivery?: string | null;
  vehiclePlate?: string | null;
  vehicleBrandModel?: string | null;
  rank?: number | null;
  totalBids?: number;
  totalForLoad?: number;
  leaderAmount?: number | null;
  isBestPrice?: boolean;
  price: number;
  currency?: AppCurrency;
  targetCurrency?: AppCurrency;
  exchangeRate?: number;
  convertedAmount?: number;
  counterPrice: number | null;
  counterBy: string | null;
  message: string | null;
  status: string;
  createdAt?: string;
}

export function OffersPage({ mode }: { mode: 'incoming' | 'mine' }) {
  const { dbUser } = useAuth();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [renewMap, setRenewMap] = useState<Record<string, string>>({});
  const isCompanyDriver = isCompanyDriverProfile(dbUser);

  const { data: offers = [], isLoading } = useQuery({
    queryKey: ['offers', mode],
    queryFn: () =>
      apiFetch<OfferRow[]>(mode === 'incoming' ? '/api/offers/incoming' : '/api/offers/mine'),
    enabled: !(mode === 'mine' && isCompanyDriver),
  });

  // Group incoming offers by load so customers compare bids cheapest-first per load
  const groupedIncoming = useMemo(() => {
    if (mode !== 'incoming') return [];
    const map = new Map<
      string,
      {
        requestId: string;
        requestCode?: string;
        loadTitle: string;
        pickupAddress?: string;
        deliveryAddress?: string;
        targetDate?: string | null;
        paymentMethod?: string | null;
        paymentTerm?: string | null;
        items: OfferRow[];
      }
    >();
    for (const o of offers) {
      const existing = map.get(o.requestId);
      if (existing) {
        existing.items.push(o);
      } else {
        map.set(o.requestId, {
          requestId: o.requestId,
          requestCode: o.requestCode,
          loadTitle: o.loadTitle,
          pickupAddress: o.pickupAddress,
          deliveryAddress: o.deliveryAddress,
          targetDate: o.targetDate,
          paymentMethod: o.paymentMethod,
          paymentTerm: o.paymentTerm,
          items: [o],
        });
      }
    }
    return Array.from(map.values());
  }, [mode, offers]);

  if (mode === 'mine' && isCompanyDriver) {
    return (
      <div className="container mx-auto max-w-3xl px-4 py-8">
        <Card>
          <CardHeader>
            <CardTitle>{t('Yetkisiz Erişim', 'Restricted Access')}</CardTitle>
            <CardDescription>
              {t(
                'Taşıyıcı lojistik şirketine bağlı sürücü hesapları ilanlara teklif veremez; talepleri yalnızca görüntüleyebilir.',
                'Drivers linked to a logistics company cannot submit bids; they can only view load requests.'
              )}
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const handleDecision = async (id: string, status: 'accepted' | 'rejected', fallbackRequestId?: string) => {
    try {
      const result = await apiFetch<{
        ok?: boolean;
        requestId?: string;
        tripCode?: string | null;
        contractId?: string | null;
      }>(`/api/offers/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success(
        status === 'accepted'
          ? result?.tripCode
            ? `Teklif onaylandı (Trip_ID: ${result.tripCode}). Emanet (Escrow) ödeme sayfasına yönlendiriliyorsunuz.`
            : 'Teklif onaylandı. Emanet (Escrow) ödeme sayfasına yönlendiriliyorsunuz.'
          : t('Teklif reddedildi.', 'Offer rejected.')
      );
      qc.invalidateQueries({ queryKey: ['offers'] });
      qc.invalidateQueries({ queryKey: ['loads'] });
      qc.invalidateQueries({ queryKey: ['contracts'] });
      const targetLoadId = result?.requestId || fallbackRequestId;
      if (status === 'accepted' && targetLoadId) {
        navigate(`/odeme/${encodeURIComponent(targetLoadId)}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('İşlem başarısız.', 'Action failed.'));
    }
  };

  const handleRenewBid = async (offer: OfferRow) => {
    const val = Number(renewMap[offer.id]);
    if (!val || val <= 0) {
      toast.error(t('Geçerli bir yeni teklif tutarı girin.', 'Enter a valid new bid amount.'));
      return;
    }
    if (mode === 'mine' && val >= offer.price) {
      toast.error(
        t(
          'Ters açık artırmada sıranızı yükseltmek için mevcut teklifinizden daha düşük bir fiyat girin.',
          'Enter a price lower than your current bid to improve your rank.'
        )
      );
      return;
    }
    try {
      await apiFetch(`/api/offers/${offer.id}/counter`, {
        method: 'PATCH',
        body: JSON.stringify({
          counterPrice: val,
          currency: normalizeCurrency(offer.currency, 'TRY'),
        }),
      });
      toast.success(
        mode === 'mine'
          ? t('Teklifiniz yenilendi ve ihale sıranız güncellendi.', 'Your bid has been lowered and rank updated.')
          : t('Karşı teklif gönderildi.', 'Counter-offer sent.')
      );
      setRenewMap((prev) => ({ ...prev, [offer.id]: '' }));
      qc.invalidateQueries({ queryKey: ['offers'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Teklif güncellenemedi.', 'Could not update bid.'));
    }
  };

  return (
    <div className="container mx-auto max-w-4xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {mode === 'incoming'
            ? t('Gelen Teklifler (Ters İhale Sıralaması)', 'Incoming Bids (Reverse Auction)')
            : t('Tekliflerim & Canlı Sıra Takibi', 'My Bids & Live Auction Rank')}
        </h1>
        <p className="text-sm text-muted-foreground">
          {mode === 'incoming'
            ? t(
                'İlanlarınıza gelen teklifler ucuzdan pahalıya sıralanır. 1. sıradaki en düşük fiyat "En İyi Fiyat" etiketiyle vurgulanır.',
                'Incoming offers are ranked lowest-first. The #1 lowest offer is highlighted as Best Price.'
              )
            : t(
                'Rakip kimliklerini görmeden ihalelerdeki anlık sıranızı takip edin ve teklif yenileyerek 1. sıraya yükselin.',
                'Track your live auction rank privately and renew your bid to climb to #1.'
              )}
        </p>
      </div>

      {isLoading ? (
        <div className="text-sm text-muted-foreground">{t('Yükleniyor...', 'Loading...')}</div>
      ) : offers.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            {t('Henüz teklif kaydı bulunmuyor.', 'No offer records found yet.')}
          </CardContent>
        </Card>
      ) : mode === 'incoming' ? (
        <div className="space-y-5">
          {groupedIncoming.map((group) => (
            <Card key={group.requestId}>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono">
                      {t('Talep ID', 'Request ID')}: {group.requestCode}
                    </span>
                    <span
                      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getPaymentBadgeClasses(
                        group.paymentMethod,
                        group.paymentTerm
                      )}`}
                    >
                      {getPaymentBadgeLabel(
                        group.paymentMethod,
                        group.paymentTerm,
                        lang === 'en' ? 'en' : 'tr'
                      )}
                    </span>
                  </div>
                  {group.targetDate && (
                    <span>
                      {t('Hedef Tarih', 'Target Date')}: {group.targetDate}
                    </span>
                  )}
                </div>
                <CardTitle className="text-base">{group.loadTitle}</CardTitle>
                {group.pickupAddress && group.deliveryAddress && (
                  <CardDescription>
                    {group.pickupAddress} → {group.deliveryAddress}
                  </CardDescription>
                )}
              </CardHeader>
              <CardContent className="space-y-3">
                {group.items.map((o) => {
                  const rank = o.rank ?? 1;
                  const canAccept = o.status === 'pending' && (o.loadStatus ?? 'open') === 'open';
                  return (
                    <div
                      key={o.id}
                      className={`rounded-xl border p-4 space-y-2 ${
                        o.status === 'accepted'
                          ? 'border-emerald-500/45 bg-emerald-500/5'
                          : o.isBestPrice
                          ? 'border-emerald-500/35 bg-emerald-500/[0.03]'
                          : 'border-border bg-card'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-bold tabular-nums ${getRankBadgeClasses(
                                rank
                              )}`}
                            >
                              {rank}. {t('Sıra', 'Place')}
                            </span>
                            {o.isBestPrice && o.status !== 'rejected' && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                                <Award className="h-3 w-3" />
                                {t('En İyi Fiyat', 'Best Price')}
                              </span>
                            )}
                            <span className="text-xs text-muted-foreground">
                              {o.bidderRole === 'driver'
                                ? t('Bireysel Sürücü', 'Independent Driver')
                                : t('Lojistik Şirketi', 'Logistics Company')}
                            </span>
                            {typeof o.bidderRating === 'number' && (
                              <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-foreground tabular-nums">
                                <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                                {o.bidderRating.toFixed(1)}
                              </span>
                            )}
                            <span className="text-xs font-medium text-muted-foreground">
                              · {offerStatusLabel(o.status, lang)}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-baseline gap-2">
                            {(() => {
                              const bidFmt = formatBidAmountWithConversion(
                                o.price,
                                o.currency,
                                o.convertedAmount,
                                o.targetCurrency
                              );
                              return (
                                <span className="text-lg font-bold text-foreground tabular-nums">
                                  {bidFmt.primary}
                                  {bidFmt.secondary && (
                                    <span className="ml-1.5 text-xs font-medium text-muted-foreground">
                                      (≈ {bidFmt.secondary})
                                    </span>
                                  )}
                                </span>
                              );
                            })()}
                            <span className="text-sm text-muted-foreground">
                              · {o.carrierCompany || o.carrierName}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                            {(o.vehiclePlate || o.vehicleBrandModel) && (
                              <span className="inline-flex items-center gap-1">
                                <Truck className="h-3.5 w-3.5" />
                                {[o.vehiclePlate, o.vehicleBrandModel].filter(Boolean).join(' · ')}
                              </span>
                            )}
                            {o.estimatedDelivery && (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5" />
                                {t('Tahmini Teslim', 'Est. Delivery')}: {o.estimatedDelivery}
                              </span>
                            )}
                          </div>

                          {o.message && <p className="text-xs text-muted-foreground">{o.message}</p>}
                        </div>

                        {canAccept && (
                          <div className="flex items-center gap-2 shrink-0">
                            <Button
                              size="sm"
                              variant={o.isBestPrice ? 'hero' : 'default'}
                              className="whitespace-nowrap"
                              onClick={() => handleDecision(o.id, 'accepted', o.requestId)}
                            >
                              <Check className="h-4 w-4" />
                              {t('Onayla ve Ödemeye Geç', 'Approve & Checkout')}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleDecision(o.id, 'rejected', o.requestId)}
                            >
                              <X className="h-4 w-4" /> {t('Reddet', 'Reject')}
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {offers.map((o) => {
            const rank = o.rank ?? null;
            const totalBids = o.totalBids ?? 1;
            const isOpenPending = o.status === 'pending' && (o.loadStatus ?? 'open') === 'open';
            return (
              <Card key={o.id}>
                <CardContent className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {rank !== null && o.status !== 'rejected' && o.status !== 'withdrawn' && (
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-bold tabular-nums ${getRankBadgeClasses(
                              rank
                            )}`}
                          >
                            {rank}. {t('Sıra', 'Place')}
                          </span>
                        )}
                        <span className="font-mono text-xs text-muted-foreground">
                          {o.requestCode}
                        </span>
                        <span className="text-xs font-medium text-muted-foreground">
                          · {offerStatusLabel(o.status, lang)}
                        </span>
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getPaymentBadgeClasses(
                            o.paymentMethod,
                            o.paymentTerm
                          )}`}
                        >
                          {getPaymentBadgeLabel(
                            o.paymentMethod,
                            o.paymentTerm,
                            lang === 'en' ? 'en' : 'tr'
                          )}
                        </span>
                      </div>

                      <div className="font-semibold text-foreground">{o.loadTitle}</div>
                      {o.pickupAddress && o.deliveryAddress && (
                        <div className="text-xs text-muted-foreground">
                          {o.pickupAddress} → {o.deliveryAddress}
                        </div>
                      )}
                      {o.estimatedDelivery && (
                        <div className="text-xs text-muted-foreground">
                          {t('Tahmini Teslim', 'Est. Delivery')}: {o.estimatedDelivery}
                        </div>
                      )}
                      {o.message && <p className="text-xs text-muted-foreground">{o.message}</p>}
                    </div>

                    <div className="text-right space-y-1">
                      {(() => {
                        const bidFmt = formatBidAmountWithConversion(
                          o.price,
                          o.currency,
                          o.convertedAmount,
                          o.targetCurrency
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
                      {rank !== null && o.status === 'pending' && (
                        <div className="text-xs font-medium text-foreground">
                          {getLiveRankMessage(
                            rank,
                            totalBids,
                            o.convertedAmount ?? o.price,
                            o.leaderAmount ?? null,
                            lang
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {isOpenPending && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
                      <span className="text-xs text-muted-foreground">
                        {rank === 1
                          ? t(
                              'Şu an 1. sıradasınız. İsterseniz teklifinizi daha da güçlendirebilirsiniz.',
                              'You are currently #1. You can still lower your offer if needed.'
                            )
                          : t(
                              'Teklifinizi düşürerek 1. sıraya yükselmeyi deneyin:',
                              'Lower your bid to climb to #1:'
                            )}
                      </span>
                      <div className="flex items-center gap-2">
                        <Input
                          type="number"
                          min="1"
                          step="any"
                          max={o.price - 1}
                          value={renewMap[o.id] ?? ''}
                          onChange={(e) =>
                            setRenewMap((prev) => ({ ...prev, [o.id]: e.target.value }))
                          }
                          placeholder={t(
                            `Yeni tutar (${getCurrencySymbol(o.currency)})`,
                            `New price (${getCurrencySymbol(o.currency)})`
                          )}
                          className="h-8 w-40"
                        />
                        <Button
                          size="sm"
                          variant="hero"
                          className="whitespace-nowrap"
                          onClick={() => handleRenewBid(o)}
                        >
                          <TrendingDown className="h-3.5 w-3.5" />
                          {t('Teklif Yenile', 'Renew Bid')}
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
