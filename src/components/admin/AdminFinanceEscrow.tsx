import { useState } from 'react';
import {
  Banknote,
  BookCheck,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Percent,
  Plus,
  Receipt,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { downloadFinanceStatementPdf } from '@/lib/enterprise-admin-pdf';
import {
  formatTrMoney,
  staffHasPermission,
  type CarrierPayoutRecord,
  type CommissionRule,
  type EnterpriseAdminState,
  type StaffMember,
} from '@/lib/enterprise-admin-store';
import { formatTurkishDateTime } from '@/lib/service-contract';

interface AdminFinanceEscrowProps {
  state: EnterpriseAdminState;
  activeStaff: StaffMember;
  onUpdateState: (updater: (prev: EnterpriseAdminState) => EnterpriseAdminState) => void;
  onRecordAudit: (entry: { module: string; actionSummary: string; targetRef: string }) => void;
}

export function AdminFinanceEscrow({
  state,
  activeStaff,
  onUpdateState,
  onRecordAudit,
}: AdminFinanceEscrowProps) {
  const [selectedPayoutIds, setSelectedPayoutIds] = useState<string[]>([]);
  const [receiptDrafts, setReceiptDrafts] = useState<Record<string, string>>({});

  // Yeni Komisyon Kuralı Formu
  const [ruleName, setRuleName] = useState('');
  const [ruleScope, setRuleScope] = useState<CommissionRule['scopeType']>('yuk_tipi');
  const [ruleTarget, setRuleTarget] = useState('');
  const [ruleRate, setRuleRate] = useState('7.0');

  const canEditFinance = staffHasPermission(activeStaff, 'finance', 'edit');
  const canApproveFinance = staffHasPermission(activeStaff, 'finance', 'approve');

  const totalGross = state.payouts.reduce((s, p) => s + p.grossAmount, 0);
  const totalComm = state.payouts.reduce((s, p) => s + p.commissionAmount, 0);
  const totalVat = state.payouts.reduce((s, p) => s + p.vatAmount, 0);
  const totalWithholding = state.payouts.reduce((s, p) => s + p.withholdingAmount, 0);
  const totalWaitingNet = state.payouts
    .filter((p) => p.status === 'emanette_bekliyor')
    .reduce((s, p) => s + p.netPayable, 0);

  const eligibleWaitingIds = state.payouts
    .filter((p) => p.status === 'emanette_bekliyor')
    .map((p) => p.id);

  const toggleSelectPayout = (id: string) => {
    setSelectedPayoutIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSelectAllWaiting = () => {
    if (selectedPayoutIds.length === eligibleWaitingIds.length && eligibleWaitingIds.length > 0) {
      setSelectedPayoutIds([]);
    } else {
      setSelectedPayoutIds(eligibleWaitingIds);
    }
  };

  const handleUpdateCommissionRate = (rule: CommissionRule, nextRateRaw: string) => {
    if (!canEditFinance) {
      toast.error('Komisyon oranlarını düzenleme yetkiniz yok.');
      return;
    }
    const nextRate = Number(nextRateRaw);
    if (!Number.isFinite(nextRate) || nextRate < 0 || nextRate > 40) return;

    onUpdateState((prev) => ({
      ...prev,
      commissionRules: prev.commissionRules.map((r) =>
        r.id === rule.id ? { ...r, ratePercent: nextRate } : r
      ),
    }));
    onRecordAudit({
      module: 'Finans & Escrow',
      actionSummary: `${activeStaff.fullName}, "${rule.name}" komisyon oranını %${rule.ratePercent} → %${nextRate} olarak güncelledi.`,
      targetRef: rule.id,
    });
  };

  const handleCreateCommissionRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditFinance) {
      toast.error('Yeni komisyon kuralı ekleme yetkiniz yok.');
      return;
    }
    const rate = Number(ruleRate);
    if (!ruleName.trim() || !ruleTarget.trim() || !Number.isFinite(rate)) return;
    const created: CommissionRule = {
      id: `com-${Date.now().toString(36)}`,
      name: ruleName.trim(),
      scopeType: ruleScope,
      targetKey: ruleTarget.trim(),
      ratePercent: rate,
      active: true,
    };
    onUpdateState((prev) => ({
      ...prev,
      commissionRules: [...prev.commissionRules, created],
    }));
    onRecordAudit({
      module: 'Finans & Escrow',
      actionSummary: `${activeStaff.fullName} yeni komisyon kuralı tanımladı: ${created.name} (%${created.ratePercent}).`,
      targetRef: created.targetKey,
    });
    setRuleName('');
    setRuleTarget('');
    toast.success(`"${created.name}" komisyon kuralı eklendi.`);
  };

  const handleApproveSinglePayout = (payout: CarrierPayoutRecord) => {
    if (!canApproveFinance) {
      toast.error('Taşıyıcı hak ediş ödemesi onaylama yetkiniz bulunmuyor.');
      return;
    }
    if (payout.status === 'itiraz_kilitli') {
      toast.error(
        `Bu ödeme ${payout.disputeCaseNo} uyuşmazlık dosyası nedeniyle kilitlidir. Önce itirazı sonuçlandırın.`
      );
      return;
    }
    const receiptNo =
      (receiptDrafts[payout.id] ?? '').trim() ||
      payout.receiptNo ||
      `DKT-2026-${Math.floor(10000 + Math.random() * 89999)}`;
    const now = new Date().toISOString();

    onUpdateState((prev) => ({
      ...prev,
      payouts: prev.payouts.map((p) =>
        p.id === payout.id
          ? {
              ...p,
              status: 'odendi',
              receiptNo,
              receiptFileName: `${receiptNo}.pdf`,
              approvedBy: activeStaff.fullName,
              approvedAt: now,
              accounted: true,
            }
          : p
      ),
    }));
    setSelectedPayoutIds((prev) => prev.filter((id) => id !== payout.id));

    onRecordAudit({
      module: 'Finans & Escrow',
      actionSummary: `${activeStaff.fullName}, ${payout.requestCode} nolu ihalenin ${formatTrMoney(payout.netPayable)} tutarındaki taşıyıcı hak edişini onayladı ve muhasebeleştirdi (Dekont: ${receiptNo}).`,
      targetRef: payout.requestCode,
    });
    toast.success(`${payout.carrierName} için ${formatTrMoney(payout.netPayable)} hak ediş ödemesi onaylandı.`);
  };

  const handleBulkApprovePayouts = () => {
    if (!canApproveFinance) {
      toast.error('Toplu ödeme onay yetkiniz bulunmuyor.');
      return;
    }
    const targets = state.payouts.filter(
      (p) => selectedPayoutIds.includes(p.id) && p.status === 'emanette_bekliyor'
    );
    if (targets.length === 0) {
      toast.info('Toplu onay için emanette bekleyen hak ediş seçin.');
      return;
    }
    const now = new Date().toISOString();
    const totalBatch = targets.reduce((s, p) => s + p.netPayable, 0);

    onUpdateState((prev) => ({
      ...prev,
      payouts: prev.payouts.map((p) => {
        if (!targets.some((t) => t.id === p.id)) return p;
        const receiptNo =
          (receiptDrafts[p.id] ?? '').trim() ||
          `DKT-TOPLU-${Date.now().toString().slice(-5)}-${p.requestCode.slice(-3)}`;
        return {
          ...p,
          status: 'odendi',
          receiptNo,
          receiptFileName: `${receiptNo}.pdf`,
          approvedBy: activeStaff.fullName,
          approvedAt: now,
          accounted: true,
        };
      }),
    }));

    setSelectedPayoutIds([]);
    onRecordAudit({
      module: 'Finans & Escrow',
      actionSummary: `${activeStaff.fullName}, ${targets.length} adet taşıyıcı hak edişini toplu olarak onayladı (Toplam: ${formatTrMoney(totalBatch)}).`,
      targetRef: targets.map((t) => t.requestCode).join(','),
    });
    toast.success(`${targets.length} adet hak ediş (${formatTrMoney(totalBatch)}) toplu olarak onaylandı.`);
  };

  const handleUploadReceiptFile = (payout: CarrierPayoutRecord, fileName: string) => {
    if (!canEditFinance) {
      toast.error('Dekont yükleme yetkiniz yok.');
      return;
    }
    const cleanCode = fileName.replace(/\.[^.]+$/, '').toUpperCase().slice(0, 28);
    onUpdateState((prev) => ({
      ...prev,
      payouts: prev.payouts.map((p) =>
        p.id === payout.id
          ? { ...p, receiptFileName: fileName, receiptNo: p.receiptNo || cleanCode }
          : p
      ),
    }));
    onRecordAudit({
      module: 'Finans & Escrow',
      actionSummary: `${activeStaff.fullName}, ${payout.requestCode} ödemesi için "${fileName}" banka dekontunu yükledi.`,
      targetRef: payout.requestCode,
    });
    toast.success(`${fileName} dekontu kaydedildi.`);
  };

  const handleToggleAccounted = (payout: CarrierPayoutRecord) => {
    if (!canEditFinance) return;
    const nextVal = !payout.accounted;
    onUpdateState((prev) => ({
      ...prev,
      payouts: prev.payouts.map((p) =>
        p.id === payout.id ? { ...p, accounted: nextVal } : p
      ),
    }));
    onRecordAudit({
      module: 'Finans & Escrow',
      actionSummary: `${activeStaff.fullName}, ${payout.requestCode} kaydını "${nextVal ? 'Muhasebeleştirildi' : 'Muhasebe Bekliyor'}" olarak güncelledi.`,
      targetRef: payout.requestCode,
    });
  };

  const handleDownloadStatement = async () => {
    const file = await downloadFinanceStatementPdf({
      payouts: state.payouts,
      actorName: activeStaff.fullName,
    });
    onRecordAudit({
      module: 'Finans & Escrow',
      actionSummary: `${activeStaff.fullName}, Cari Hesap Ekstresi ve KDV/Tevkifat Raporu PDF dosyasını indirdi (${file}).`,
      targetRef: file,
    });
    toast.success(`"${file}" Türkçe PDF olarak indirildi.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">
            Finans, Havuz Hesabı (Escrow) ve Komisyon Yönetimi
          </h1>
          <p className="text-sm text-muted-foreground">
            Yük tipi ve üye segmentine göre dinamik komisyon oranlarını yönetin, taşıyıcı hak edişlerini tekil veya toplu onaylayın, KDV (%20) / Tevkifat (2/10) ve cari hesap ekstresi alın.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="hero"
          className="whitespace-nowrap shrink-0"
          onClick={handleDownloadStatement}
        >
          <Download className="h-4 w-4" />
          Cari Ekstre &amp; KDV/Tevkifat PDF İndir
        </Button>
      </div>

      {/* Finansal Özet & KDV/Tevkifat Kartları */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border border-border">
          <CardContent className="p-4 space-y-1">
            <div className="text-xs text-muted-foreground">Toplam Brüt Navlun Hacmi</div>
            <div className="text-xl font-bold tabular-nums">{formatTrMoney(totalGross)}</div>
            <div className="text-[11px] text-muted-foreground">
              {state.payouts.length} kayıtlı sefer hak edişi
            </div>
          </CardContent>
        </Card>
        <Card className="border border-border">
          <CardContent className="p-4 space-y-1">
            <div className="text-xs text-muted-foreground">Platform Net Komisyon Geliri</div>
            <div className="text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatTrMoney(totalComm)}
            </div>
            <div className="text-[11px] text-muted-foreground">
              Ortalama komisyon:{' '}
              <span className="tabular-nums">
                %{totalGross > 0 ? ((totalComm / totalGross) * 100).toFixed(1) : '0.0'}
              </span>
            </div>
          </CardContent>
        </Card>
        <Card className="border border-border">
          <CardContent className="p-4 space-y-1">
            <div className="text-xs text-muted-foreground">Hesaplanan KDV (%20) / Tevkifat (2/10)</div>
            <div className="text-xl font-bold tabular-nums">
              {formatTrMoney(totalVat)}{' '}
              <span className="text-sm font-medium text-muted-foreground">
                / {formatTrMoney(totalWithholding)}
              </span>
            </div>
            <div className="text-[11px] text-muted-foreground">
              Karayolu yük taşımacılığı 2/10 KDV tevkifatı
            </div>
          </CardContent>
        </Card>
        <Card className="border border-border">
          <CardContent className="p-4 space-y-1">
            <div className="text-xs text-muted-foreground">Onay Bekleyen Net Hak Ediş</div>
            <div className="text-xl font-bold tabular-nums text-primary">
              {formatTrMoney(totalWaitingNet)}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {eligibleWaitingIds.length} sefer IBAN transferine hazır
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Taşıyıcı Hak Ediş & Escrow Ödeme Kuyruğu */}
      <Card className="border border-border">
        <CardHeader className="pb-3 border-b border-border">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Banknote className="h-4 w-4 text-primary" />
                Taşıyıcı Hak Ediş ve Emanet (Escrow) Ödeme Kuyruğu
              </CardTitle>
              <CardDescription>
                Teslimatı onaylanan işlerin IBAN/Havale ödemelerini tekil veya toplu onaylayın, dekont yükleyip muhasebeleştirin. İtiraz kilitli ödemeler otomatik engellenir.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={eligibleWaitingIds.length === 0}
                className="h-8 text-xs whitespace-nowrap"
                onClick={handleSelectAllWaiting}
              >
                {selectedPayoutIds.length === eligibleWaitingIds.length && eligibleWaitingIds.length > 0
                  ? 'Seçimi Temizle'
                  : `Bekleyenleri Seç (${eligibleWaitingIds.length})`}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="hero"
                disabled={!canApproveFinance || selectedPayoutIds.length === 0}
                className="h-8 text-xs whitespace-nowrap"
                onClick={handleBulkApprovePayouts}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Seçilenleri Toplu Onayla ({selectedPayoutIds.length})
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-2 overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="py-2.5 pr-2 w-8">Seç</th>
                <th className="py-2.5 pr-3">Talep &amp; Taşıyıcı / IBAN</th>
                <th className="py-2.5 pr-3 text-right">Brüt</th>
                <th className="py-2.5 pr-3 text-right">Komisyon</th>
                <th className="py-2.5 pr-3 text-right">KDV / Tevk.</th>
                <th className="py-2.5 pr-3 text-right">Net Hak Ediş</th>
                <th className="py-2.5 pr-3">Durum &amp; Dekont</th>
                <th className="py-2.5 pl-2 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {state.payouts.map((p) => {
                const isLocked = p.status === 'itiraz_kilitli';
                const isWaiting = p.status === 'emanette_bekliyor';
                const isPaid = p.status === 'odendi' || p.status === 'onaylandi';
                return (
                  <tr key={p.id} className="hover:bg-muted/25 align-top">
                    <td className="py-3 pr-2">
                      <input
                        type="checkbox"
                        disabled={!isWaiting}
                        checked={selectedPayoutIds.includes(p.id)}
                        onChange={() => toggleSelectPayout(p.id)}
                        aria-label={`${p.requestCode} toplu onay seçimi`}
                        className="h-4 w-4 accent-primary mt-0.5"
                      />
                    </td>
                    <td className="py-3 pr-3 min-w-[220px]">
                      <div className="font-mono text-[11px] font-bold text-primary">
                        {p.requestCode}
                      </div>
                      <div className="font-semibold text-foreground">{p.carrierName}</div>
                      <div className="text-[11px] text-muted-foreground">{p.loadTitle}</div>
                      <div className="font-mono text-[10px] text-muted-foreground mt-0.5">
                        {p.iban}
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-right font-medium tabular-nums whitespace-nowrap">
                      {formatTrMoney(p.grossAmount)}
                    </td>
                    <td className="py-3 pr-3 text-right tabular-nums whitespace-nowrap">
                      <div>{formatTrMoney(p.commissionAmount)}</div>
                      <div className="text-[10px] text-muted-foreground">%{p.commissionRate}</div>
                    </td>
                    <td className="py-3 pr-3 text-right tabular-nums whitespace-nowrap">
                      <div>{formatTrMoney(p.vatAmount)}</div>
                      <div className="text-[10px] text-muted-foreground">
                        Tevk: {formatTrMoney(p.withholdingAmount)}
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-right font-bold tabular-nums text-foreground whitespace-nowrap">
                      {formatTrMoney(p.netPayable)}
                    </td>
                    <td className="py-3 pr-3 min-w-[180px] space-y-1.5">
                      {isLocked && (
                        <span className="inline-flex items-center gap-1 rounded border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive">
                          <Lock className="h-3 w-3" /> İtiraz Kilitli ({p.disputeCaseNo})
                        </span>
                      )}
                      {isWaiting && (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                          Emanette Bekliyor
                        </span>
                      )}
                      {isPaid && (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" /> Ödendi · {p.receiptNo}
                        </span>
                      )}

                      {isWaiting && (
                        <Input
                          value={receiptDrafts[p.id] ?? ''}
                          onChange={(e) =>
                            setReceiptDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          placeholder="Dekont No (Opsiyonel)"
                          className="h-7 text-[11px]"
                        />
                      )}

                      <div className="flex items-center gap-2 flex-wrap">
                        <label className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline cursor-pointer">
                          <Upload className="h-3 w-3" />
                          <span>{p.receiptFileName ? p.receiptFileName : 'Dekont Yükle'}</span>
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleUploadReceiptFile(p, f.name);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => handleToggleAccounted(p)}
                          className={`inline-flex items-center gap-1 text-[10px] rounded px-1.5 py-0.5 border ${
                            p.accounted
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                              : 'border-border bg-muted/40 text-muted-foreground'
                          }`}
                        >
                          <BookCheck className="h-3 w-3" />
                          {p.accounted ? 'Muhasebeleşti' : 'Muhasebeleştir'}
                        </button>
                      </div>
                      {p.approvedAt && (
                        <div className="text-[10px] text-muted-foreground tabular-nums">
                          {p.approvedBy} · {formatTurkishDateTime(p.approvedAt)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pl-2 text-right whitespace-nowrap">
                      {isWaiting ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="default"
                          disabled={!canApproveFinance}
                          className="h-7 text-xs whitespace-nowrap"
                          onClick={() => handleApproveSinglePayout(p)}
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          Ödemeyi Onayla
                        </Button>
                      ) : isLocked ? (
                        <span className="text-[11px] text-destructive font-medium">Blokeli</span>
                      ) : (
                        <span className="text-[11px] text-emerald-600 font-medium">Tamamlandı</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Dinamik Komisyon Kuralları */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-8 border border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Percent className="h-4 w-4 text-primary" />
              Dinamik Komisyon Oranları (Genel / Yük Tipi / Üye Segmenti)
            </CardTitle>
            <CardDescription>
              Değiştirilen oranlar anlık olarak yeni ihalelerde uygulanır ve güvenlik günlüğüne kaydedilir.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2 pr-3">Kural Adı</th>
                  <th className="py-2 pr-3">Kapsam</th>
                  <th className="py-2 pr-3">Hedef</th>
                  <th className="py-2 pr-3 text-right">Oran (%)</th>
                  <th className="py-2 pl-2 text-right">Durum</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {state.commissionRules.map((rule) => (
                  <tr key={rule.id}>
                    <td className="py-2.5 pr-3 font-medium text-foreground">{rule.name}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">
                      {rule.scopeType === 'genel'
                        ? 'Genel'
                        : rule.scopeType === 'yuk_tipi'
                        ? 'Yük Tipi'
                        : 'Üye Segmenti'}
                    </td>
                    <td className="py-2.5 pr-3 font-medium">{rule.targetKey}</td>
                    <td className="py-2.5 pr-3 text-right">
                      <Input
                        type="number"
                        step="0.5"
                        min="0"
                        max="40"
                        disabled={!canEditFinance}
                        defaultValue={rule.ratePercent}
                        onBlur={(e) => {
                          if (Number(e.target.value) !== rule.ratePercent) {
                            handleUpdateCommissionRate(rule, e.target.value);
                          }
                        }}
                        className="h-7 w-20 ml-auto text-right tabular-nums text-xs"
                      />
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant={rule.active ? 'outline' : 'ghost'}
                        disabled={!canEditFinance}
                        className="h-7 text-[11px] whitespace-nowrap"
                        onClick={() => {
                          onUpdateState((prev) => ({
                            ...prev,
                            commissionRules: prev.commissionRules.map((r) =>
                              r.id === rule.id ? { ...r, active: !r.active } : r
                            ),
                          }));
                          onRecordAudit({
                            module: 'Finans & Escrow',
                            actionSummary: `${activeStaff.fullName}, "${rule.name}" komisyon kuralını ${rule.active ? 'pasifleştirdi' : 'aktifleştirdi'}.`,
                            targetRef: rule.id,
                          });
                        }}
                      >
                        {rule.active ? 'Aktif' : 'Pasif'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card className="lg:col-span-4 border border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-primary" />
              Yeni Komisyon Kuralı Ekle
            </CardTitle>
            <CardDescription>
              Özel yük sınıfları veya kurumsal segmentler için farklı komisyon oranı belirleyin.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateCommissionRule} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="cr-name">Kural Adı</Label>
                <Input
                  id="cr-name"
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="Örn: ADR Tehlikeli Madde Komisyonu"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cr-scope">Kapsam</Label>
                <select
                  id="cr-scope"
                  value={ruleScope}
                  onChange={(e) => setRuleScope(e.target.value as CommissionRule['scopeType'])}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                >
                  <option value="yuk_tipi">Yük Tipine Göre</option>
                  <option value="uye_segmenti">Üye Segmentine Göre</option>
                  <option value="genel">Genel Platform</option>
                </select>
              </div>
              <div className="grid gap-3 grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="cr-target">Hedef Anahtar</Label>
                  <Input
                    id="cr-target"
                    value={ruleTarget}
                    onChange={(e) => setRuleTarget(e.target.value)}
                    placeholder="ADR / Kurumsal"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="cr-rate">Oran (%)</Label>
                  <Input
                    id="cr-rate"
                    type="number"
                    step="0.5"
                    min="0"
                    max="40"
                    value={ruleRate}
                    onChange={(e) => setRuleRate(e.target.value)}
                    required
                  />
                </div>
              </div>
              <Button type="submit" size="sm" disabled={!canEditFinance} className="w-full whitespace-nowrap">
                <Plus className="h-4 w-4" />
                Komisyon Kuralı Ekle
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
