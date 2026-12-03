import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Check, X, Undo2, Handshake } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';
import { offerStatusLabel } from '@/lib/constants';
import { useLanguage } from '@/hooks/useLanguage';
import { toast } from 'sonner';

interface IncomingOffer {
  id: string;
  requestId: string;
  loadTitle: string;
  carrierId: number;
  carrierName: string;
  carrierCompany: string | null;
  price: number;
  counterPrice: number | null;
  counterBy: number | null;
  message: string | null;
  status: string;
}

interface MyOffer {
  id: string;
  requestId: string;
  loadTitle: string;
  pickupAddress: string;
  deliveryAddress: string;
  price: number;
  counterPrice: number | null;
  counterBy: number | null;
  message: string | null;
  status: string;
}

export function OffersPage({ mode }: { mode: 'incoming' | 'mine' }) {
  const { lang, t } = useLanguage();
  const qc = useQueryClient();
  const [counterMap, setCounterMap] = useState<Record<string, string>>({});
  const numLocale = lang === 'en' ? 'en-US' : 'tr-TR';

  const { data: incoming = [], isLoading: loadingIncoming } = useQuery({
    queryKey: ['offers-incoming'],
    queryFn: () => apiFetch<IncomingOffer[]>('/api/offers/incoming'),
    enabled: mode === 'incoming',
  });

  const { data: mine = [], isLoading: loadingMine } = useQuery({
    queryKey: ['offers-mine'],
    queryFn: () => apiFetch<MyOffer[]>('/api/offers/mine'),
    enabled: mode === 'mine',
  });

  const handleAction = async (
    offerId: string,
    status: 'accepted' | 'rejected' | 'withdrawn'
  ) => {
    try {
      await apiFetch(`/api/offers/${offerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success(
        status === 'accepted'
          ? t('Teklif kabul edildi ve sözleşme oluşturuldu.', 'Offer accepted and contract created.')
          : t('Teklif güncellendi.', 'Offer updated.')
      );
      qc.invalidateQueries({ queryKey: ['offers-incoming'] });
      qc.invalidateQueries({ queryKey: ['offers-mine'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('İşlem başarısız.', 'Action failed.'));
    }
  };

  const handleCounter = async (offerId: string) => {
    const val = Number(counterMap[offerId]);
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
      setCounterMap((prev) => ({ ...prev, [offerId]: '' }));
      qc.invalidateQueries({ queryKey: ['offers-incoming'] });
      qc.invalidateQueries({ queryKey: ['offers-mine'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Karşı teklif gönderilemedi.', 'Failed to send counter-offer.')
      );
    }
  };

  if (mode === 'incoming') {
    return (
      <div className="container mx-auto px-4 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {t('Gelen Teklifler', 'Incoming Offers')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t(
              'Yük ilanlarınıza taşıyıcılardan gelen teklifleri değerlendirin ve pazarlık yapın.',
              'Review and negotiate offers received from carriers on your load requests.'
            )}
          </p>
        </div>

        {loadingIncoming ? (
          <div className="text-sm text-muted-foreground">{t('Yükleniyor...', 'Loading...')}</div>
        ) : incoming.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              {t('Henüz gelen teklif yok.', 'No incoming offers yet.')}
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {incoming.map((o) => {
              const awaitingCarrierCounter =
                o.counterPrice !== null && o.counterBy !== o.carrierId;
              return (
                <Card key={o.id}>
                  <CardHeader className="pb-2">
                    <div className="text-xs text-muted-foreground">
                      {offerStatusLabel(o.status, lang)}
                    </div>
                    <CardTitle className="text-base">{o.loadTitle}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <div className="font-bold text-lg tabular-nums">
                      {o.price.toLocaleString(numLocale)} TL
                    </div>
                    {o.counterPrice !== null && (
                      <div className="text-xs font-medium text-primary tabular-nums">
                        {t('Karşı Teklif', 'Counter-Offer')}: {o.counterPrice.toLocaleString(numLocale)} TL
                      </div>
                    )}
                    <div className="text-xs text-muted-foreground">
                      {t('Taşıyıcı', 'Carrier')}: {o.carrierCompany || o.carrierName}
                    </div>
                    {o.message && <p className="text-xs text-muted-foreground">{o.message}</p>}
                    {o.status === 'pending' && (
                      <div className="space-y-2 pt-2 border-t">
                        <div className="flex flex-wrap gap-2">
                          {!awaitingCarrierCounter && (
                            <Button size="sm" onClick={() => handleAction(o.id, 'accepted')}>
                              <Check className="h-3.5 w-3.5" /> {t('Kabul Et', 'Accept')}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleAction(o.id, 'rejected')}
                          >
                            <X className="h-3.5 w-3.5" /> {t('Reddet', 'Reject')}
                          </Button>
                        </div>
                        <div className="flex gap-2">
                          <Input
                            type="number"
                            min="1"
                            className="h-8 text-xs"
                            value={counterMap[o.id] ?? ''}
                            onChange={(e) =>
                              setCounterMap((p) => ({ ...p, [o.id]: e.target.value }))
                            }
                            placeholder={t('Karşı teklif (TL)', 'Counter-offer (TL)')}
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleCounter(o.id)}
                          >
                            <Handshake className="h-3.5 w-3.5" /> {t('Gönder', 'Send')}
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

  return (
    <div className="container mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t('Tekliflerim', 'My Offers')}</h1>
        <p className="text-sm text-muted-foreground">
          {t(
            'Açık ilanlara verdiğiniz taşıma tekliflerinin ve karşı tekliflerin durumunu takip edin.',
            'Track the status of your freight bids and counter-offers.'
          )}
        </p>
      </div>

      {loadingMine ? (
        <div className="text-sm text-muted-foreground">{t('Yükleniyor...', 'Loading...')}</div>
      ) : mine.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            {t('Henüz verdiğiniz bir teklif yok.', 'You have not placed any offers yet.')}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {mine.map((o) => (
            <Card key={o.id}>
              <CardHeader className="pb-2">
                <div className="text-xs text-muted-foreground">
                  {offerStatusLabel(o.status, lang)}
                </div>
                <CardTitle className="text-base">{o.loadTitle}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="text-xs text-muted-foreground">
                  {o.pickupAddress} → {o.deliveryAddress}
                </div>
                <div className="font-bold text-lg tabular-nums">
                  {o.price.toLocaleString(numLocale)} TL
                </div>
                {o.counterPrice !== null && (
                  <div className="text-xs font-medium text-primary tabular-nums">
                    {t('Güncel Karşı Teklif', 'Current Counter-Offer')}: {o.counterPrice.toLocaleString(numLocale)} TL
                  </div>
                )}
                {o.status === 'pending' && (
                  <div className="space-y-2 pt-2 border-t">
                    <div className="flex flex-wrap gap-2">
                      {o.counterPrice !== null && (
                        <Button size="sm" onClick={() => handleAction(o.id, 'accepted')}>
                          <Check className="h-3.5 w-3.5" />{' '}
                          {t('Karşı Teklifi Kabul Et', 'Accept Counter-Offer')}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleAction(o.id, 'withdrawn')}
                      >
                        <Undo2 className="h-3.5 w-3.5" /> {t('Teklifi Geri Çek', 'Withdraw Bid')}
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
