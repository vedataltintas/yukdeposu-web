import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import { useExchangeRate } from '@/hooks/useExchangeRate';
import { useLanguage } from '@/hooks/useLanguage';
import { formatExchangeRateTr, isValidEurToTryRate } from '@/lib/exchange-rates';

interface AdminExchangeRateCardProps {
  actorName?: string;
  canApprove?: boolean;
  compact?: boolean;
  onForwardAudit?: (entry: { module: string; actionSummary: string; targetRef: string }) => void;
}

export function AdminExchangeRateCard({
  actorName,
  canApprove = true,
  compact = false,
  onForwardAudit,
}: AdminExchangeRateCardProps) {
  const { dbUser } = useAuth();
  const { lang, t } = useLanguage();
  const {
    rateDoc,
    eurToTry,
    usdToTry,
    formattedRate,
    isLoading,
    logs,
    logsLoading,
    syncFromTcmb,
    applyManualRate,
    switchToAuto,
  } = useExchangeRate({ loadLogs: !compact });

  const [manualRateInput, setManualRateInput] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [savingManual, setSavingManual] = useState(false);
  const [switchingAuto, setSwitchingAuto] = useState(false);

  const resolvedActor = {
    uid: dbUser?.id || 'admin',
    name: actorName || dbUser?.fullName || dbUser?.email || 'Admin',
  };

  const isManual = Boolean(rateDoc?.isManualOverride || rateDoc?.source === 'ADMIN_MANUAL');

  const handleSyncTcmb = async () => {
    setSyncing(true);
    try {
      const res = await syncFromTcmb({
        ...resolvedActor,
        reason: 'Admin panelinden anlık TCMB senkronizasyonu',
      });
      if (res.ok) {
        toast.success(
          t(
            `TCMB güncel kuru alındı: 1 € = ${formatExchangeRateTr(res.rateDoc.eurToTry)} ₺`,
            `TCMB rate synced: 1 € = ${formatExchangeRateTr(res.rateDoc.eurToTry)} ₺`
          )
        );
        onForwardAudit?.({
          module: 'Döviz Kuru Yönetimi (TCMB)',
          actionSummary: `TCMB'den güncel EUR/TRY kuru senkronize edildi (1 EUR = ${formatExchangeRateTr(res.rateDoc.eurToTry)} TRY, Bülten: ${res.rateDoc.tcmbBulletinDate}).`,
          targetRef: 'exchange_rates/daily',
        });
      } else {
        toast.warning(
          res.message ||
            t(
              'TCMB servisine şu an ulaşılamıyor; son geçerli kur korunuyor.',
              'TCMB service is currently unreachable; last valid rate is preserved.'
            )
        );
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : t('TCMB senkronizasyonu başarısız.', 'TCMB sync failed.')
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleApplyManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canApprove) {
      toast.error(
        t(
          'Manuel kur tanımlamak için Finans Onay yetkisi gereklidir.',
          'Finance approval permission is required to set a manual exchange rate.'
        )
      );
      return;
    }
    const parsed = Number(manualRateInput.replace(',', '.').trim());
    if (!isValidEurToTryRate(parsed)) {
      toast.error(
        t(
          'Geçerli bir EUR/TRY kuru girin (ör. 38.75).',
          'Enter a valid EUR/TRY rate (e.g. 38.75).'
        )
      );
      return;
    }
    setSavingManual(true);
    try {
      const updated = await applyManualRate({
        eurToTry: parsed,
        usdToTry,
        actor: resolvedActor,
        reason: manualReason.trim() || 'Admin manuel kur kilidi',
      });
      setManualRateInput('');
      setManualReason('');
      toast.success(
        t(
          `Manuel kur kilitlendi: 1 € = ${formatExchangeRateTr(updated.eurToTry)} ₺`,
          `Manual rate locked: 1 € = ${formatExchangeRateTr(updated.eurToTry)} ₺`
        )
      );
      onForwardAudit?.({
        module: 'Döviz Kuru Yönetimi (TCMB)',
        actionSummary: `Admin manuel EUR/TRY kuru uygulandı ve kilitlendi: 1 EUR = ${formatExchangeRateTr(updated.eurToTry)} TRY.${manualReason.trim() ? ` Not: ${manualReason.trim()}` : ''}`,
        targetRef: 'exchange_rates/daily',
      });
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : t('Manuel kur kaydedilemedi.', 'Could not save manual rate.')
      );
    } finally {
      setSavingManual(false);
    }
  };

  const handleReturnAuto = async () => {
    if (!canApprove) {
      toast.error(
        t(
          'Kur modunu değiştirmek için Finans Onay yetkisi gereklidir.',
          'Finance approval permission is required to switch rate mode.'
        )
      );
      return;
    }
    setSwitchingAuto(true);
    try {
      const res = await switchToAuto(resolvedActor);
      toast.success(
        res.ok
          ? t(
              `Otomatik TCMB moduna dönüldü: 1 € = ${formatExchangeRateTr(res.rateDoc.eurToTry)} ₺`,
              `Switched back to Automatic TCMB mode: 1 € = ${formatExchangeRateTr(res.rateDoc.eurToTry)} ₺`
            )
          : t(
              'Otomatik TCMB modu açıldı; mevcut kur korunuyor.',
              'Automatic TCMB mode enabled; existing rate preserved.'
            )
      );
      onForwardAudit?.({
        module: 'Döviz Kuru Yönetimi (TCMB)',
        actionSummary: `Manuel kur kilidi kaldırılarak Otomatik TCMB moduna dönüldü (1 EUR = ${formatExchangeRateTr(res.rateDoc.eurToTry)} TRY).`,
        targetRef: 'exchange_rates/daily',
      });
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : t('Otomatik moda geçilemedi.', 'Could not switch to automatic mode.')
      );
    } finally {
      setSwitchingAuto(false);
    }
  };

  const formattedUpdatedAt = rateDoc?.updatedAt
    ? new Date(rateDoc.updatedAt).toLocaleString(lang === 'en' ? 'en-IE' : 'tr-TR', {
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : '—';

  return (
    <Card className="border border-slate-200 shadow-xs">
      <CardHeader className="border-b border-border/70 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <TrendingUp className="h-5 w-5 text-primary" />
              {t(
                'TCMB Günlük Döviz Kuru Yönetimi (EUR / TRY)',
                'TCMB Daily Exchange Rate Management (EUR / TRY)'
              )}
            </CardTitle>
            <CardDescription className="text-xs">
              {t(
                'Web ve Android istemcileri çapraz para birimi (EUR ↔ TRY) teklif çevrimlerinde ve finans konsolidasyonunda bu merkezi kuru kullanır.',
                'Web and Android clients read this central rate for cross-currency (EUR ↔ TRY) bidding and finance consolidation.'
              )}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                isManual
                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-900'
              }`}
            >
              {isManual ? (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  {t('Admin Manuel (Kilitli)', 'Admin Manual (Locked)')}
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t('TCMB Otomatik', 'TCMB Automatic')}
                </>
              )}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={syncing || isLoading}
              onClick={handleSyncTcmb}
              className="whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {t("TCMB'den Şimdi Güncelle", 'Sync from TCMB Now')}
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-5 pt-5">
        {/* Active Rate Summary Grid */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-950 p-4 text-white">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              {t('Aktif Çevrim Kuru (EUR → TRY)', 'Active Rate (EUR → TRY)')}
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums">
              1 € = {formattedRate} ₺
            </div>
            <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
              1 ₺ ≈ {(1 / (eurToTry || 38.45)).toFixed(4)} €
            </div>
          </div>

          <div className="rounded-xl border border-border bg-muted/20 p-4">
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              {t('USD / TRY (Bilgi Amaçlı)', 'USD / TRY (Info)')}
            </div>
            <div className="mt-1.5 text-xl font-bold tabular-nums text-foreground">
              {usdToTry ? `1 $ = ${formatExchangeRateTr(usdToTry)} ₺` : '—'}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              {t('TCMB Döviz Satış referansı', 'TCMB Forex Selling ref.')}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-muted/20 p-4">
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              {t('TCMB Bülten Tarihi', 'TCMB Bulletin Date')}
            </div>
            <div className="mt-1.5 text-base font-bold tabular-nums text-foreground">
              {rateDoc?.tcmbBulletinDate || '—'}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground font-mono">
              exchange_rates/daily
            </div>
          </div>

          <div className="rounded-xl border border-border bg-muted/20 p-4">
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              {t('Son Güncelleme', 'Last Updated')}
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold tabular-nums text-foreground">
              <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              {formattedUpdatedAt}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground truncate">
              {t('İşleyen', 'Updated by')}: {rateDoc?.updatedByName || rateDoc?.updatedBy || 'Sistem'}
            </div>
          </div>
        </div>

        {/* Manual Override Controls */}
        <form
          onSubmit={handleApplyManual}
          className="rounded-xl border border-border bg-muted/15 p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wider text-foreground">
              {t('Manuel Kur Kilidi (Acil Durum / Özel Kur)', 'Manual Rate Override')}
            </div>
            {isManual && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={switchingAuto || !canApprove}
                onClick={handleReturnAuto}
                className="h-8 text-xs border-emerald-300 text-emerald-800 hover:bg-emerald-50"
              >
                <RotateCcw className={`h-3.5 w-3.5 ${switchingAuto ? 'animate-spin' : ''}`} />
                {t('Otomatik TCMB Moduna Dön', 'Return to Auto TCMB Mode')}
              </Button>
            )}
          </div>

          {isManual && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300/80 bg-amber-50 px-3 py-2 text-xs text-amber-950">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                {t(
                  'Manuel kur kilidi aktif olduğu sürece günlük otomatik TCMB senkronizasyonu kuru ezmez. Otomatik güncellemeye dönmek için "Otomatik TCMB Moduna Dön" butonunu kullanın.',
                  'While manual lock is active, daily TCMB auto-sync will not overwrite the rate. Click "Return to Auto TCMB Mode" to resume automatic updates.'
                )}
              </span>
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-12 items-end">
            <div className="space-y-1 md:col-span-3">
              <Label htmlFor="admin-manual-eur-rate" className="text-xs">
                {t('Yeni EUR / TRY Kuru', 'New EUR / TRY Rate')}
              </Label>
              <Input
                id="admin-manual-eur-rate"
                type="number"
                step="0.0001"
                min="1"
                max="9999"
                value={manualRateInput}
                onChange={(e) => setManualRateInput(e.target.value)}
                placeholder={eurToTry.toFixed(4)}
                className="h-9 bg-background tabular-nums"
              />
            </div>
            <div className="space-y-1 md:col-span-6">
              <Label htmlFor="admin-manual-rate-reason" className="text-xs">
                {t('Gerekçe / Denetim Notu (Opsiyonel)', 'Reason / Audit Note (Optional)')}
              </Label>
              <Input
                id="admin-manual-rate-reason"
                value={manualReason}
                onChange={(e) => setManualReason(e.target.value)}
                placeholder={t(
                  'Ör. Hafta sonu kur oynaklığına karşı sabitlendi',
                  'e.g. Fixed against weekend volatility'
                )}
                className="h-9 bg-background"
              />
            </div>
            <div className="md:col-span-3">
              <Button
                type="submit"
                size="sm"
                disabled={savingManual || !canApprove || !manualRateInput.trim()}
                className="h-9 w-full whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" />
                {t('Manuel Kuru Uygula', 'Apply Manual Rate')}
              </Button>
            </div>
          </div>
        </form>

        {/* Kur Geçmişi Logu (Audit Table) */}
        {!compact && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {t('Kur Geçmişi Logu (exchange_rate_logs)', 'Exchange Rate Audit Log')}
              </h4>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {logs.length} {t('kayıt', 'entries')}
              </span>
            </div>

            {logsLoading ? (
              <div className="rounded-lg border p-4 text-center text-xs text-muted-foreground">
                {t('Kur geçmişi yükleniyor...', 'Loading rate history...')}
              </div>
            ) : logs.length === 0 ? (
              <div className="rounded-lg border border-dashed p-5 text-center text-xs text-muted-foreground">
                {t(
                  'Henüz kayıtlı kur değişikliği bulunmuyor. TCMB senkronizasyonu veya manuel güncelleme yaptığınızda loglar burada izlenir.',
                  'No exchange rate changes logged yet. Logs appear here after TCMB sync or manual updates.'
                )}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b bg-muted/40 text-muted-foreground">
                      <th className="px-3 py-2 font-medium">{t('Tarih / Saat', 'Timestamp')}</th>
                      <th className="px-3 py-2 font-medium">{t('Kur Değişimi (EUR/TRY)', 'Rate Change')}</th>
                      <th className="px-3 py-2 font-medium">{t('Kaynak', 'Source')}</th>
                      <th className="px-3 py-2 font-medium">{t('Yetkili', 'Actor')}</th>
                      <th className="px-3 py-2 font-medium">{t('Açıklama', 'Reason')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {logs.slice(0, 12).map((log) => (
                      <tr key={log.id} className="hover:bg-muted/20">
                        <td className="px-3 py-2 whitespace-nowrap tabular-nums text-muted-foreground">
                          {new Date(log.createdAt).toLocaleString(
                            lang === 'en' ? 'en-IE' : 'tr-TR',
                            { dateStyle: 'short', timeStyle: 'short' }
                          )}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap font-semibold tabular-nums">
                          <span className="text-muted-foreground">
                            {formatExchangeRateTr(log.previousRate)} ₺
                          </span>
                          <ArrowRight className="mx-1.5 inline h-3 w-3 text-muted-foreground" />
                          <span className="text-foreground">
                            {formatExchangeRateTr(log.newRate)} ₺
                          </span>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span
                            className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              log.newSource === 'ADMIN_MANUAL'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-emerald-100 text-emerald-900'
                            }`}
                          >
                            {log.newSource === 'ADMIN_MANUAL' ? 'ADMIN_MANUAL' : 'TCMB_AUTO'}
                          </span>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-foreground">
                          {log.changedByName}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground max-w-[260px] truncate">
                          {log.reason || `Bülten: ${log.tcmbBulletinDate}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
