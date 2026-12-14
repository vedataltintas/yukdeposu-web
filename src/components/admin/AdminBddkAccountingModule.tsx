import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDownToLine,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  FileSpreadsheet,
  FileText,
  History,
  KeyRound,
  Landmark,
  Lock,
  Receipt,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  buildReversalEntry,
  calculateMarketplaceSplit,
  computeLedgerDiscrepancy,
  createFinancialAuditEntry,
  formatIbanDisplay,
  formatTry,
  loadBddkFinanceState,
  round2,
  saveBddkFinanceState,
  taxpayerTypeLabel,
  validateTurkishIban,
  type BddkFinanceState,
  type CommissionInvoiceRecord,
  type FinancialAuditEntry,
  type PaymentGatewayProvider,
  type ReconciliationLedgerEntry,
  type SubMerchantKycStatus,
} from '@/lib/bddk-finance-store';
import {
  exportReconciliationCsv,
  exportReconciliationPdf,
  exportReconciliationXlsx,
} from '@/lib/bddk-finance-exports';
import { getFirebaseAuthOrNull } from '@/lib/firebase';
import { useCurrency } from '@/hooks/useCurrency';

type FinanceSubTab =
  | 'ledger40'
  | 'pending_reconcile'
  | 'carrier_payouts'
  | 'commission_invoices'
  | 'sub_merchants'
  | 'gateway_audit';

interface GatewayConfigSafeStatus {
  activeProvider: PaymentGatewayProvider;
  iyzico: {
    mode: 'sandbox' | 'production';
    apiKeyConfigured: boolean;
    apiKeyMasked: string;
    secretKeyConfigured: boolean;
    secretKeyMasked: string;
    ready: boolean;
  };
  paytr: {
    mode: 'sandbox' | 'production';
    merchantIdConfigured: boolean;
    merchantIdMasked: string;
    merchantKeyConfigured: boolean;
    merchantSaltConfigured: boolean;
    ready: boolean;
  };
  commissionRatePercent: number;
  carrierSharePercent: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

interface AdminBddkAccountingModuleProps {
  actorName: string;
  actorDepartment: string;
  clientIp: string;
  canApprove: boolean;
  onForwardAudit?: (entry: { module: string; actionSummary: string; targetRef: string }) => void;
}

function isoDateDaysAgo(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

export function AdminBddkAccountingModule({
  actorName,
  actorDepartment,
  clientIp,
  canApprove,
  onForwardAudit,
}: AdminBddkAccountingModuleProps) {
  const { symbol: currencySymbol } = useCurrency();
  const [state, setState] = useState<BddkFinanceState>(() => loadBddkFinanceState());
  const [subTab, setSubTab] = useState<FinanceSubTab>('ledger40');

  // 40 Günlük Defter Filtreleri
  const [dateFrom, setDateFrom] = useState<string>(() => isoDateDaysAgo(40));
  const [dateTo, setDateTo] = useState<string>(() => isoDateDaysAgo(0));
  const [methodFilter, setMethodFilter] = useState<'all' | 'kredi_karti' | 'havale_eft'>('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'mutabakat_bekliyor' | 'mutabik' | 'mutabakat_farki' | 'ters_kayit'
  >('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Banka ekstre tutarı girme haritası (satır bazlı)
  const [bankAmountDrafts, setBankAmountDrafts] = useState<Record<string, string>>({});

  // Ters Kayıt (İade / Düzeltme) formu
  const [reversingEntryId, setReversingEntryId] = useState<string | null>(null);
  const [reversalReason, setReversalReason] = useState('');

  // Taşıyıcı EFT Dekont girişi
  const [payoutReceiptDrafts, setPayoutReceiptDrafts] = useState<Record<string, string>>({});

  // Alt Üye İşyeri (KYC) key düzenleme
  const [subKeyDrafts, setSubKeyDrafts] = useState<Record<string, string>>({});
  const [kycNoteDrafts, setKycNoteDrafts] = useState<Record<string, string>>({});

  // Ödeme Altyapısı (iyzico / PayTR) Sunucu Konfigürasyonu
  const [gatewayStatus, setGatewayStatus] = useState<GatewayConfigSafeStatus | null>(null);
  const [gatewayLoading, setGatewayLoading] = useState(false);
  const [gatewaySaving, setGatewaySaving] = useState(false);
  const [activeProviderDraft, setActiveProviderDraft] = useState<PaymentGatewayProvider>('iyzico');
  const [iyzicoModeDraft, setIyzicoModeDraft] = useState<'sandbox' | 'production'>('sandbox');
  const [iyzicoApiKeyDraft, setIyzicoApiKeyDraft] = useState('');
  const [iyzicoSecretKeyDraft, setIyzicoSecretKeyDraft] = useState('');
  const [paytrModeDraft, setPaytrModeDraft] = useState<'sandbox' | 'production'>('sandbox');
  const [paytrMerchantIdDraft, setPaytrMerchantIdDraft] = useState('');
  const [paytrMerchantKeyDraft, setPaytrMerchantKeyDraft] = useState('');
  const [paytrMerchantSaltDraft, setPaytrMerchantSaltDraft] = useState('');

  useEffect(() => {
    const onUpdated = () => setState(loadBddkFinanceState());
    window.addEventListener('bddk-finance-updated', onUpdated);
    return () => window.removeEventListener('bddk-finance-updated', onUpdated);
  }, []);

  const persistWithAudit = useCallback(
    async (
      updater: (prev: BddkFinanceState) => BddkFinanceState,
      auditPayload: {
        actionType: FinancialAuditEntry['actionType'];
        summary: string;
        targetRef: string;
        amountTry?: number;
      }
    ) => {
      const current = loadBddkFinanceState();
      const next = updater(current);
      const auditRow = await createFinancialAuditEntry({
        actorName,
        actorDepartment,
        actionType: auditPayload.actionType,
        summary: auditPayload.summary,
        targetRef: auditPayload.targetRef,
        amountTry: auditPayload.amountTry,
        ipAddress: clientIp,
        previousHash: next.auditLogs[0]?.integrityHash || 'GENESIS-FINANCE-6493',
      });
      const finalState: BddkFinanceState = {
        ...next,
        auditLogs: [auditRow, ...next.auditLogs],
      };
      saveBddkFinanceState(finalState);
      setState(finalState);
      onForwardAudit?.({
        module: 'Muhasebe & Finans (BDDK 6493)',
        actionSummary: auditPayload.summary,
        targetRef: auditPayload.targetRef,
      });
    },
    [actorDepartment, actorName, clientIp, onForwardAudit]
  );

  // Sunucu taraflı ödeme altyapısı ayarlarını çek
  const fetchGatewayConfig = useCallback(async () => {
    const auth = getFirebaseAuthOrNull();
    const token = await auth?.currentUser?.getIdToken().catch(() => null);
    if (!token) return;
    setGatewayLoading(true);
    try {
      const res = await fetch('/api/finance/gateway-config', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as GatewayConfigSafeStatus;
        setGatewayStatus(data);
        setActiveProviderDraft(data.activeProvider);
        setIyzicoModeDraft(data.iyzico.mode);
        setPaytrModeDraft(data.paytr.mode);
      }
    } catch {
      // ignore offline
    } finally {
      setGatewayLoading(false);
    }
  }, []);

  useEffect(() => {
    if (subTab === 'gateway_audit') {
      void fetchGatewayConfig();
    }
  }, [subTab, fetchGatewayConfig]);

  // 40 Günlük Filtrelenmiş Defter
  const filteredEntries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return state.ledgerEntries.filter((e) => {
      if (dateFrom && e.islemTarihi < dateFrom) return false;
      if (dateTo && e.islemTarihi > dateTo) return false;
      if (methodFilter !== 'all' && e.odemeYontemi !== methodFilter) return false;
      if (statusFilter !== 'all' && e.mutabakatDurumu !== statusFilter) return false;
      if (q) {
        const hay = `${e.id} ${e.ihaleKodu} ${e.musteriUnvan} ${e.tasiyiciUnvan} ${e.tasiyiciIban} ${e.guzergah}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.ledgerEntries, dateFrom, dateTo, methodFilter, statusFilter, searchTerm]);

  // 40 Günlük Zaman Çizelgesi Kovaları (Her gün için durum göstergesi)
  const timeline40Days = useMemo(() => {
    const buckets: Array<{
      date: string;
      shortLabel: string;
      count: number;
      hasDiscrepancy: boolean;
      hasPending: boolean;
      totalTry: number;
    }> = [];
    for (let i = 39; i >= 0; i--) {
      const iso = isoDateDaysAgo(i);
      const dayEntries = state.ledgerEntries.filter((e) => e.islemTarihi === iso);
      buckets.push({
        date: iso,
        shortLabel: `${iso.slice(8, 10)}.${iso.slice(5, 7)}`,
        count: dayEntries.length,
        hasDiscrepancy: dayEntries.some((e) => e.mutabakatDurumu === 'mutabakat_farki'),
        hasPending: dayEntries.some((e) => e.mutabakatDurumu === 'mutabakat_bekliyor'),
        totalTry: round2(dayEntries.reduce((s, e) => s + e.sistemTutariTry, 0)),
      });
    }
    return buckets;
  }, [state.ledgerEntries]);

  // Özet Finansal Göstergeler
  const metrics = useMemo(() => {
    const activeEntries = state.ledgerEntries.filter((e) => !e.isReversal);
    const totalVolumeTry = round2(state.ledgerEntries.reduce((s, e) => s + e.sistemTutariTry, 0));
    const netCommissionTry = round2(
      state.ledgerEntries.reduce((s, e) => s + e.platformKomisyonTry, 0)
    );
    const pendingReconcileCount = activeEntries.filter(
      (e) => e.mutabakatDurumu === 'mutabakat_bekliyor'
    ).length;
    const discrepancyCount = activeEntries.filter(
      (e) => e.mutabakatDurumu === 'mutabakat_farki'
    ).length;
    const pendingCarrierPayoutTry = round2(
      activeEntries
        .filter((e) => e.tasiyiciOdemeDurumu === 'odeme_bekliyor')
        .reduce((s, e) => s + e.tasiyiciHakEdisTry, 0)
    );
    const pendingInvoiceCount = state.commissionInvoices.filter(
      (i) => i.durum === 'kesilecek'
    ).length;
    const pendingKycCount = state.subMerchants.filter(
      (s) => s.kycOnayDurumu !== 'Onaylandı'
    ).length;

    return {
      totalVolumeTry,
      netCommissionTry,
      pendingReconcileCount,
      discrepancyCount,
      pendingCarrierPayoutTry,
      pendingInvoiceCount,
      pendingKycCount,
    };
  }, [state]);

  // Banka Ekstresi Eşleştirme & Mutabakat Onayı
  const handleConfirmReconciliation = async (entry: ReconciliationLedgerEntry) => {
    if (!canApprove) {
      toast.error('Banka mutabakatı onaylamak için Muhasebe/Finans Onay yetkisi gereklidir.');
      return;
    }
    const rawDraft = bankAmountDrafts[entry.id];
    const parsedBankAmount =
      rawDraft !== undefined && rawDraft.trim() !== ''
        ? Number(rawDraft.replace(',', '.'))
        : entry.bankaEkstreTutariTry ?? entry.sistemTutariTry;

    if (!Number.isFinite(parsedBankAmount) || parsedBankAmount <= 0) {
      toast.error(`Geçerli bir banka ekstre tutarı (${currencySymbol}) giriniz.`);
      return;
    }

    const { farkTutariTry, hasDiscrepancy } = computeLedgerDiscrepancy(
      entry.sistemTutariTry,
      parsedBankAmount
    );
    const today = new Date().toISOString().slice(0, 10);

    await persistWithAudit(
      (prev) => {
        const nextEntries = prev.ledgerEntries.map((item) => {
          if (item.id !== entry.id) return item;
          return {
            ...item,
            bankaEkstreTutariTry: round2(parsedBankAmount),
            farkTutariTry,
            mutabakatDurumu: hasDiscrepancy ? ('mutabakat_farki' as const) : ('mutabik' as const),
            musteriOdemeDurumu: hasDiscrepancy
              ? `Mutabakat Farkı Tespit Edildi (${formatTry(farkTutariTry)})`
              : item.odemeYontemi === 'havale_eft'
                ? 'Havale Mutabık — Banka Ekstresi Doğrulandı'
                : 'Tahsilat Mutabık (POS Valör Eşleşti)',
            mutabakatOnaylayan: actorName,
            mutabakatOnayTarihi: today,
            tasiyiciOdemeDurumu:
              !hasDiscrepancy && item.teslimatOnaylandi && item.tasiyiciOdemeDurumu === 'emanette_bekliyor'
                ? ('odeme_bekliyor' as const)
                : item.tasiyiciOdemeDurumu,
          };
        });

        // Mutabık olan işlem için %5 Komisyon Faturası Kesilecekler kaydı oluştur
        let nextInvoices = prev.commissionInvoices;
        if (!hasDiscrepancy && !prev.commissionInvoices.some((inv) => inv.ledgerEntryId === entry.id)) {
          const split = calculateMarketplaceSplit(entry.sistemTutariTry);
          const matchedCarrier = prev.subMerchants.find(
            (s) => s.carrierUid === entry.tasiyiciUid || s.yasalUnvan === entry.tasiyiciUnvan
          );
          const newInv: CommissionInvoiceRecord = {
            id: `KMF-${new Date().getFullYear()}-${String(prev.commissionInvoices.length + 1).padStart(3, '0')}`,
            ledgerEntryId: entry.id,
            ihaleKodu: entry.ihaleKodu,
            islemTarihi: entry.islemTarihi,
            musteriUnvan: entry.musteriUnvan,
            tasiyiciUnvan: entry.tasiyiciUnvan,
            tasiyiciVkn: matchedCarrier?.vergiNoVeyaTckn || 'Belirtilmedi',
            toplamIhaleTutariTry: split.grossAmountTry,
            komisyonOraniYuzde: 5,
            matrahTry: split.commissionVatExclTry,
            kdvOraniYuzde: 20,
            kdvTutariTry: split.commissionVatTry,
            toplamKomisyonTry: split.platformCommissionTry,
            durum: 'kesilecek',
          };
          nextInvoices = [newInv, ...prev.commissionInvoices];
        }

        return {
          ...prev,
          ledgerEntries: nextEntries,
          commissionInvoices: nextInvoices,
        };
      },
      {
        actionType: entry.odemeYontemi === 'havale_eft' ? 'HAVALE_ONAY' : 'MUTABAKAT_ONAY',
        summary: hasDiscrepancy
          ? `${entry.ihaleKodu} mutabakatında FARK tespit edildi! Sistem: ${formatTry(entry.sistemTutariTry)}, Banka: ${formatTry(parsedBankAmount)}, Fark: ${formatTry(farkTutariTry)}.`
          : `${entry.ihaleKodu} (${formatTry(parsedBankAmount)}) banka ekstresi ile eşleştirilip mutabık olarak onaylandı.`,
        targetRef: entry.ihaleKodu,
        amountTry: round2(parsedBankAmount),
      }
    );

    if (hasDiscrepancy) {
      toast.error(
        `Mutabakat Farkı Tespit Edildi (${formatTry(farkTutariTry)})! Satır kırmızı uyuşmazlık uyarısıyla işaretlendi.`
      );
    } else {
      toast.success(
        `${entry.ihaleKodu} banka mutabakatı onaylandı ve %5 komisyon kaydı faturalandırma kuyruğuna eklendi.`
      );
    }
  };

  // Ters Kayıt (İade / Düzeltme) — Onaylı kayıtlar ASLA silinmez!
  const handleCreateReversal = async (entry: ReconciliationLedgerEntry) => {
    if (!canApprove) {
      toast.error('Ters kayıt oluşturmak için Muhasebe/Finans Onay yetkisi gereklidir.');
      return;
    }
    const cleanReason = reversalReason.trim();
    if (cleanReason.length < 8) {
      toast.error('Ters kayıt (İade/Düzeltme) için en az 8 karakterlik resmi muhasebe gerekçesi giriniz.');
      return;
    }
    const reversal = buildReversalEntry(entry, cleanReason, actorName);
    await persistWithAudit(
      (prev) => ({
        ...prev,
        ledgerEntries: [
          reversal,
          ...prev.ledgerEntries.map((item) =>
            item.id === entry.id
              ? {
                  ...item,
                  mutabakatDurumu: 'ters_kayit' as const,
                  tasiyiciOdemeDurumu: 'ters_kayit' as const,
                  musteriOdemeDurumu: `Ters Kayıt İle Düzeltildi (${reversal.id})`,
                  notlar: `${item.notlar ? `${item.notlar} | ` : ''}Ters Kayıt Ref: ${reversal.id}`,
                }
              : item
          ),
        ],
        commissionInvoices: prev.commissionInvoices.map((inv) =>
          inv.ledgerEntryId === entry.id ? { ...inv, durum: 'iptal_ters_kayit' as const } : inv
        ),
      }),
      {
        actionType: 'TERS_KAYIT',
        summary: `${entry.id} (${entry.ihaleKodu}) için ${reversal.id} numaralı Ters Kayıt oluşturuldu (${formatTry(reversal.sistemTutariTry)}). Gerekçe: ${cleanReason}`,
        targetRef: reversal.id,
        amountTry: reversal.sistemTutariTry,
      }
    );
    setReversingEntryId(null);
    setReversalReason('');
    toast.success(`Ters Kayıt (${reversal.id}) deftere işlendi; asıl kayıt silinmeden muhasebe izi korundu.`);
  };

  // Teslimat Onayı & Taşıyıcı %95 Ödeme Akışı
  const handleApproveDeliveryForPayout = async (entry: ReconciliationLedgerEntry) => {
    await persistWithAudit(
      (prev) => ({
        ...prev,
        ledgerEntries: prev.ledgerEntries.map((item) =>
          item.id === entry.id
            ? {
                ...item,
                teslimatOnaylandi: true,
                tasiyiciOdemeDurumu:
                  item.tasiyiciOdemeDurumu === 'emanette_bekliyor'
                    ? ('odeme_bekliyor' as const)
                    : item.tasiyiciOdemeDurumu,
              }
            : item
        ),
      }),
      {
        actionType: 'TASIYICI_ODEME',
        summary: `${entry.ihaleKodu} teslimat onayı doğrulandı; %95 hak ediş (${formatTry(entry.tasiyiciHakEdisTry)}) ödeme kuyruğuna alındı.`,
        targetRef: entry.ihaleKodu,
        amountTry: entry.tasiyiciHakEdisTry,
      }
    );
    toast.success(`${entry.ihaleKodu} taşıyıcı hak edişi "Ödeme Bekliyor" durumuna geçirildi.`);
  };

  const handleMarkCarrierPaid = async (entry: ReconciliationLedgerEntry) => {
    if (!canApprove) {
      toast.error('Taşıyıcı hak ediş ödemesi onaylamak için yetkiniz yok.');
      return;
    }
    const receipt = (payoutReceiptDrafts[entry.id] || '').trim();
    if (receipt.length < 4) {
      toast.error('Ödeme tamamlanmadan önce banka EFT/Havale dekont referans numarası zorunludur.');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    await persistWithAudit(
      (prev) => ({
        ...prev,
        ledgerEntries: prev.ledgerEntries.map((item) =>
          item.id === entry.id
            ? {
                ...item,
                teslimatOnaylandi: true,
                tasiyiciOdemeDurumu: 'odendi' as const,
                tasiyiciOdemeDekontRef: receipt,
                tasiyiciOdemeTarihi: today,
              }
            : item
        ),
      }),
      {
        actionType: 'TASIYICI_ODEME',
        summary: `${entry.tasiyiciUnvan} hesabına (${entry.tasiyiciIban}) %95 net hak ediş (${formatTry(entry.tasiyiciHakEdisTry)}) ödendi. Dekont: ${receipt}`,
        targetRef: entry.ihaleKodu,
        amountTry: entry.tasiyiciHakEdisTry,
      }
    );
    toast.success(`Taşıyıcı ödemesi tamamlandı ve dekont (${receipt}) kaydedildi.`);
  };

  // %5 Komisyon Faturası Kes
  const handleIssueCommissionInvoice = async (invoice: CommissionInvoiceRecord) => {
    if (!canApprove) {
      toast.error('e-Fatura kesim onayı için Muhasebe/Finans yetkisi gereklidir.');
      return;
    }
    const faturaNo = `YDP${new Date().getFullYear()}${String(Date.now()).slice(-9)}`;
    const ettn = `ETTN-${invoice.ihaleKodu}-${String(Date.now()).slice(-4)}`;
    const today = new Date().toISOString().slice(0, 10);
    await persistWithAudit(
      (prev) => ({
        ...prev,
        commissionInvoices: prev.commissionInvoices.map((inv) =>
          inv.id === invoice.id
            ? {
                ...inv,
                durum: 'kesildi' as const,
                faturaNo,
                ettn,
                kesimTarihi: today,
                kesenPersonel: `${actorName} (${actorDepartment})`,
              }
            : inv
        ),
      }),
      {
        actionType: 'KOMISYON_FATURA',
        summary: `${invoice.ihaleKodu} için %5 komisyon e-Faturası kesildi (${faturaNo}) — Matrah: ${formatTry(invoice.matrahTry)}, KDV %20: ${formatTry(invoice.kdvTutariTry)}, Toplam: ${formatTry(invoice.toplamKomisyonTry)}.`,
        targetRef: faturaNo,
        amountTry: invoice.toplamKomisyonTry,
      }
    );
    toast.success(`%5 Komisyon e-Faturası kesildi: ${faturaNo}`);
  };

  // BDDK Alt Üye İşyeri (KYC) Kararı
  const handleSubMerchantDecision = async (
    profileId: string,
    decision: SubMerchantKycStatus
  ) => {
    if (!canApprove) {
      toast.error('BDDK Alt Üye İşyeri (KYC) onayı için yetkiniz yok.');
      return;
    }
    const target = state.subMerchants.find((s) => s.id === profileId);
    if (!target) return;

    const ibanValid = validateTurkishIban(target.iban).valid;
    if (decision === 'Onaylandı' && !ibanValid) {
      toast.error('Geçersiz TR IBAN kaydı bulunan taşıyıcı BDDK Alt Üye İşyeri olarak onaylanamaz.');
      return;
    }

    const customKey = (subKeyDrafts[profileId] || '').trim();
    const generatedKey =
      target.provider === 'iyzico'
        ? customKey || target.subMerchantKey || `IYZ-SM-${String(Date.now()).slice(-6)}-TR`
        : customKey || target.subMerchantId || `PTR-SUB-${String(Date.now()).slice(-6)}`;
    const note =
      (kycNoteDrafts[profileId] || '').trim() ||
      (decision === 'Onaylandı'
        ? 'BDDK 6493 Alt Üye İşyeri belgeleri ve IBAN doğrulaması onaylandı.'
        : decision === 'Eksik Evrak'
          ? 'Eksik evrak nedeniyle kredi kartı tahsilatı kilitlendi.'
          : 'İnceleme bekliyor.');

    await persistWithAudit(
      (prev) => ({
        ...prev,
        subMerchants: prev.subMerchants.map((sm) => {
          if (sm.id !== profileId) return sm;
          return {
            ...sm,
            kycOnayDurumu: decision,
            kycNotu: note,
            subMerchantKey:
              decision === 'Onaylandı' && sm.provider === 'iyzico'
                ? generatedKey
                : sm.subMerchantKey,
            subMerchantId:
              decision === 'Onaylandı' && sm.provider === 'paytr'
                ? generatedKey
                : sm.subMerchantId,
            approvedAt: decision === 'Onaylandı' ? new Date().toISOString().slice(0, 10) : undefined,
            approvedBy: decision === 'Onaylandı' ? `${actorName} (${actorDepartment})` : undefined,
            updatedAt: new Date().toISOString().slice(0, 10),
          };
        }),
      }),
      {
        actionType: 'KYC_KARAR',
        summary: `${target.yasalUnvan} BDDK Alt Üye İşyeri KYC statüsü "${decision}" yapıldı (${decision === 'Onaylandı' ? generatedKey : note}).`,
        targetRef: target.id,
      }
    );

    toast.success(
      decision === 'Onaylandı'
        ? `${target.yasalUnvan} onaylandı (${generatedKey}). Kredi kartı split tahsilatı aktif edildi.`
        : `${target.yasalUnvan} statüsü "${decision}" olarak güncellendi.`
    );
  };

  // Ödeme Altyapısı (iyzico / PayTR) Sunucu Güncellemesi
  const handleSaveGatewayConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canApprove) {
      toast.error('Ödeme altyapısı API anahtarlarını güncelleme yetkiniz yok.');
      return;
    }
    const auth = getFirebaseAuthOrNull();
    const token = await auth?.currentUser?.getIdToken().catch(() => null);
    if (!token) {
      toast.error('Sunucu doğrulaması için aktif yönetici oturumu bulunamadı.');
      return;
    }

    setGatewaySaving(true);
    try {
      const payload: Record<string, string> = {
        activeProvider: activeProviderDraft,
        iyzicoMode: iyzicoModeDraft,
        paytrMode: paytrModeDraft,
      };
      if (iyzicoApiKeyDraft.trim()) payload.iyzicoApiKey = iyzicoApiKeyDraft.trim();
      if (iyzicoSecretKeyDraft.trim()) payload.iyzicoSecretKey = iyzicoSecretKeyDraft.trim();
      if (paytrMerchantIdDraft.trim()) payload.paytrMerchantId = paytrMerchantIdDraft.trim();
      if (paytrMerchantKeyDraft.trim()) payload.paytrMerchantKey = paytrMerchantKeyDraft.trim();
      if (paytrMerchantSaltDraft.trim()) payload.paytrMerchantSalt = paytrMerchantSaltDraft.trim();

      const res = await fetch('/api/finance/gateway-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Ödeme altyapısı ayarları sunucuya kaydedilemedi.');
      }

      const updated = (await res.json()) as GatewayConfigSafeStatus;
      setGatewayStatus(updated);
      // Hassas girdileri tarayıcı belleğinden derhal temizle
      setIyzicoApiKeyDraft('');
      setIyzicoSecretKeyDraft('');
      setPaytrMerchantIdDraft('');
      setPaytrMerchantKeyDraft('');
      setPaytrMerchantSaltDraft('');

      await persistWithAudit(
        (prev) => prev,
        {
          actionType: 'API_AYAR_DEGISIKLIK',
          summary: `Ödeme altyapısı sunucu yapılandırması güncellendi (Aktif: ${updated.activeProvider.toUpperCase()}, iyzico: ${updated.iyzico.mode === 'production' ? 'Canlı' : 'Test'}, PayTR: ${updated.paytr.mode === 'production' ? 'Canlı' : 'Test'}).`,
          targetRef: `GATEWAY-${updated.activeProvider.toUpperCase()}`,
        }
      );

      toast.success(
        'Ödeme altyapısı (iyzico / PayTR) ayarları yalnızca sunucu tarafında güvenli olarak güncellendi.'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Ayarlar kaydedilemedi.');
    } finally {
      setGatewaySaving(false);
    }
  };

  const dateRangeLabel = `${dateFrom} / ${dateTo}`;

  const handleExport = async (type: 'xlsx' | 'csv' | 'pdf') => {
    if (filteredEntries.length === 0) {
      toast.error('Dışa aktarılacak mutabakat kaydı bulunamadı.');
      return;
    }
    try {
      let fileName = '';
      if (type === 'xlsx') {
        fileName = exportReconciliationXlsx(
          filteredEntries,
          state.commissionInvoices,
          dateRangeLabel
        );
      } else if (type === 'csv') {
        fileName = exportReconciliationCsv(filteredEntries, dateRangeLabel);
      } else {
        fileName = await exportReconciliationPdf({
          entries: filteredEntries,
          dateRangeLabel,
          actorName,
        });
      }
      toast.success(`40 Günlük Banka Mutabakatı raporu indirildi: ${fileName}`);
    } catch {
      toast.error('Rapor dışa aktarılamadı.');
    }
  };

  const pendingReconcileEntries = useMemo(
    () =>
      state.ledgerEntries.filter(
        (e) => e.mutabakatDurumu === 'mutabakat_bekliyor' || e.mutabakatDurumu === 'mutabakat_farki'
      ),
    [state.ledgerEntries]
  );

  const carrierPayoutEntries = useMemo(
    () => state.ledgerEntries.filter((e) => !e.isReversal),
    [state.ledgerEntries]
  );

  return (
    <div className="space-y-5">
      {/* Üst Başlık & BDDK 6493 Uyumluluk Şeridi */}
      <div className="rounded-xl border border-slate-200 bg-slate-900 p-5 text-white shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
              <Landmark className="h-4 w-4" />
              BDDK 6493 Sayılı Kanun Uyumlu Pazaryeri Muhasebe & Finans Departmanı
            </div>
            <h2 className="text-xl font-bold tracking-tight">
              Alt Üye İşyeri (Sub-Merchant), Hibrit %95/%5 Split & 40 Günlük Banka Mutabakatı
            </h2>
            <p className="text-xs text-slate-300">
              Onaylanmış tüm mutabakat ve ödeme kayıtları VUK ve BDDK gereği silinemez; hatalı işlemler
              yalnızca Ters Kayıt (İade/Düzeltme) ile düzeltilir ve SHA-256 ile mühürlenir.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="bg-emerald-600 text-white hover:bg-emerald-500"
              onClick={() => handleExport('xlsx')}
            >
              <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" />
              Excel (.xlsx)
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="bg-slate-800 text-white hover:bg-slate-700"
              onClick={() => handleExport('csv')}
            >
              <ArrowDownToLine className="mr-1.5 h-3.5 w-3.5" />
              CSV
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="bg-slate-800 text-white hover:bg-slate-700"
              onClick={() => handleExport('pdf')}
            >
              <FileText className="mr-1.5 h-3.5 w-3.5" />
              PDF Raporu
            </Button>
          </div>
        </div>

        {/* 5 KPI Kartı */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-lg border border-slate-700/80 bg-slate-800/80 p-3">
            <span className="text-[11px] text-slate-400">40 Günlük Toplam Hacim</span>
            <p className="mt-1 text-lg font-bold tabular-nums text-white">
              {formatTry(metrics.totalVolumeTry)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-700/80 bg-slate-800/80 p-3">
            <span className="text-[11px] text-slate-400">Net Platform Komisyonu (%5)</span>
            <p className="mt-1 text-lg font-bold tabular-nums text-emerald-400">
              {formatTry(metrics.netCommissionTry)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-700/80 bg-slate-800/80 p-3">
            <span className="text-[11px] text-slate-400">Bekleyen Banka Mutabakatı</span>
            <p className="mt-1 text-lg font-bold tabular-nums text-amber-300">
              {metrics.pendingReconcileCount} İşlem
            </p>
          </div>
          <div
            className={`rounded-lg border p-3 ${
              metrics.discrepancyCount > 0
                ? 'border-rose-500/80 bg-rose-950/70'
                : 'border-slate-700/80 bg-slate-800/80'
            }`}
          >
            <span className="flex items-center gap-1 text-[11px] text-rose-200">
              <AlertOctagon className="h-3.5 w-3.5" /> Mutabakat Farkı Uyarısı
            </span>
            <p className="mt-1 text-lg font-bold tabular-nums text-rose-300">
              {metrics.discrepancyCount} Uyuşmazlık
            </p>
          </div>
          <div className="rounded-lg border border-slate-700/80 bg-slate-800/80 p-3">
            <span className="text-[11px] text-slate-400">Ödenecek Taşıyıcı Hak Edişi (%95)</span>
            <p className="mt-1 text-lg font-bold tabular-nums text-sky-300">
              {formatTry(metrics.pendingCarrierPayoutTry)}
            </p>
          </div>
        </div>
      </div>

      {/* Alt Modül Sekmeleri */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          {
            key: 'ledger40' as const,
            label: '40 Günlük Banka Mutabakatı',
            icon: CalendarDays,
            badge: metrics.discrepancyCount > 0 ? `${metrics.discrepancyCount} Fark` : undefined,
            badgeRed: metrics.discrepancyCount > 0,
          },
          {
            key: 'pending_reconcile' as const,
            label: 'Bekleyen Banka Mutabakatları',
            icon: Clock,
            badge:
              pendingReconcileEntries.length > 0 ? String(pendingReconcileEntries.length) : undefined,
          },
          {
            key: 'carrier_payouts' as const,
            label: 'Taşıyıcı Ödemeleri (%95)',
            icon: Wallet,
          },
          {
            key: 'commission_invoices' as const,
            label: 'Komisyon Faturaları (%5)',
            icon: Receipt,
            badge: metrics.pendingInvoiceCount > 0 ? `${metrics.pendingInvoiceCount} Kesilecek` : undefined,
          },
          {
            key: 'sub_merchants' as const,
            label: 'Alt Üye İşyeri (BDDK KYC)',
            icon: ShieldCheck,
            badge: metrics.pendingKycCount > 0 ? `${metrics.pendingKycCount} Bekleyen` : undefined,
          },
          {
            key: 'gateway_audit' as const,
            label: 'Ödeme Altyapısı & Denetim Günlüğü',
            icon: Settings2,
          },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setSubTab(t.key)}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
              {t.badge && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    t.badgeRed
                      ? 'bg-rose-600 text-white'
                      : active
                        ? 'bg-white/20 text-white'
                        : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ==================== SEKME 1: 40 GÜNLÜK BANKA MUTABAKATI DEFTERİ ==================== */}
      {subTab === 'ledger40' && (
        <div className="space-y-4">
          {/* 40 Günlük Zaman Çizelgesi Görünümü */}
          <Card className="border-slate-200">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-sm font-bold text-slate-900">
                  40 Günlük Banka Mutabakatı Zaman Çizelgesi
                </CardTitle>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Mutabık
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> Onay Bekliyor
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm bg-rose-600" /> Mutabakat Farkı
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-sm bg-slate-200" /> İşlem Yok
                  </span>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-10 gap-1 sm:grid-cols-20">
                {timeline40Days.map((day) => {
                  const bg = day.hasDiscrepancy
                    ? 'bg-rose-600 text-white'
                    : day.hasPending
                      ? 'bg-amber-400 text-slate-900'
                      : day.count > 0
                        ? 'bg-emerald-500 text-white'
                        : 'bg-slate-100 text-slate-400';
                  return (
                    <button
                      key={day.date}
                      type="button"
                      title={`${day.date} • ${day.count} işlem • ${formatTry(day.totalTry)}`}
                      onClick={() => {
                        setDateFrom(day.date);
                        setDateTo(day.date);
                      }}
                      className={`flex h-9 flex-col items-center justify-center rounded text-[10px] font-semibold transition-transform hover:scale-105 ${bg}`}
                    >
                      <span>{day.shortLabel}</span>
                      {day.count > 0 && <span className="text-[9px] opacity-90">{day.count}</span>}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>Tek güne tıklayarak o günün banka hareketlerini filtreleyebilirsiniz.</span>
                <div className="flex gap-1.5">
                  {[
                    { label: 'Son 7 Gün', days: 7 },
                    { label: 'Son 14 Gün', days: 14 },
                    { label: 'Son 30 Gün', days: 30 },
                    { label: 'Son 40 Gün (Tam Pencere)', days: 40 },
                  ].map((p) => (
                    <button
                      key={p.days}
                      type="button"
                      onClick={() => {
                        setDateFrom(isoDateDaysAgo(p.days));
                        setDateTo(isoDateDaysAgo(0));
                      }}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Filtre Çubuğu */}
          <Card className="border-slate-200">
            <CardContent className="grid gap-3 pt-4 md:grid-cols-6">
              <div>
                <Label className="text-[11px] text-slate-600">Başlangıç Tarihi</Label>
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="mt-1 h-9 text-xs"
                />
              </div>
              <div>
                <Label className="text-[11px] text-slate-600">Bitiş Tarihi</Label>
                <Input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="mt-1 h-9 text-xs"
                />
              </div>
              <div>
                <Label className="text-[11px] text-slate-600">Ödeme Yöntemi</Label>
                <select
                  value={methodFilter}
                  onChange={(e) => setMethodFilter(e.target.value as typeof methodFilter)}
                  className="mt-1 flex h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                >
                  <option value="all">Tümü (Kart + Havale)</option>
                  <option value="kredi_karti">Kredi Kartı (iyzico / PayTR)</option>
                  <option value="havale_eft">Banka Havalesi / EFT</option>
                </select>
              </div>
              <div>
                <Label className="text-[11px] text-slate-600">Mutabakat Durumu</Label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                  className="mt-1 flex h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                >
                  <option value="all">Tüm Durumlar</option>
                  <option value="mutabakat_bekliyor">Mutabakat Bekliyor</option>
                  <option value="mutabik">Mutabık (Onaylı)</option>
                  <option value="mutabakat_farki">Mutabakat Farkı (Kırmızı)</option>
                  <option value="ters_kayit">Ters Kayıt (İade/Düzeltme)</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <Label className="text-[11px] text-slate-600">İhale Kodu / Firma / IBAN Ara</Label>
                <div className="relative mt-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <Input
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Örn: IHL-2026-1076, Anadolu Ekspres..."
                    className="h-9 pl-8 text-xs"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Mutabakat Defteri Tablosu */}
          <Card className="border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-3 py-3">Tarih / İhale</th>
                    <th className="px-3 py-3">Müşteri & Taşıyıcı</th>
                    <th className="px-3 py-3">Ödeme Kanalı</th>
                    <th className="px-3 py-3 text-right">Sistem Tutarı</th>
                    <th className="px-3 py-3 text-right">Banka Ekstresi</th>
                    <th className="px-3 py-3 text-right">Dağıtım (%95 / %5)</th>
                    <th className="px-3 py-3">Mutabakat Durumu</th>
                    <th className="px-3 py-3 text-right">Muhasebe İşlemi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredEntries.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                        Seçili 40 günlük filtre aralığında finansal kayıt bulunamadı.
                      </td>
                    </tr>
                  ) : (
                    filteredEntries.map((entry) => {
                      const isDiff = entry.mutabakatDurumu === 'mutabakat_farki';
                      const isReversal = entry.mutabakatDurumu === 'ters_kayit';
                      const isMatched = entry.mutabakatDurumu === 'mutabik';
                      return (
                        <tr
                          key={entry.id}
                          className={
                            isDiff
                              ? 'border-l-4 border-l-rose-600 bg-rose-50/90'
                              : isReversal
                                ? 'bg-amber-50/60 text-slate-700'
                                : 'bg-white hover:bg-slate-50/70'
                          }
                        >
                          <td className="px-3 py-3 align-top whitespace-nowrap">
                            <div className="font-mono font-bold text-slate-900">{entry.ihaleKodu}</div>
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              {entry.islemTarihi} {entry.islemSaati}
                            </div>
                            <div className="font-mono text-[10px] text-slate-400">{entry.id}</div>
                          </td>
                          <td className="px-3 py-3 align-top max-w-[230px]">
                            <div className="font-semibold text-slate-900 truncate">
                              {entry.musteriUnvan}
                            </div>
                            <div className="text-[11px] text-slate-600 truncate">
                              Taşıyıcı: {entry.tasiyiciUnvan}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">{entry.guzergah}</div>
                          </td>
                          <td className="px-3 py-3 align-top whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                                entry.odemeYontemi === 'kredi_karti'
                                  ? 'bg-indigo-50 text-indigo-800'
                                  : 'bg-emerald-50 text-emerald-800'
                              }`}
                            >
                              {entry.odemeYontemi === 'kredi_karti' ? (
                                <>
                                  <CreditCard className="h-3 w-3" /> Kart (
                                  {entry.odemeSaglayici.toUpperCase()})
                                </>
                              ) : (
                                <>
                                  <Building2 className="h-3 w-3" /> Havale / EFT
                                </>
                              )}
                            </span>
                            {entry.posValorTarihi && (
                              <div className="mt-1 text-[10px] text-slate-500">
                                POS Valör: {entry.posValorTarihi}
                              </div>
                            )}
                            {entry.musteriDekontRef && (
                              <div className="mt-1 font-mono text-[10px] text-slate-600">
                                Ref: {entry.musteriDekontRef}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 align-top text-right tabular-nums whitespace-nowrap">
                            <div className="font-bold text-slate-900">
                              {formatTry(entry.sistemTutariTry)}
                            </div>
                          </td>
                          <td className="px-3 py-3 align-top text-right tabular-nums whitespace-nowrap">
                            {isMatched || isReversal ? (
                              <div className="font-bold text-slate-900">
                                {entry.bankaEkstreTutariTry !== null
                                  ? formatTry(entry.bankaEkstreTutariTry)
                                  : '-'}
                              </div>
                            ) : (
                              <div className="flex flex-col items-end gap-1">
                                <Input
                                  type="number"
                                  step="0.01"
                                  value={
                                    bankAmountDrafts[entry.id] ??
                                    (entry.bankaEkstreTutariTry !== null
                                      ? String(entry.bankaEkstreTutariTry)
                                      : String(entry.sistemTutariTry))
                                  }
                                  onChange={(e) =>
                                    setBankAmountDrafts((prev) => ({
                                      ...prev,
                                      [entry.id]: e.target.value,
                                    }))
                                  }
                                  className="h-7 w-28 bg-white text-right font-mono text-xs"
                                />
                                {isDiff && (
                                  <span className="text-[10px] font-bold text-rose-700">
                                    Fark: {formatTry(entry.farkTutariTry)}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 align-top text-right tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-emerald-700">
                              %95: {formatTry(entry.tasiyiciHakEdisTry)}
                            </div>
                            <div className="text-[11px] text-slate-600">
                              %5: {formatTry(entry.platformKomisyonTry)}
                            </div>
                          </td>
                          <td className="px-3 py-3 align-top">
                            {isDiff ? (
                              <div className="space-y-1">
                                <span className="inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white">
                                  <AlertTriangle className="h-3 w-3" /> Mutabakat Farkı
                                </span>
                                <p className="text-[10px] font-semibold text-rose-800">
                                  Banka ekstresi ile sistem arasında {formatTry(entry.farkTutariTry)}{' '}
                                  uyuşmazlık var!
                                </p>
                              </div>
                            ) : isMatched ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                                  <CheckCircle2 className="h-3 w-3" /> Mutabık
                                </span>
                                {entry.mutabakatOnaylayan && (
                                  <p className="text-[10px] text-slate-500">
                                    Onay: {entry.mutabakatOnaylayan}
                                  </p>
                                )}
                              </div>
                            ) : isReversal ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 rounded bg-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-950">
                                  <RotateCcw className="h-3 w-3" /> Ters Kayıt
                                </span>
                                <p className="text-[10px] text-slate-600 max-w-[180px]">
                                  {entry.reversalReason || entry.musteriOdemeDurumu}
                                </p>
                              </div>
                            ) : (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                                  <Clock className="h-3 w-3" /> Bekliyor
                                </span>
                                <p className="text-[10px] text-slate-600">
                                  {entry.musteriOdemeDurumu}
                                </p>
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 align-top text-right whitespace-nowrap">
                            <div className="flex flex-col items-end gap-1.5">
                              {!isMatched && !isReversal && (
                                <Button
                                  type="button"
                                  size="sm"
                                  className="h-7 bg-emerald-700 px-2.5 text-[11px] text-white hover:bg-emerald-800"
                                  onClick={() => handleConfirmReconciliation(entry)}
                                >
                                  Mutabakatı Onayla (Eşleştir)
                                </Button>
                              )}
                              {!isReversal && !entry.isReversal && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 border-amber-300 px-2 text-[11px] text-amber-900 hover:bg-amber-50"
                                  onClick={() => {
                                    setReversingEntryId(entry.id);
                                    setReversalReason('');
                                  }}
                                >
                                  <RotateCcw className="mr-1 h-3 w-3" />
                                  Ters Kayıt Oluştur
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Ters Kayıt (İade / Düzeltme) Onay Kutusu — Silme Yoktur! */}
          {reversingEntryId && (
            <Card className="border-amber-300 bg-amber-50/70">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm font-bold text-amber-950">
                  <RotateCcw className="h-4 w-4 text-amber-700" />
                  Ters Kayıt (İade / Muhasebe Düzeltme Kaydı) — {reversingEntryId}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs text-amber-900">
                  Finansal güvenlik kuralı gereği onaylanmış veya işlenmiş hiçbir kayıt sistemden
                  silinemez. Bu işlem asıl kaydı koruyarak karşıt negatif tutarlı bir{' '}
                  <strong>Ters Kayıt</strong> oluşturur ve SHA-256 denetim günlüğüne yazar.
                </p>
                <div>
                  <Label className="text-xs font-semibold text-amber-950">
                    Resmi Ters Kayıt / İade Gerekçesi *
                  </Label>
                  <Input
                    value={reversalReason}
                    onChange={(e) => setReversalReason(e.target.value)}
                    placeholder="Örn: Müşteri mükerrer havale iadesi / Eksik tahsilat düzeltme kaydı"
                    className="mt-1 bg-white"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setReversingEntryId(null)}
                  >
                    Vazgeç
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="bg-amber-700 text-white hover:bg-amber-800"
                    onClick={() => {
                      const target = state.ledgerEntries.find((e) => e.id === reversingEntryId);
                      if (target) void handleCreateReversal(target);
                    }}
                  >
                    Negatif Ters Kaydı Deftere İşle
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* ==================== SEKME 2: BEKLEYEN BANKA MUTABAKATLARI ==================== */}
      {subTab === 'pending_reconcile' && (
        <div className="space-y-3">
          {pendingReconcileEntries.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-slate-500">
                Bekleyen POS valör veya banka havalesi mutabakatı bulunmuyor. Tüm kayıtlar mutabık.
              </CardContent>
            </Card>
          ) : (
            pendingReconcileEntries.map((entry) => {
              const isDiff = entry.mutabakatDurumu === 'mutabakat_farki';
              return (
                <Card
                  key={entry.id}
                  className={isDiff ? 'border-rose-400 bg-rose-50/70' : 'border-slate-200'}
                >
                  <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900">
                          {entry.ihaleKodu}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                            isDiff
                              ? 'bg-rose-600 text-white'
                              : entry.odemeYontemi === 'havale_eft'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-indigo-100 text-indigo-800'
                          }`}
                        >
                          {isDiff ? 'MUTABAKAT FARKI' : entry.musteriOdemeDurumu}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-800">
                        {entry.musteriUnvan} → {entry.tasiyiciUnvan} ({entry.guzergah})
                      </p>
                      <div className="flex flex-wrap gap-3 text-[11px] text-slate-600">
                        <span>Tarih: {entry.islemTarihi}</span>
                        {entry.havaleAciklamaKodu && (
                          <span className="font-mono font-semibold text-slate-800">
                            Açıklama Kodu: {entry.havaleAciklamaKodu}
                          </span>
                        )}
                        {entry.musteriDekontAdi && (
                          <span className="font-medium text-emerald-700">
                            Dekont: {entry.musteriDekontAdi} ({entry.musteriDekontRef})
                          </span>
                        )}
                        {entry.posValorTarihi && <span>POS Valör: {entry.posValorTarihi}</span>}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-end gap-3">
                      <div className="text-right text-xs tabular-nums">
                        <span className="text-[10px] text-slate-500">Sistem İhale Tutarı</span>
                        <p className="font-bold text-slate-900">
                          {formatTry(entry.sistemTutariTry)}
                        </p>
                      </div>
                      <div>
                        <Label className="text-[10px] text-slate-600">
                          Banka Ekstresindeki Gerçek Tutar ({currencySymbol})
                        </Label>
                        <Input
                          type="number"
                          step="0.01"
                          value={
                            bankAmountDrafts[entry.id] ??
                            (entry.bankaEkstreTutariTry !== null
                              ? String(entry.bankaEkstreTutariTry)
                              : String(entry.sistemTutariTry))
                          }
                          onChange={(e) =>
                            setBankAmountDrafts((prev) => ({
                              ...prev,
                              [entry.id]: e.target.value,
                            }))
                          }
                          className="mt-0.5 h-8 w-36 bg-white text-right font-mono text-xs"
                        />
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="bg-emerald-700 text-white hover:bg-emerald-800"
                        onClick={() => handleConfirmReconciliation(entry)}
                      >
                        <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                        Mutabakatı Onayla (Eşleştir)
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* ==================== SEKME 3: TAŞIYICI ÖDEMELERİ (%95 HAK EDİŞ) ==================== */}
      {subTab === 'carrier_payouts' && (
        <Card className="border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-3 py-3">İhale & Tarih</th>
                  <th className="px-3 py-3">Taşıyıcı & Resmi IBAN</th>
                  <th className="px-3 py-3 text-right">Net Hak Ediş (%95)</th>
                  <th className="px-3 py-3">Teslimat & Ödeme Durumu</th>
                  <th className="px-3 py-3 text-right">EFT / Hak Ediş İşlemi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {carrierPayoutEntries.map((entry) => (
                  <tr key={entry.id} className="bg-white hover:bg-slate-50/70">
                    <td className="px-3 py-3 align-top whitespace-nowrap">
                      <div className="font-mono font-bold text-slate-900">{entry.ihaleKodu}</div>
                      <div className="text-[11px] text-slate-500">{entry.islemTarihi}</div>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <div className="font-semibold text-slate-900">{entry.tasiyiciUnvan}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-slate-600">
                        <span>{formatIbanDisplay(entry.tasiyiciIban)}</span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(entry.tasiyiciIban);
                            toast.success('Taşıyıcı IBAN kopyalandı.');
                          }}
                          className="text-slate-400 hover:text-slate-800"
                          title="IBAN Kopyala"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="text-[10px] text-slate-500">
                        Alt Üye Ref: {entry.subMerchantRef}
                      </div>
                    </td>
                    <td className="px-3 py-3 align-top text-right tabular-nums whitespace-nowrap">
                      <div className="text-sm font-bold text-emerald-700">
                        {formatTry(entry.tasiyiciHakEdisTry)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        Brüt: {formatTry(entry.sistemTutariTry)}
                      </div>
                    </td>
                    <td className="px-3 py-3 align-top whitespace-nowrap">
                      {entry.tasiyiciOdemeDurumu === 'odendi' ? (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" /> Ödendi
                          </span>
                          <div className="font-mono text-[10px] text-slate-500">
                            Dekont: {entry.tasiyiciOdemeDekontRef} ({entry.tasiyiciOdemeTarihi})
                          </div>
                        </div>
                      ) : entry.tasiyiciOdemeDurumu === 'odeme_bekliyor' ? (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                          <Clock className="h-3 w-3" /> Ödeme Bekliyor (Teslimat Onaylı)
                        </span>
                      ) : entry.tasiyiciOdemeDurumu === 'ters_kayit' ? (
                        <span className="inline-flex items-center gap-1 rounded bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          Ters Kayıt İptal
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
                          <Lock className="h-3 w-3" /> Emanette (Teslimat Bekleniyor)
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 align-top text-right whitespace-nowrap">
                      {entry.tasiyiciOdemeDurumu === 'emanette_bekliyor' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() => handleApproveDeliveryForPayout(entry)}
                        >
                          Teslimatı Onayla → Ödeme Bekliyor
                        </Button>
                      )}
                      {entry.tasiyiciOdemeDurumu === 'odeme_bekliyor' && (
                        <div className="flex items-center justify-end gap-1.5">
                          <Input
                            value={payoutReceiptDrafts[entry.id] ?? ''}
                            onChange={(e) =>
                              setPayoutReceiptDrafts((prev) => ({
                                ...prev,
                                [entry.id]: e.target.value,
                              }))
                            }
                            placeholder="EFT Dekont No"
                            className="h-7 w-32 font-mono text-[11px]"
                          />
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 bg-slate-900 px-2.5 text-[11px] text-white hover:bg-slate-800"
                            onClick={() => handleMarkCarrierPaid(entry)}
                          >
                            Ödendi (Dekont Ekle)
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* ==================== SEKME 4: %5 KOMİSYON FATURALANDIRMA ==================== */}
      {subTab === 'commission_invoices' && (
        <Card className="border-slate-200 overflow-hidden">
          <CardHeader className="border-b border-slate-100 bg-slate-50/70 py-3">
            <CardTitle className="text-sm font-bold text-slate-900">
              Komisyon Faturası Kesilecekler & Kesilen %5 Hizmet Faturaları (KDV %20)
            </CardTitle>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-3 py-3">İhale / Tarih</th>
                  <th className="px-3 py-3">Fatura Muhatabı (Taşıyıcı)</th>
                  <th className="px-3 py-3 text-right">İhale Tutarı</th>
                  <th className="px-3 py-3 text-right">Matrah (KDV Hariç)</th>
                  <th className="px-3 py-3 text-right">KDV (%20)</th>
                  <th className="px-3 py-3 text-right">Toplam %5 Komisyon</th>
                  <th className="px-3 py-3">Durum / e-Fatura No</th>
                  <th className="px-3 py-3 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {state.commissionInvoices.map((inv) => (
                  <tr key={inv.id} className="bg-white hover:bg-slate-50/70">
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="font-mono font-bold text-slate-900">{inv.ihaleKodu}</div>
                      <div className="text-[11px] text-slate-500">{inv.islemTarihi}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-semibold text-slate-900">{inv.tasiyiciUnvan}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        VKN/TCKN: {inv.tasiyiciVkn}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {formatTry(inv.toplamIhaleTutariTry)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {formatTry(inv.matrahTry)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-600">
                      {formatTry(inv.kdvTutariTry)}
                    </td>
                    <td className="px-3 py-3 text-right font-bold tabular-nums text-emerald-700">
                      {formatTry(inv.toplamKomisyonTry)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {inv.durum === 'kesildi' ? (
                        <div>
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" /> Kesildi
                          </span>
                          <div className="mt-0.5 font-mono text-[10px] text-slate-600">
                            {inv.faturaNo}
                          </div>
                        </div>
                      ) : inv.durum === 'iptal_ters_kayit' ? (
                        <span className="rounded bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          Ters Kayıt İptal
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                          <Receipt className="h-3 w-3" /> Fatura Kesilecek
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      {inv.durum === 'kesilecek' && (
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 bg-slate-900 px-2.5 text-[11px] text-white hover:bg-slate-800"
                          onClick={() => handleIssueCommissionInvoice(inv)}
                        >
                          e-Fatura Kes & Numarala
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* ==================== SEKME 5: BDDK ALT ÜYE İŞYERİ (SUB-MERCHANT KYC) ==================== */}
      {subTab === 'sub_merchants' && (
        <div className="space-y-3">
          {state.subMerchants.map((sm) => {
            const ibanCheck = validateTurkishIban(sm.iban);
            return (
              <Card key={sm.id} className="border-slate-200">
                <CardContent className="p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-bold text-slate-900">{sm.yasalUnvan}</h4>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {taxpayerTypeLabel(sm.mukellefiyetTuru)}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                            sm.kycOnayDurumu === 'Onaylandı'
                              ? 'bg-emerald-100 text-emerald-800'
                              : sm.kycOnayDurumu === 'Eksik Evrak'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          KYC: {sm.kycOnayDurumu}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        VKN/TCKN: <span className="font-mono font-semibold">{sm.vergiNoVeyaTckn}</span>{' '}
                        • Vergi Dairesi: {sm.vergiDairesi} • Yetkili: {sm.yetkiliAdSoyad} (
                        {sm.yetkiliTelefon})
                      </p>
                      <p className="text-[11px] text-slate-500">Adres: {sm.yasalAdres}</p>
                    </div>
                    <div className="text-right text-xs">
                      <span className="text-[10px] uppercase text-slate-500">Resmi TR IBAN</span>
                      <p
                        className={`font-mono font-semibold ${
                          ibanCheck.valid ? 'text-emerald-800' : 'text-rose-700'
                        }`}
                      >
                        {formatIbanDisplay(sm.iban)}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {sm.bankaAdi} • {ibanCheck.valid ? 'MOD-97 Geçerli' : 'IBAN Hatalı'}
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-3 border-t border-slate-100 pt-3 md:grid-cols-3">
                    <div>
                      <Label className="text-[11px] text-slate-600">
                        {sm.provider === 'iyzico'
                          ? 'iyzico subMerchantKey'
                          : 'PayTR subMerchantId'}
                      </Label>
                      <Input
                        value={
                          subKeyDrafts[sm.id] ??
                          (sm.provider === 'iyzico' ? sm.subMerchantKey : sm.subMerchantId)
                        }
                        onChange={(e) =>
                          setSubKeyDrafts((prev) => ({ ...prev, [sm.id]: e.target.value }))
                        }
                        placeholder={
                          sm.provider === 'iyzico' ? 'IYZ-SM-XXXXXX-TR' : 'PTR-SUB-XXXXXX'
                        }
                        className="mt-1 h-8 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px] text-slate-600">KYC İnceleme Notu</Label>
                      <Input
                        value={kycNoteDrafts[sm.id] ?? sm.kycNotu}
                        onChange={(e) =>
                          setKycNoteDrafts((prev) => ({ ...prev, [sm.id]: e.target.value }))
                        }
                        className="mt-1 h-8 text-xs"
                      />
                    </div>
                    <div className="flex items-end justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 border-rose-300 text-xs text-rose-700 hover:bg-rose-50"
                        onClick={() => handleSubMerchantDecision(sm.id, 'Eksik Evrak')}
                      >
                        Eksik Evrak (Kartı Kilitle)
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 bg-emerald-700 text-xs text-white hover:bg-emerald-800"
                        onClick={() => handleSubMerchantDecision(sm.id, 'Onaylandı')}
                      >
                        Onayla & Alt Üye İşyeri Aç
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* ==================== SEKME 6: ÖDEME ALTYAPISI (İYZİCO / PAYTR) & DENETİM GÜNLÜĞÜ ==================== */}
      {subTab === 'gateway_audit' && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Sol: Sunucu Taraflı Ödeme Altyapısı Ayarları */}
          <Card className="border-slate-200 lg:col-span-6">
            <CardHeader className="border-b border-slate-100 bg-slate-50/70">
              <CardTitle className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <KeyRound className="h-4 w-4 text-slate-800" />
                Pazaryeri Ödeme Altyapısı Hazırlık Ayarları (iyzico / PayTR)
              </CardTitle>
              <p className="text-[11px] text-slate-600">
                API Key ve Secret Key değerleri tarayıcı deposuna (localStorage) asla yazılmaz;
                yalnızca yetkili yönetici oturumuyla sunucu belleğine iletilir ve maskeli gösterilir.
              </p>
            </CardHeader>
            <CardContent className="pt-4">
              {gatewayLoading ? (
                <p className="text-xs text-slate-500">Sunucu ödeme altyapısı durumu okunuyor...</p>
              ) : (
                <form onSubmit={handleSaveGatewayConfig} className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label className="text-xs font-semibold text-slate-700">
                        Aktif Pazaryeri Sağlayıcısı
                      </Label>
                      <select
                        value={activeProviderDraft}
                        onChange={(e) =>
                          setActiveProviderDraft(e.target.value as PaymentGatewayProvider)
                        }
                        className="mt-1 flex h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium"
                      >
                        <option value="iyzico">iyzico Pazaryeri (Split Payment)</option>
                        <option value="paytr">PayTR Pazaryeri (Alt Üye İşyeri)</option>
                      </select>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px]">
                      <span className="font-semibold text-slate-700">Otomatik Split Oranı:</span>
                      <p className="mt-0.5 font-bold text-emerald-700">
                        %95 Taşıyıcı Alt Üye İşyeri / %5 Platform Komisyonu
                      </p>
                    </div>
                  </div>

                  {/* iyzico Blok */}
                  <div className="space-y-2.5 rounded-lg border border-slate-200 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">iyzico Pazaryeri API</span>
                      <select
                        value={iyzicoModeDraft}
                        onChange={(e) =>
                          setIyzicoModeDraft(e.target.value as 'sandbox' | 'production')
                        }
                        className="h-7 rounded border border-slate-300 bg-white px-2 text-[11px] font-semibold"
                      >
                        <option value="sandbox">Test Modu (Sandbox)</option>
                        <option value="production">Canlı Mod (Production)</option>
                      </select>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <Label className="text-[11px] text-slate-600">
                          API Key{' '}
                          {gatewayStatus?.iyzico.apiKeyConfigured
                            ? `(${gatewayStatus.iyzico.apiKeyMasked})`
                            : '(Tanımsız)'}
                        </Label>
                        <Input
                          type="password"
                          autoComplete="off"
                          value={iyzicoApiKeyDraft}
                          onChange={(e) => setIyzicoApiKeyDraft(e.target.value)}
                          placeholder="Yeni iyzico API Key girin"
                          className="mt-1 h-8 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] text-slate-600">
                          Secret Key{' '}
                          {gatewayStatus?.iyzico.secretKeyConfigured ? '(Sunucuda Kayıtlı)' : '(Tanımsız)'}
                        </Label>
                        <Input
                          type="password"
                          autoComplete="off"
                          value={iyzicoSecretKeyDraft}
                          onChange={(e) => setIyzicoSecretKeyDraft(e.target.value)}
                          placeholder="Yeni iyzico Secret Key girin"
                          className="mt-1 h-8 text-xs font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* PayTR Blok */}
                  <div className="space-y-2.5 rounded-lg border border-slate-200 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">PayTR Pazaryeri API</span>
                      <select
                        value={paytrModeDraft}
                        onChange={(e) =>
                          setPaytrModeDraft(e.target.value as 'sandbox' | 'production')
                        }
                        className="h-7 rounded border border-slate-300 bg-white px-2 text-[11px] font-semibold"
                      >
                        <option value="sandbox">Test Modu (Sandbox)</option>
                        <option value="production">Canlı Mod (Production)</option>
                      </select>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <div>
                        <Label className="text-[11px] text-slate-600">
                          Merchant ID{' '}
                          {gatewayStatus?.paytr.merchantIdConfigured
                            ? `(${gatewayStatus.paytr.merchantIdMasked})`
                            : '(Tanımsız)'}
                        </Label>
                        <Input
                          type="password"
                          autoComplete="off"
                          value={paytrMerchantIdDraft}
                          onChange={(e) => setPaytrMerchantIdDraft(e.target.value)}
                          placeholder="Merchant ID"
                          className="mt-1 h-8 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] text-slate-600">
                          Merchant Key {gatewayStatus?.paytr.merchantKeyConfigured ? '(Kayıtlı)' : ''}
                        </Label>
                        <Input
                          type="password"
                          autoComplete="off"
                          value={paytrMerchantKeyDraft}
                          onChange={(e) => setPaytrMerchantKeyDraft(e.target.value)}
                          placeholder="Merchant Key"
                          className="mt-1 h-8 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] text-slate-600">
                          Merchant Salt {gatewayStatus?.paytr.merchantSaltConfigured ? '(Kayıtlı)' : ''}
                        </Label>
                        <Input
                          type="password"
                          autoComplete="off"
                          value={paytrMerchantSaltDraft}
                          onChange={(e) => setPaytrMerchantSaltDraft(e.target.value)}
                          placeholder="Merchant Salt"
                          className="mt-1 h-8 text-xs font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-slate-500">
                      {gatewayStatus?.updatedAt
                        ? `Son güncelleme: ${new Date(gatewayStatus.updatedAt).toLocaleString('tr-TR')} (${gatewayStatus.updatedBy})`
                        : 'Ortam değişkenlerinden (env) okunuyor.'}
                    </span>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={gatewaySaving}
                      className="bg-slate-900 text-white hover:bg-slate-800"
                    >
                      {gatewaySaving ? 'Sunucuya Kaydediliyor...' : 'Sunucu Ayarlarını Kaydet'}
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>

          {/* Sağ: Değiştirilemez Finansal Denetim Günlüğü */}
          <Card className="border-slate-200 lg:col-span-6">
            <CardHeader className="border-b border-slate-100 bg-slate-50/70">
              <CardTitle className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <History className="h-4 w-4 text-slate-800" />
                Değiştirilemez Finansal Denetim Günlüğü (SHA-256)
              </CardTitle>
              <p className="text-[11px] text-slate-600">
                Tüm mutabakat onayları, manuel havale eşleştirmeleri, ters kayıtlar ve API değişiklikleri
                personel adı, IP adresi ve zaman damgasıyla mühürlenir.
              </p>
            </CardHeader>
            <CardContent className="max-h-[460px] space-y-2.5 overflow-y-auto pt-4">
              {state.auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-semibold text-white">
                      {log.actionType}
                    </span>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {new Date(log.createdAt).toLocaleString('tr-TR')}
                    </span>
                  </div>
                  <p className="font-medium text-slate-900">{log.summary}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                    <span>
                      Personel: <strong>{log.actorName}</strong> ({log.actorDepartment}) • IP:{' '}
                      {log.ipAddress}
                    </span>
                    <span className="font-mono">SHA-256: {log.integrityHash.slice(0, 14)}…</span>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
