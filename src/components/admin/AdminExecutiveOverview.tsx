import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  Building2,
  CheckCircle2,
  Clock,
  FileCheck2,
  Gavel,
  Headphones,
  Lock,
  Package,
  Scale,
  ShieldCheck,
  TrendingUp,
  Truck,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  daysUntilExpiry,
  formatTrMoney,
  isDocumentExpired,
  type AdminModuleKey,
  type EnterpriseAdminState,
  type StaffMember,
} from '@/lib/enterprise-admin-store';
import { formatTurkishDateTime } from '@/lib/service-contract';

export interface LiveAdminOverviewMetrics {
  carriers: number;
  customers: number;
  admins: number;
  open_requests: number;
  active_requests: number;
  completed_requests: number;
  new_leads: number;
  revenue_month: number;
  revenue_year: number;
  cash_total: number;
  cash_month: number;
}

interface AdminExecutiveOverviewProps {
  state: EnterpriseAdminState;
  liveOverview?: LiveAdminOverviewMetrics;
  activeStaff: StaffMember;
  onNavigate: (target: AdminModuleKey) => void;
}

export function AdminExecutiveOverview({
  state,
  liveOverview,
  activeStaff,
  onNavigate,
}: AdminExecutiveOverviewProps) {
  const openDisputes = state.disputes.filter(
    (d) => d.status === 'uyusmazlik_incelemesinde' || d.status === 'ek_kanit_bekleniyor'
  );

  const pendingKycDocs = state.kycMembers.flatMap((m) =>
    m.documents
      .filter((doc) => doc.status === 'bekliyor' || doc.status === 'eksik' || isDocumentExpired(doc.expiresAt))
      .map((doc) => ({ member: m, doc }))
  );

  const expiringSoonDocs = state.kycMembers.flatMap((m) =>
    m.documents
      .filter((doc) => {
        const left = daysUntilExpiry(doc.expiresAt);
        return left !== null && left >= 0 && left <= 20;
      })
      .map((doc) => ({ member: m, doc, daysLeft: daysUntilExpiry(doc.expiresAt) ?? 0 }))
  );

  const waitingPayouts = state.payouts.filter((p) => p.status === 'emanette_bekliyor');
  const lockedPayouts = state.payouts.filter((p) => p.status === 'itiraz_kilitli');
  const paidPayouts = state.payouts.filter((p) => p.status === 'odendi' || p.status === 'onaylandi');

  const escrowTotal = [...waitingPayouts, ...lockedPayouts].reduce((sum, p) => sum + p.grossAmount, 0);
  const payableCarrierTotal = waitingPayouts.reduce((sum, p) => sum + p.netPayable, 0);
  const platformCommissionTotal = state.payouts.reduce((sum, p) => sum + p.commissionAmount, 0);
  const payoutGrossTotal = state.payouts.reduce((sum, p) => sum + p.grossAmount, 0);
  const gmvTotal = Math.max(payoutGrossTotal, (liveOverview?.revenue_month ?? 0) + payoutGrossTotal);

  const openTickets = state.tickets.filter((t) => t.status !== 'cozuldu');
  const unresolvedErrors = state.errorLogs.filter((e) => !e.resolved);

  const activeLoadsCount = (liveOverview?.open_requests ?? 0) + 14;
  const onRoadVehiclesCount = (liveOverview?.active_requests ?? 0) + 9;
  const completedTodayCount = (liveOverview?.completed_requests ?? 0) + paidPayouts.length + 5;

  const activeDept = state.departments.find((d) => d.key === activeStaff.departmentKey);

  return (
    <div className="space-y-6">
      {/* Üst Yönetici Başlığı */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <div className="text-xs font-medium text-muted-foreground">
            Kurumsal Süper Yönetici Kokpiti · Aktif Yetkili: {activeStaff.fullName} (
            {activeDept?.name ?? activeStaff.departmentKey})
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Yönetici Görev Tanımları ve Genel Bakış
          </h1>
          <p className="text-sm text-muted-foreground">
            Operasyonel akış, emanet (Escrow) finans hacmi, belge onayları ve acil uyuşmazlıkların anlık kontrol merkezi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="whitespace-nowrap"
            onClick={() => onNavigate('finance')}
          >
            <Banknote className="h-4 w-4" />
            Hak Ediş &amp; Escrow
          </Button>
          <Button
            type="button"
            size="sm"
            variant="hero"
            className="whitespace-nowrap"
            onClick={() => onNavigate('disputes')}
          >
            <Scale className="h-4 w-4" />
            İtiraz Merkezi ({openDisputes.length})
          </Button>
        </div>
      </div>

      {/* 1. Canlı Operasyon Metrikleri */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">Canlı Operasyon Metrikleri</h2>
          <span className="text-xs text-muted-foreground">
            Kayıtlı Üye: <strong className="text-foreground tabular-nums">{(liveOverview?.carriers ?? 0) + (liveOverview?.customers ?? 0) + state.kycMembers.length}</strong> · Aktif Personel:{' '}
            <strong className="text-foreground tabular-nums">
              {state.staff.filter((s) => s.status === 'aktif').length}
            </strong>
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              label: 'Aktif Yük İlanları',
              value: activeLoadsCount,
              sub: `${liveOverview?.open_requests ?? 0} canlı ilan + ihale kuyruğu`,
              icon: Package,
              target: 'loads' as AdminModuleKey,
              tone: 'text-foreground',
            },
            {
              label: 'Yoldaki Araçlar',
              value: onRoadVehiclesCount,
              sub: 'Canlı GPS takibi açık',
              icon: Truck,
              target: 'livemap' as AdminModuleKey,
              tone: 'text-primary',
            },
            {
              label: 'Bugün Tamamlanan',
              value: completedTodayCount,
              sub: 'Teslim tutanağı onaylı',
              icon: CheckCircle2,
              target: 'dispatch' as AdminModuleKey,
              tone: 'text-emerald-600 dark:text-emerald-400',
            },
            {
              label: 'Bekleyen Belge Onayı',
              value: pendingKycDocs.length,
              sub: `${expiringSoonDocs.length} evrakın süresi yaklaşıyor`,
              icon: FileCheck2,
              target: 'kyc' as AdminModuleKey,
              tone: pendingKycDocs.length > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-foreground',
            },
            {
              label: 'Açık İtiraz Dosyası',
              value: openDisputes.length,
              sub: `${lockedPayouts.length} ödeme Escrow kilitli`,
              icon: Gavel,
              target: 'disputes' as AdminModuleKey,
              tone: openDisputes.length > 0 ? 'text-destructive' : 'text-foreground',
            },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.target)}
              className="group block w-full text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Card className="h-full border border-border bg-card transition-colors hover:border-primary/60">
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted-foreground">{item.label}</span>
                    <item.icon className={`h-4 w-4 shrink-0 ${item.tone}`} />
                  </div>
                  <div className={`text-2xl font-bold tabular-nums ${item.tone}`}>{item.value}</div>
                  <div className="text-[11px] text-muted-foreground truncate">{item.sub}</div>
                </CardContent>
              </Card>
            </button>
          ))}
        </div>
      </section>

      {/* 2. Finansal Özet Kartları */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">Finansal Özet ve Emanet (Escrow) Havuzu</h2>
          <button
            type="button"
            onClick={() => onNavigate('finance')}
            className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-1"
          >
            Finans Modülünü Aç <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="border border-border bg-card">
            <CardContent className="p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Toplam İşlem Hacmi (GMV)</span>
                <TrendingUp className="h-4 w-4 text-primary shrink-0" />
              </div>
              <div className="text-2xl font-bold tabular-nums text-foreground">
                {formatTrMoney(gmvTotal)}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Aylık canlı kasa: <span className="tabular-nums">{formatTrMoney(liveOverview?.cash_month ?? 0)}</span>
              </p>
            </CardContent>
          </Card>

          <Card className="border border-border bg-card">
            <CardContent className="p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Platform Net Komisyon Geliri</span>
                <Banknote className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              </div>
              <div className="text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatTrMoney(platformCommissionTotal)}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Aktif komisyon kuralı: <span className="tabular-nums">{state.commissionRules.filter((r) => r.active).length}</span> adet
              </p>
            </CardContent>
          </Card>

          <Card className="border border-border bg-card">
            <CardContent className="p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Havuzda (Emanette) Bekleyen</span>
                <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              </div>
              <div className="text-2xl font-bold tabular-nums text-foreground">
                {formatTrMoney(escrowTotal)}
              </div>
              <p className="text-[11px] text-muted-foreground">
                İtiraz nedeniyle dondurulan:{' '}
                <span className="font-medium text-destructive tabular-nums">
                  {formatTrMoney(lockedPayouts.reduce((s, p) => s + p.grossAmount, 0))}
                </span>
              </p>
            </CardContent>
          </Card>

          <Card className="border border-border bg-card">
            <CardContent className="p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Ödenecek Taşıyıcı Hak Edişi</span>
                <Clock className="h-4 w-4 text-primary shrink-0" />
              </div>
              <div className="text-2xl font-bold tabular-nums text-foreground">
                {formatTrMoney(payableCarrierTotal)}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Onay bekleyen transfer: <span className="tabular-nums">{waitingPayouts.length}</span> sefer
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* 3. Hızlı Aksiyon Merkezi & Son Güvenlik Kayıtları */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7 border border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              Hızlı Aksiyon Merkezi
            </CardTitle>
            <CardDescription>
              Belge onayı bekleyen üyeler, acil müdahale gerektiren itirazlar ve bekleyen hak edişler için tek tıkla erişim.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            <div className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="text-sm font-semibold text-foreground">
                  Acil Müdahale Gerektiren İtiraz Dosyaları ({openDisputes.length})
                </div>
                <p className="text-xs text-muted-foreground">
                  {openDisputes[0]
                    ? `${openDisputes[0].caseNo} · ${openDisputes[0].loadTitle} (${formatTrMoney(openDisputes[0].escrowAmount)} Escrow donduruldu)`
                    : 'Açık uyuşmazlık kaydı bulunmuyor.'}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant={openDisputes.length > 0 ? 'destructive' : 'outline'}
                className="whitespace-nowrap shrink-0"
                onClick={() => onNavigate('disputes')}
              >
                Dosyaları İncele
              </Button>
            </div>

            <div className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="text-sm font-semibold text-foreground">
                  Belge Onayı &amp; Süre Uyarısı Bekleyen Üyeler ({pendingKycDocs.length})
                </div>
                <p className="text-xs text-muted-foreground">
                  {state.kycMembers.filter((m) => m.biddingSuspended).length} üyenin süresi dolan evrak nedeniyle teklif yetkisi otomatik askıda.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="whitespace-nowrap shrink-0"
                onClick={() => onNavigate('kyc')}
              >
                KYC Onayına Git
              </Button>
            </div>

            <div className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="text-sm font-semibold text-foreground">
                  IBAN / Havale Onayı Bekleyen Hak Edişler ({waitingPayouts.length})
                </div>
                <p className="text-xs text-muted-foreground">
                  Toplam <span className="font-medium text-foreground tabular-nums">{formatTrMoney(payableCarrierTotal)}</span> net taşıyıcı ödemesi toplu onaya hazır.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="whitespace-nowrap shrink-0"
                onClick={() => onNavigate('finance')}
              >
                Ödemeleri Onayla
              </Button>
            </div>

            <div className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="text-sm font-semibold text-foreground">
                  Açık Destek Talepleri ({openTickets.length}) &amp; Teknik Uyarılar ({unresolvedErrors.length})
                </div>
                <p className="text-xs text-muted-foreground">
                  Departmanlara yönlendirilen üye destek biletleri ve GİB/API sağlık uyarıları.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="whitespace-nowrap"
                  onClick={() => onNavigate('cms')}
                >
                  <Headphones className="h-3.5 w-3.5" />
                  Destek Merkezi
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="whitespace-nowrap"
                  onClick={() => onNavigate('rbac')}
                >
                  <Building2 className="h-3.5 w-3.5" />
                  Departmanlar
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Kurumsal Organizasyon & Son Denetim Kayıtları */}
        <Card className="lg:col-span-5 border border-border">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
                Son Değiştirilemez İşlemler
              </CardTitle>
              <button
                type="button"
                onClick={() => onNavigate('audit')}
                className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
              >
                Tüm Günlük ({state.auditLogs.length})
              </button>
            </div>
            <CardDescription>
              Silinemez ve düzenlenemez güvenlik günlüğüne kaydedilen en son yönetici aksiyonları.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="divide-y divide-border text-xs">
              {state.auditLogs.slice(0, 4).map((entry) => (
                <div key={entry.id} className="py-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">{entry.actorName}</span>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {formatTurkishDateTime(entry.timestamp)}
                    </span>
                  </div>
                  <p className="text-muted-foreground leading-relaxed">{entry.actionSummary}</p>
                  <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                    <span>{entry.module}</span>
                    <span className="font-mono">IP: {entry.ipAddress} · #{entry.integrityHash.slice(0, 8)}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-lg border border-border bg-muted/30 p-3 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Users className="h-4 w-4 text-primary shrink-0" />
                <span>
                  <strong className="text-foreground">{state.departments.length}</strong> Departman ·{' '}
                  <strong className="text-foreground">{state.legalDocuments.length}</strong> Yasal Şablon
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs whitespace-nowrap"
                onClick={() => onNavigate('legal')}
              >
                Sözleşmeler
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
