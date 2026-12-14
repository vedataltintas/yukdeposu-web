import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Fuel,
  Gauge,
  Landmark,
  Plus,
  Receipt,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Truck,
  Upload,
  UserCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { apiFetch } from '@/lib/api';
import {
  ADVANCE_CATEGORIES,
  COGS_CATEGORIES,
  GENERAL_OPEX_CATEGORIES,
  INCOME_CATEGORIES,
  ROAD_DRIVER_EXPENSE_CATEGORIES,
  VEHICLE_OPEX_CATEGORIES,
  calculateVatBreakdown,
  computeProfitAndLoss,
  computeVehicleUnitAnalytics,
  exportFinancePnlCsv,
  exportFinancePnlPdf,
  exportFinancePnlXlsx,
  filterFinanceTransactions,
  formatCompactNumber,
  resolvePnlDateRange,
  uploadFinanceReceiptFile,
  type FinanceCard,
  type FinanceCardType,
  type FinanceDashboardResponse,
  type FinanceTransaction,
  type FinanceTransactionSource,
  type FinanceTransactionType,
  type PnlDatePreset,
  type VatRate,
} from '@/lib/finance-accounting';
import { useCurrency } from '@/hooks/useCurrency';
import { useExchangeRate } from '@/hooks/useExchangeRate';
import { formatCurrency, normalizeCurrency } from '@/lib/currency';

type CompanyTab = 'cards' | 'pnl' | 'ledger' | 'approvals';
type SoloTab = 'expenses' | 'pnl';

interface TransactionFormState {
  type: FinanceTransactionType;
  source: FinanceTransactionSource;
  category: string;
  amount: string;
  vatRate: VatRate;
  vehicleCardId: string;
  driverCardId: string;
  transactionDate: string;
  odometerKm: string;
  description: string;
  receiptFile: File | null;
}

const todayIsoDate = () => new Date().toISOString().slice(0, 10);

const defaultTxForm = (
  type: FinanceTransactionType = 'EXPENSE',
  vehicleCardId = '',
  driverCardId = ''
): TransactionFormState => ({
  type,
  source: type === 'INCOME' ? 'EXTERNAL_FREIGHT' : 'MANUAL_ENTRY',
  category:
    type === 'INCOME'
      ? 'Harici Yük/Navlun Geliri'
      : type === 'ADVANCE'
        ? 'Yol Avansı'
        : 'Akaryakıt (Motorin/Benzin)',
  amount: '',
  vatRate: type === 'ADVANCE' ? 0 : 20,
  vehicleCardId,
  driverCardId,
  transactionDate: todayIsoDate(),
  odometerKm: '',
  description: '',
  receiptFile: null,
});

export function FinanceCenterPage() {
  const qc = useQueryClient();
  const { currency, symbol, perKmLabel, format: formatMoney } = useCurrency();
  const { eurToTry, formattedRate } = useExchangeRate();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['finance-dashboard'],
    queryFn: () => apiFetch<FinanceDashboardResponse>('/api/finance/dashboard'),
  });

  // Navigation & filter states
  const [companyTab, setCompanyTab] = useState<CompanyTab>('cards');
  const [soloTab, setSoloTab] = useState<SoloTab>('expenses');
  const [datePreset, setDatePreset] = useState<PnlDatePreset>('this_month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [pnlVehicleFilter, setPnlVehicleFilter] = useState<string>('ALL');

  // Ledger filters
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<'ALL' | FinanceTransactionType>('ALL');
  const [ledgerCardFilter, setLedgerCardFilter] = useState<string>('ALL');

  // Modals
  const [txDialogOpen, setTxDialogOpen] = useState(false);
  const [txForm, setTxForm] = useState<TransactionFormState>(defaultTxForm());
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  const [cardDialogOpen, setCardDialogOpen] = useState(false);
  const [newCardType, setNewCardType] = useState<'VEHICLE' | 'DRIVER'>('VEHICLE');
  const [newCardTitle, setNewCardTitle] = useState('');
  const [newCardPlate, setNewCardPlate] = useState('');

  const [previewReceipt, setPreviewReceipt] = useState<{
    url: string;
    title: string;
    subtitle: string;
  } | null>(null);

  // Company driver inline form state
  const [driverForm, setDriverForm] = useState<TransactionFormState>(() => ({
    ...defaultTxForm('EXPENSE'),
    category: 'Akaryakıt (Motorin/Benzin)',
  }));

  const cards = useMemo(() => data?.cards ?? [], [data?.cards]);
  const vehicleCards = useMemo(() => data?.vehicleCards ?? [], [data?.vehicleCards]);
  const driverCards = useMemo(() => data?.driverCards ?? [], [data?.driverCards]);
  const transactions = useMemo(() => data?.transactions ?? [], [data?.transactions]);
  const pendingApprovals = useMemo(() => data?.pendingApprovals ?? [], [data?.pendingApprovals]);

  const cardTitleMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of cards) {
      m.set(c.cardId, c.plateNumber ? `${c.plateNumber} · ${c.title}` : c.title);
    }
    return m;
  }, [cards]);

  const resolvedRange = useMemo(
    () => resolvePnlDateRange(datePreset, customFrom, customTo),
    [datePreset, customFrom, customTo]
  );

  const selectedVehicleCard = useMemo(
    () => vehicleCards.find((v) => v.cardId === pnlVehicleFilter) ?? null,
    [vehicleCards, pnlVehicleFilter]
  );

  const pnlReport = useMemo(
    () =>
      computeProfitAndLoss(transactions, {
        fromDate: resolvedRange.fromDate,
        toDate: resolvedRange.toDate,
        vehicleCardId: pnlVehicleFilter === 'ALL' ? null : pnlVehicleFilter,
        periodLabel: resolvedRange.label,
        scopeLabel: selectedVehicleCard
          ? `${selectedVehicleCard.plateNumber ?? selectedVehicleCard.title}`
          : data?.mode === 'solo'
            ? 'Bireysel Araç & İşletme'
            : 'Tüm Şirket ve Filo (Konsolide)',
        targetCurrency: currency,
        eurToTry,
      }),
    [transactions, resolvedRange, pnlVehicleFilter, selectedVehicleCard, data?.mode, currency, eurToTry]
  );

  const vehicleAnalytics = useMemo(() => {
    const targetCards: FinanceCard[] =
      data?.mode === 'solo' && data.masterCard ? [data.masterCard] : vehicleCards;
    return computeVehicleUnitAnalytics(targetCards, transactions, {
      fromDate: resolvedRange.fromDate,
      toDate: resolvedRange.toDate,
      targetCurrency: currency,
      eurToTry,
    });
  }, [data?.mode, data?.masterCard, vehicleCards, transactions, resolvedRange, currency, eurToTry]);

  const filteredLedgerTxs = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (ledgerTypeFilter !== 'ALL' && tx.type !== ledgerTypeFilter) return false;
      if (ledgerCardFilter !== 'ALL') {
        const hit =
          tx.cardId === ledgerCardFilter ||
          tx.vehicleCardId === ledgerCardFilter ||
          tx.driverCardId === ledgerCardFilter;
        if (!hit) return false;
      }
      if (q) {
        const cardLabel = (
          cardTitleMap.get(tx.vehicleCardId || tx.driverCardId || tx.cardId) ?? ''
        ).toLowerCase();
        const hay = `${tx.category} ${tx.description} ${cardLabel} ${tx.submittedByName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, ledgerSearch, ledgerTypeFilter, ledgerCardFilter, cardTitleMap]);

  const periodFilteredTxs = useMemo(
    () =>
      filterFinanceTransactions(transactions, {
        fromDate: resolvedRange.fromDate,
        toDate: resolvedRange.toDate,
        vehicleCardId: pnlVehicleFilter === 'ALL' ? null : pnlVehicleFilter,
      }),
    [transactions, resolvedRange, pnlVehicleFilter]
  );

  // Mutations
  const createTxMutation = useMutation({
    mutationFn: async (form: TransactionFormState) => {
      const amount = Number(form.amount.replace(',', '.'));
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error('Lütfen geçerli ve sıfırdan büyük bir tutar girin.');
      }
      const clientTxId = `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      let receiptUrl: string | null = null;

      if (form.receiptFile && data?.ownerId) {
        setUploadingReceipt(true);
        try {
          receiptUrl = await uploadFinanceReceiptFile(form.receiptFile, data.ownerId, clientTxId);
        } finally {
          setUploadingReceipt(false);
        }
      }

      const selectedVehicle = form.vehicleCardId || null;
      const selectedDriver =
        form.driverCardId ||
        (data?.mode === 'company_driver' ? data.linkedDriverCardId : null) ||
        null;
      const primaryCardId =
        selectedVehicle ?? selectedDriver ?? data?.masterCard?.cardId ?? undefined;

      return apiFetch<{ ok: boolean; txId: string; status: string }>('/api/finance/transactions', {
        method: 'POST',
        body: JSON.stringify({
          txId: clientTxId,
          cardId: primaryCardId,
          vehicleCardId: selectedVehicle,
          driverCardId: selectedDriver,
          type: form.type,
          source: form.type === 'INCOME' ? form.source : 'MANUAL_ENTRY',
          category: form.category,
          amount,
          currency,
          vatRate: form.vatRate,
          transactionDate: form.transactionDate || todayIsoDate(),
          odometerKm: form.odometerKm ? Number(form.odometerKm) : null,
          receiptUrl,
          description: form.description.trim(),
        }),
      });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['finance-dashboard'] });
      setTxDialogOpen(false);
      setTxForm(defaultTxForm());
      setDriverForm({ ...defaultTxForm('EXPENSE'), category: 'Akaryakıt (Motorin/Benzin)' });
      if (res.status === 'PENDING_APPROVAL') {
        toast.success('Masraf fişiniz filo yöneticisi onayına gönderildi.');
      } else {
        toast.success('Finans hareketi kaydedildi ve kart bakiyeleri güncellendi.');
      }
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Kayıt oluşturulamadı.');
    },
  });

  const createCardMutation = useMutation({
    mutationFn: async () => {
      return apiFetch<{ ok: boolean; cardId: string }>('/api/finance/cards', {
        method: 'POST',
        body: JSON.stringify({
          cardType: newCardType as FinanceCardType,
          title:
            newCardTitle.trim() ||
            (newCardType === 'VEHICLE'
              ? `${newCardPlate.trim().toUpperCase()} — Araç Finans Kartı`
              : ''),
          plateNumber: newCardType === 'VEHICLE' ? newCardPlate.trim().toUpperCase() : null,
          currency,
        }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['finance-dashboard'] });
      setCardDialogOpen(false);
      setNewCardTitle('');
      setNewCardPlate('');
      toast.success('Yeni alt finans kartı oluşturuldu.');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Alt kart oluşturulamadı.');
    },
  });

  const approveMutation = useMutation({
    mutationFn: async ({ txId, action }: { txId: string; action: 'approve' | 'reject' }) =>
      apiFetch<{ ok: boolean }>(`/api/finance/transactions/${encodeURIComponent(txId)}/approve`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['finance-dashboard'] });
      toast.success(
        vars.action === 'approve'
          ? 'Şoför masrafı onaylandı; araç kartı ve P&L tablosuna işlendi.'
          : 'Masraf talebi reddedildi.'
      );
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Onay işlemi başarısız.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (txId: string) =>
      apiFetch<{ ok: boolean }>(`/api/finance/transactions/${encodeURIComponent(txId)}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['finance-dashboard'] });
      toast.success('Kayıt silindi ve kart bakiyeleri güncellendi.');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Kayıt silinemedi.');
    },
  });

  const openQuickModal = (
    type: FinanceTransactionType,
    preset?: { vehicleCardId?: string; driverCardId?: string }
  ) => {
    setTxForm(defaultTxForm(type, preset?.vehicleCardId ?? '', preset?.driverCardId ?? ''));
    setTxDialogOpen(true);
  };

  const liveVatPreview = useMemo(() => {
    const num = Number(txForm.amount.replace(',', '.'));
    if (!Number.isFinite(num) || num <= 0) return null;
    return calculateVatBreakdown(num, txForm.vatRate);
  }, [txForm.amount, txForm.vatRate]);

  const driverVatPreview = useMemo(() => {
    const num = Number(driverForm.amount.replace(',', '.'));
    if (!Number.isFinite(num) || num <= 0) return null;
    return calculateVatBreakdown(num, driverForm.vatRate);
  }, [driverForm.amount, driverForm.vatRate]);

  const handleExportCsv = () => {
    const name = exportFinancePnlCsv(
      pnlReport,
      periodFilteredTxs,
      cardTitleMap,
      data?.ownerName ?? 'Yük Deposu',
      currency
    );
    toast.success(`CSV raporu indirildi: ${name}`);
  };

  const handleExportXlsx = () => {
    const name = exportFinancePnlXlsx(
      pnlReport,
      vehicleAnalytics,
      periodFilteredTxs,
      cardTitleMap,
      data?.ownerName ?? 'Yük Deposu',
      currency
    );
    toast.success(`Excel (.xlsx) raporu indirildi: ${name}`);
  };

  const handleExportPdf = async () => {
    try {
      const name = await exportFinancePnlPdf(
        pnlReport,
        vehicleAnalytics,
        data?.ownerName ?? 'Yük Deposu',
        currency
      );
      toast.success(`Kurumsal PDF raporu oluşturuldu: ${name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'PDF oluşturulamadı.');
    }
  };

  // Loading & Error states
  if (isLoading) {
    return (
      <div className="container mx-auto max-w-7xl px-4 py-10">
        <div className="space-y-4">
          <div className="h-8 w-72 animate-pulse rounded-md bg-muted" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-28 animate-pulse rounded-xl border bg-muted/40" />
            ))}
          </div>
          <div className="h-96 animate-pulse rounded-xl border bg-muted/30" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="container mx-auto max-w-4xl px-4 py-12">
        <Card>
          <CardHeader>
            <CardTitle>Finans Merkezi Yüklenemedi</CardTitle>
            <CardDescription>
              {error instanceof Error ? error.message : 'Veriler alınırken bir sorun oluştu.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => refetch()}>Tekrar Dene</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // ŞİRKET ŞOFÖRÜ GÖRÜNÜMÜ (Yol Masrafı & Fiş Yükleme)
  // -------------------------------------------------------------------------
  if (data.mode === 'company_driver') {
    return (
      <div className="container mx-auto max-w-5xl space-y-6 px-4 py-6 pb-24 md:pb-10">
        <div className="flex flex-col gap-2 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Filo Yol Masrafı & Fiş Merkezi
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Yol Masraflarım & Fiş Bildirimi
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {data.companyName || 'Bağlı Lojistik Şirketi'} — Yüklediğiniz fişler filo yöneticisi
              onayından sonra araç kartına ve şirket muhasebesine yansır.
            </p>
          </div>
          <div className="text-left sm:text-right">
            <div className="text-xs text-muted-foreground">Onay Bekleyen Fişler</div>
            <div className="text-2xl font-bold tabular-nums text-amber-700">
              {data.pendingApprovals.length} adet
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Receipt className="h-5 w-5 text-slate-700" />
                Yeni Yol Masrafı & Fiş Yükle
              </CardTitle>
              <CardDescription>
                Yakıt, HGS, yemek, tamir veya yol harcamasını fotoğraf/PDF fişiyle iletin.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {vehicleCards.length > 0 && (
                <div className="space-y-1.5">
                  <Label>Araç / Plaka</Label>
                  <select
                    value={driverForm.vehicleCardId}
                    onChange={(e) =>
                      setDriverForm((prev) => ({ ...prev, vehicleCardId: e.target.value }))
                    }
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Genel / Plaka Seçiniz</option>
                    {vehicleCards.map((vc) => (
                      <option key={vc.cardId} value={vc.cardId}>
                        {vc.plateNumber ? `${vc.plateNumber} — ${vc.title}` : vc.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label>Masraf Kategorisi</Label>
                <select
                  value={driverForm.category}
                  onChange={(e) =>
                    setDriverForm((prev) => ({ ...prev, category: e.target.value }))
                  }
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {ROAD_DRIVER_EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Tutar (KDV Dahil {symbol})</Label>
                  <Input
                    type="number"
                    min="1"
                    step="0.01"
                    placeholder={currency === 'EUR' ? 'Örn. 120' : 'Örn. 3250'}
                    value={driverForm.amount}
                    onChange={(e) =>
                      setDriverForm((prev) => ({ ...prev, amount: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>KDV Oranı</Label>
                  <select
                    value={driverForm.vatRate}
                    onChange={(e) =>
                      setDriverForm((prev) => ({
                        ...prev,
                        vatRate: Number(e.target.value) as VatRate,
                      }))
                    }
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value={20}>%20 KDV</option>
                    <option value={10}>%10 KDV</option>
                    <option value={0}>%0 (KDV Hariç / Muaf)</option>
                  </select>
                </div>
              </div>

              {driverVatPreview && (
                <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  <span>
                    Matrah: <strong className="tabular-nums">{formatMoney(driverVatPreview.netAmount)}</strong>
                  </span>
                  <span>
                    KDV: <strong className="tabular-nums">{formatMoney(driverVatPreview.vatAmount)}</strong>
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>İşlem Tarihi</Label>
                  <Input
                    type="date"
                    value={driverForm.transactionDate}
                    onChange={(e) =>
                      setDriverForm((prev) => ({ ...prev, transactionDate: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Araç Kilometresi (KM)</Label>
                  <Input
                    type="number"
                    min="0"
                    placeholder="Örn. 248500"
                    value={driverForm.odometerKm}
                    onChange={(e) =>
                      setDriverForm((prev) => ({ ...prev, odometerKm: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Fiş / Fatura Fotoğrafı veya PDF</Label>
                <Input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) =>
                    setDriverForm((prev) => ({
                      ...prev,
                      receiptFile: e.target.files?.[0] ?? null,
                    }))
                  }
                />
                {driverForm.receiptFile && (
                  <p className="text-xs text-emerald-700">
                    Seçilen dosya: {driverForm.receiptFile.name}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label>Açıklama / İstasyon Notu</Label>
                <Textarea
                  rows={2}
                  placeholder="Örn. Bolu Dağı akaryakıt ikmali, pompa fişi no..."
                  value={driverForm.description}
                  onChange={(e) =>
                    setDriverForm((prev) => ({ ...prev, description: e.target.value }))
                  }
                />
              </div>

              <Button
                className="w-full"
                disabled={createTxMutation.isPending || uploadingReceipt}
                onClick={() => createTxMutation.mutate(driverForm)}
              >
                <Upload className="mr-2 h-4 w-4" />
                {uploadingReceipt
                  ? 'Fiş Yükleniyor...'
                  : createTxMutation.isPending
                    ? 'Gönderiliyor...'
                    : 'Filo Yöneticisi Onayına Gönder'}
              </Button>
            </CardContent>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle className="text-lg">Gönderdiğim Masraflar ve Onay Durumu</CardTitle>
              <CardDescription>
                Toplam {transactions.length} masraf/avans kaydı listeleniyor.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {transactions.length === 0 ? (
                <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
                  Henüz gönderilmiş bir yol masrafı veya avans kaydınız bulunmuyor.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {transactions.map((tx) => (
                    <div
                      key={tx.txId}
                      className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                          <span>{tx.category}</span>
                          <span
                            className={`text-xs font-medium ${
                              tx.status === 'APPROVED' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            · {tx.status === 'APPROVED' ? 'Onaylandı' : 'Onay Bekliyor'}
                          </span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {new Date(tx.transactionDate).toLocaleDateString('tr-TR')}
                          {tx.vehicleCardId && cardTitleMap.get(tx.vehicleCardId)
                            ? ` · ${cardTitleMap.get(tx.vehicleCardId)}`
                            : ''}
                          {tx.odometerKm ? ` · ${formatCompactNumber(tx.odometerKm)} km` : ''}
                        </div>
                        {tx.description && (
                          <p className="text-xs text-muted-foreground">{tx.description}</p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        {tx.receiptUrl && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setPreviewReceipt({
                                url: tx.receiptUrl!,
                                title: tx.category,
                                subtitle: `${new Date(tx.transactionDate).toLocaleDateString('tr-TR')} · ${formatCurrency(tx.amount, normalizeCurrency(tx.currency, 'TRY'))}`,
                              })
                            }
                          >
                            <Receipt className="mr-1.5 h-3.5 w-3.5" />
                            Fiş
                          </Button>
                        )}
                        <div className="text-right font-semibold tabular-nums text-foreground">
                          {formatCurrency(tx.amount, normalizeCurrency(tx.currency, 'TRY'))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Receipt Preview Dialog */}
        <Dialog open={!!previewReceipt} onOpenChange={(o) => !o && setPreviewReceipt(null)}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>{previewReceipt?.title}</DialogTitle>
              <DialogDescription>{previewReceipt?.subtitle}</DialogDescription>
            </DialogHeader>
            {previewReceipt && (
              <div className="space-y-3">
                {previewReceipt.url.includes('application/pdf') ||
                previewReceipt.url.toLowerCase().endsWith('.pdf') ? (
                  <div className="rounded-lg border bg-muted/30 p-6 text-center">
                    <FileText className="mx-auto mb-2 h-10 w-10 text-slate-600" />
                    <p className="text-sm text-muted-foreground">
                      PDF belge önizlemesini yeni sekmede açabilirsiniz.
                    </p>
                    <Button asChild className="mt-3" variant="outline">
                      <a href={previewReceipt.url} target="_blank" rel="noreferrer">
                        <ExternalLink className="mr-2 h-4 w-4" />
                        PDF Belgesini Aç
                      </a>
                    </Button>
                  </div>
                ) : (
                  <img
                    src={previewReceipt.url}
                    alt="Fiş önizleme"
                    className="max-h-[65vh] w-full rounded-lg border object-contain bg-slate-50"
                  />
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // ŞİRKET (FİLO) VE BİREYSEL SÜRÜCÜ KURUMSAL MUHASEBE & P&L MERKEZİ
  // -------------------------------------------------------------------------
  const isCompanyMode = data.mode === 'company';

  const renderPnlAndAnalyticsSection = () => (
    <div className="space-y-6">
      {/* Filtre & Dışa Aktarım Çubuğu */}
      <Card>
        <CardContent className="pt-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['this_month', 'Bu Ay'],
                    ['last_month', 'Geçen Ay'],
                    ['last_3_months', 'Son 3 Ay'],
                    ['this_year', 'Bu Yıl'],
                    ['all', 'Tüm Dönem'],
                    ['custom', 'Özel Tarih'],
                  ] as Array<[PnlDatePreset, string]>
                ).map(([key, label]) => (
                  <Button
                    key={key}
                    type="button"
                    size="sm"
                    variant={datePreset === key ? 'default' : 'outline'}
                    onClick={() => setDatePreset(key)}
                  >
                    {label}
                  </Button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {datePreset === 'custom' && (
                  <>
                    <div className="flex items-center gap-2">
                      <Label className="text-xs text-muted-foreground">Başlangıç</Label>
                      <Input
                        type="date"
                        className="h-9 w-40"
                        value={customFrom}
                        onChange={(e) => setCustomFrom(e.target.value)}
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <Label className="text-xs text-muted-foreground">Bitiş</Label>
                      <Input
                        type="date"
                        className="h-9 w-40"
                        value={customTo}
                        onChange={(e) => setCustomTo(e.target.value)}
                      />
                    </div>
                  </>
                )}

                {isCompanyMode && vehicleCards.length > 0 && (
                  <div className="flex items-center gap-2">
                    <Label className="text-xs text-muted-foreground">Kapsam / Plaka</Label>
                    <select
                      value={pnlVehicleFilter}
                      onChange={(e) => setPnlVehicleFilter(e.target.value)}
                      className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="ALL">Tüm Şirket & Filo (Konsolide)</option>
                      {vehicleCards.map((vc) => (
                        <option key={vc.cardId} value={vc.cardId}>
                          {vc.plateNumber ? `${vc.plateNumber} — ${vc.title}` : vc.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>

            {/* Muhasebe Dışa Aktarım Butonları */}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={handleExportXlsx}>
                <FileSpreadsheet className="mr-1.5 h-4 w-4 text-emerald-700" />
                Excel (.xlsx)
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={handleExportCsv}>
                <Download className="mr-1.5 h-4 w-4" />
                CSV
              </Button>
              <Button type="button" variant="default" size="sm" onClick={handleExportPdf}>
                <FileText className="mr-1.5 h-4 w-4" />
                PDF Raporu
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 4 Bölümlü Resmi Kar / Zarar (P&L) Tablosu + Görsel Kırılım */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <CardHeader className="border-b border-border pb-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <CardTitle className="text-lg">Kar / Zarar (P&L) Gelir Tablosu</CardTitle>
                <CardDescription>
                  {pnlReport.periodLabel} · {pnlReport.scopeLabel} ({pnlReport.transactionCount}{' '}
                  onaylı hareket)
                  {pnlReport.hasMixedCurrencies && (
                    <span className="ml-1.5 font-medium text-sky-700">
                      · Konsolide ({currency}, 1 € = {formattedRate} ₺)
                    </span>
                  )}
                </CardDescription>
              </div>
              <div className="text-right">
                <div className="text-xs text-muted-foreground">Net Kar Marjı</div>
                <div
                  className={`text-lg font-bold tabular-nums ${
                    pnlReport.netPeriodProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  %{pnlReport.netMarginPct.toFixed(1)}
                </div>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-border/70">
                  {/* SECTION 1 */}
                  <tr className="bg-slate-50/90">
                    <td
                      colSpan={2}
                      className="px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-700"
                    >
                      1. Brüt Gelirler (Ciro)
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5 text-muted-foreground">
                      Platform İhale Gelirleri (Yük Deposu Net Hakediş)
                    </td>
                    <td className="px-5 py-2.5 text-right font-medium tabular-nums">
                      {formatMoney(pnlReport.platformIncome)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5 text-muted-foreground">
                      Harici Yük / Navlun Gelirleri
                    </td>
                    <td className="px-5 py-2.5 text-right font-medium tabular-nums">
                      {formatMoney(pnlReport.externalIncome)}
                    </td>
                  </tr>
                  {pnlReport.otherIncome > 0 && (
                    <tr>
                      <td className="px-5 py-2.5 text-muted-foreground">Diğer Gelirler</td>
                      <td className="px-5 py-2.5 text-right font-medium tabular-nums">
                        {formatMoney(pnlReport.otherIncome)}
                      </td>
                    </tr>
                  )}
                  <tr className="bg-slate-100/70 font-semibold">
                    <td className="px-5 py-3 text-foreground">TOPLAM BRÜT GELİR (A)</td>
                    <td className="px-5 py-3 text-right tabular-nums text-foreground">
                      {formatMoney(pnlReport.totalGrossIncome)}
                    </td>
                  </tr>

                  {/* SECTION 2 */}
                  <tr className="bg-slate-50/90">
                    <td
                      colSpan={2}
                      className="px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-700"
                    >
                      2. Doğrudan Sefer / Yol Maliyetleri (COGS)
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5 text-muted-foreground">Akaryakıt (Motorin/Benzin)</td>
                    <td className="px-5 py-2.5 text-right tabular-nums text-rose-700">
                      -{formatMoney(pnlReport.fuelCost)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5 text-muted-foreground">
                      HGS / OGS / Köprü / Otoyol Geçişleri
                    </td>
                    <td className="px-5 py-2.5 text-right tabular-nums text-rose-700">
                      -{formatMoney(pnlReport.tollsCost)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5 text-muted-foreground">Sürücü Harcırah & Yemek</td>
                    <td className="px-5 py-2.5 text-right tabular-nums text-rose-700">
                      -{formatMoney(pnlReport.driverAllowanceCost)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5 text-muted-foreground">
                      Yükleme / Boşaltma (Hammaliye) & Trafik Cezası
                    </td>
                    <td className="px-5 py-2.5 text-right tabular-nums text-rose-700">
                      -{formatMoney(pnlReport.handlingAndFinesCost)}
                    </td>
                  </tr>
                  <tr className="bg-slate-100/70 font-semibold">
                    <td className="px-5 py-3 text-foreground">
                      BRÜT OPERASYON KARI (B = A - COGS)
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        Brüt Marj: %{pnlReport.grossMarginPct.toFixed(1)}
                      </span>
                    </td>
                    <td
                      className={`px-5 py-3 text-right tabular-nums ${
                        pnlReport.grossOperatingProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatMoney(pnlReport.grossOperatingProfit)}
                    </td>
                  </tr>

                  {/* SECTION 3 */}
                  <tr className="bg-slate-50/90">
                    <td
                      colSpan={2}
                      className="px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-700"
                    >
                      3. İşletme ve Genel Yönetim Giderleri (OPEX)
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5 text-muted-foreground">
                      Araç Bakım, Lastik, Kasko / Sigorta, MTV & Muayene
                    </td>
                    <td className="px-5 py-2.5 text-right tabular-nums text-rose-700">
                      -{formatMoney(pnlReport.vehicleMaintenanceAndInsuranceCost)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5 text-muted-foreground">
                      Personel Maaş, Prim & SGK / Bağ-Kur
                    </td>
                    <td className="px-5 py-2.5 text-right tabular-nums text-rose-700">
                      -{formatMoney(pnlReport.personnelAndSocialSecurityCost)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5 text-muted-foreground">
                      Ofis, Kira, Muhasebe & Diğer Genel Giderler
                    </td>
                    <td className="px-5 py-2.5 text-right tabular-nums text-rose-700">
                      -{formatMoney(pnlReport.officeAndGeneralCost)}
                    </td>
                  </tr>
                  <tr className="bg-slate-100/70 font-semibold">
                    <td className="px-5 py-3 text-foreground">FAVÖK / EBITDA (C = B - OPEX)</td>
                    <td
                      className={`px-5 py-3 text-right tabular-nums ${
                        pnlReport.ebitda >= 0 ? 'text-foreground' : 'text-rose-700'
                      }`}
                    >
                      {formatMoney(pnlReport.ebitda)}
                    </td>
                  </tr>

                  {/* SECTION 4 */}
                  <tr className="bg-slate-50/90">
                    <td
                      colSpan={2}
                      className="px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-700"
                    >
                      4. Vergi, KDV Mahsuplaşma ve Net Dönem Karı / Zararı
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5 text-muted-foreground">
                      KDV Mahsuplaşma Özeti (Hesaplanan {formatMoney(pnlReport.outputVat)} −
                      İndirilecek {formatMoney(pnlReport.inputVat)})
                    </td>
                    <td className="px-5 py-2.5 text-right text-xs font-semibold tabular-nums text-slate-700">
                      {pnlReport.netVatPayable >= 0 ? 'Ödenecek: ' : 'Devreden: '}
                      {formatMoney(Math.abs(pnlReport.netVatPayable))}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5 text-muted-foreground">
                      Vergi / KDV / Stopaj Ödemeleri
                    </td>
                    <td className="px-5 py-2.5 text-right tabular-nums text-rose-700">
                      -{formatMoney(pnlReport.taxAndWithholdingCost)}
                    </td>
                  </tr>
                  <tr
                    className={
                      pnlReport.netPeriodProfit >= 0 ? 'bg-emerald-50/80' : 'bg-rose-50/80'
                    }
                  >
                    <td className="px-5 py-4 text-base font-bold text-foreground">
                      NET DÖNEM KARI / ZARARI (D)
                      <span className="ml-2 text-xs font-semibold text-muted-foreground">
                        Net Marj: %{pnlReport.netMarginPct.toFixed(1)}
                      </span>
                    </td>
                    <td
                      className={`px-5 py-4 text-right text-lg font-bold tabular-nums ${
                        pnlReport.netPeriodProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatMoney(pnlReport.netPeriodProfit)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Sağ Sütun: Grafikler & Gider Dağılımı */}
        <div className="space-y-6 xl:col-span-5">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Gelir — Maliyet — Net Kar Karşılaştırması</CardTitle>
              <CardDescription>{pnlReport.periodLabel}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={pnlReport.summaryBars}
                    margin={{ top: 10, right: 10, left: 0, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#475569' }}
                      tickFormatter={(v) => `${symbol}${Math.round(Number(v) / 1000)}k`}
                    />
                    <Tooltip
                      formatter={(val: unknown) => [formatMoney(Number(val) || 0), 'Tutar']}
                    />
                    <Bar dataKey="tutar" radius={[6, 6, 0, 0]} maxBarSize={48}>
                      {pnlReport.summaryBars.map((entry, idx) => (
                        <Cell key={idx} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Gider Kalemleri Dağılımı</CardTitle>
              <CardDescription>
                Toplam Onaylı Gider: {formatMoney(pnlReport.totalExpenses)}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {pnlReport.expenseDistribution.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  Seçilen dönem için gider kaydı bulunmuyor.
                </p>
              ) : (
                <div className="space-y-3">
                  {pnlReport.expenseDistribution.map((item) => (
                    <div key={item.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-foreground">{item.name}</span>
                        <span className="tabular-nums text-muted-foreground">
                          <strong className="text-foreground">
                            {formatMoney(item.tutar)}
                          </strong>{' '}
                          (%{item.payPct.toFixed(1)})
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-slate-800 transition-all"
                          style={{ width: `${Math.min(100, Math.max(2, item.payPct))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Birim Maliyet (TL/km veya €/km) & Araç Bazlı Net Karlılık Sıralaması */}
      <Card>
        <CardHeader className="border-b border-border pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Gauge className="h-5 w-5 text-slate-700" />
                Birim Maliyet ({perKmLabel}) ve Araç Bazlı Net Karlılık Sıralaması
              </CardTitle>
              <CardDescription>
                Kilometre verisi girilen akaryakıt ve bakım kayıtları üzerinden KM başına yakıt
                maliyeti otomatik hesaplanır.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {vehicleAnalytics.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              Henüz araç finans kartı veya dönem hareketi bulunmuyor.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <th className="px-5 py-3">Sıra / Plaka</th>
                    <th className="px-4 py-3 text-right">Gelir</th>
                    <th className="px-4 py-3 text-right">Toplam Gider</th>
                    <th className="px-4 py-3 text-right">Akaryakıt</th>
                    <th className="px-4 py-3 text-right">İzlenen KM</th>
                    <th className="px-4 py-3 text-right">Yakıt ({perKmLabel})</th>
                    <th className="px-4 py-3 text-right">Net Kar / Zarar</th>
                    <th className="px-5 py-3 text-right">Kar Marjı</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {vehicleAnalytics.map((v, idx) => (
                    <tr key={v.cardId} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-slate-700 tabular-nums">
                            {idx + 1}
                          </span>
                          <div>
                            <div className="font-semibold text-foreground">{v.plateNumber}</div>
                            <div className="text-xs text-muted-foreground">{v.txCount} hareket</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-medium tabular-nums">
                        {formatMoney(v.totalIncome)}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums text-rose-700">
                        {formatMoney(v.totalExpense)}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums text-muted-foreground">
                        {formatMoney(v.fuelExpense)}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums text-muted-foreground">
                        {v.trackedKm > 0 ? `${formatCompactNumber(v.trackedKm)} km` : '—'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-slate-800">
                        {v.fuelCostPerKm !== null ? `${formatMoney(v.fuelCostPerKm)} / km` : '—'}
                      </td>
                      <td
                        className={`px-4 py-3.5 text-right font-bold tabular-nums ${
                          v.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatMoney(v.netProfit)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-semibold tabular-nums">
                        %{v.marginPct.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );

  const renderLedgerSection = () => (
    <Card>
      <CardHeader className="border-b border-border pb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle className="text-lg">
              {isCompanyMode ? 'Kurumsal Finans Hareket Defteri' : 'Araç & Yol Masrafları Defteri'}
            </CardTitle>
            <CardDescription>
              Platform hakedişleri, harici navlun gelirleri ve KDV ayrıştırmalı yol/işletme
              giderleri ({filteredLedgerTxs.length} kayıt).
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="h-9 w-52 pl-8"
                placeholder="Kategori, plaka, açıklama..."
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
              />
            </div>
            <select
              value={ledgerTypeFilter}
              onChange={(e) =>
                setLedgerTypeFilter(e.target.value as 'ALL' | FinanceTransactionType)
              }
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
            >
              <option value="ALL">Tüm Türler</option>
              <option value="INCOME">Gelirler</option>
              <option value="EXPENSE">Giderler</option>
              {isCompanyMode && <option value="ADVANCE">Avanslar</option>}
            </select>
            {isCompanyMode && (
              <select
                value={ledgerCardFilter}
                onChange={(e) => setLedgerCardFilter(e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
              >
                <option value="ALL">Tüm Kartlar</option>
                {cards.map((c) => (
                  <option key={c.cardId} value={c.cardId}>
                    {c.plateNumber ? `${c.plateNumber} — ${c.title}` : c.title}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-0">
        {filteredLedgerTxs.length === 0 ? (
          <div className="py-12 text-center text-sm text-muted-foreground">
            Kriterlere uygun finans hareketi bulunamadı. Yukarıdaki hızlı işlem butonlarıyla gelir
            veya yol gideri ekleyebilirsiniz.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <th className="px-5 py-3">Tarih</th>
                  <th className="px-4 py-3">Kategori & Açıklama</th>
                  {isCompanyMode && <th className="px-4 py-3">Kart / Plaka</th>}
                  <th className="px-4 py-3">Kaynak / Durum</th>
                  <th className="px-4 py-3 text-right">Matrah + KDV</th>
                  <th className="px-4 py-3 text-right">Brüt Tutar</th>
                  <th className="px-5 py-3 text-right">Belge / İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {filteredLedgerTxs.map((tx) => {
                  const isIncome = tx.type === 'INCOME';
                  const isAdvance = tx.type === 'ADVANCE';
                  const cardName =
                    cardTitleMap.get(tx.vehicleCardId || tx.driverCardId || tx.cardId) ?? 'Ana Kart';
                  return (
                    <tr key={tx.txId} className="hover:bg-slate-50/60">
                      <td className="whitespace-nowrap px-5 py-3.5 text-xs text-muted-foreground tabular-nums">
                        {new Date(tx.transactionDate).toLocaleDateString('tr-TR')}
                        {tx.odometerKm ? (
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {formatCompactNumber(tx.odometerKm)} km
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-foreground">{tx.category}</div>
                        {tx.description && (
                          <div className="mt-0.5 max-w-md truncate text-xs text-muted-foreground">
                            {tx.description}
                          </div>
                        )}
                      </td>
                      {isCompanyMode && (
                        <td className="px-4 py-3.5 text-xs text-slate-700">{cardName}</td>
                      )}
                      <td className="px-4 py-3.5 text-xs">
                        <div className="font-medium text-slate-700">
                          {tx.source === 'PLATFORM_SETTLEMENT'
                            ? 'Yük Deposu Hakediş'
                            : tx.source === 'EXTERNAL_FREIGHT'
                              ? 'Harici Navlun'
                              : isAdvance
                                ? 'Şoför Avansı'
                                : 'Manuel Kayıt'}
                        </div>
                        <div
                          className={`mt-0.5 text-[11px] ${
                            tx.status === 'APPROVED' ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {tx.status === 'APPROVED' ? 'Onaylı' : 'Onay Bekliyor'}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right text-xs tabular-nums text-muted-foreground">
                        <div>{formatCurrency(tx.netAmount, normalizeCurrency(tx.currency, 'TRY'))}</div>
                        <div className="text-[11px]">
                          KDV %{tx.vatRate}: {formatCurrency(tx.vatAmount, normalizeCurrency(tx.currency, 'TRY'))}
                        </div>
                      </td>
                      <td
                        className={`whitespace-nowrap px-4 py-3.5 text-right font-bold tabular-nums ${
                          isIncome
                            ? 'text-emerald-700'
                            : isAdvance
                              ? 'text-amber-700'
                              : 'text-rose-700'
                        }`}
                      >
                        {isIncome ? '+' : '-'}
                        {formatCurrency(tx.amount, normalizeCurrency(tx.currency, 'TRY'))}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {tx.receiptUrl && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                setPreviewReceipt({
                                  url: tx.receiptUrl!,
                                  title: tx.category,
                                  subtitle: `${new Date(tx.transactionDate).toLocaleDateString('tr-TR')} · ${formatCurrency(tx.amount, normalizeCurrency(tx.currency, 'TRY'))}`,
                                })
                              }
                            >
                              <Receipt className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {tx.source !== 'PLATFORM_SETTLEMENT' && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="text-muted-foreground hover:text-rose-700"
                              disabled={deleteMutation.isPending}
                              onClick={() => deleteMutation.mutate(tx.txId)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="container mx-auto max-w-7xl space-y-6 px-4 py-6 pb-24 md:pb-10">
      {/* Üst Başlık ve Hızlı İşlem Çubuğu */}
      <div className="flex flex-col gap-4 border-b border-border pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {isCompanyMode
              ? 'Kurumsal Filo Muhasebe & Kar/Zarar (P&L) Merkezi'
              : 'Bireysel Taşıyıcı Finans & Yol Masrafı Merkezi'}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Finans Kartları & Mali Yönetim
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {data.ownerName}
            {data.syncedSettlementCount > 0
              ? ` · ${data.syncedSettlementCount} yeni platform hakedişi otomatik işlendi`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => openQuickModal('INCOME')}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Harici Gelir Ekle
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => openQuickModal('EXPENSE')}
          >
            <Fuel className="mr-1.5 h-4 w-4" />
            Yol / Genel Gider Ekle
          </Button>
          {isCompanyMode && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openQuickModal('ADVANCE')}
              >
                <Wallet className="mr-1.5 h-4 w-4" />
                Şoför Avansı
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setCardDialogOpen(true)}
              >
                <CreditCard className="mr-1.5 h-4 w-4" />
                Alt Kart Aç
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Executive KPI Özeti (4 Kart) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Toplam Brüt Gelir ({resolvedRange.label})</span>
              <ArrowUpRight className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-foreground">
              {formatMoney(pnlReport.totalGrossIncome)}
            </div>
            <div className="mt-1.5 text-xs text-muted-foreground tabular-nums">
              Platform: {formatMoney(pnlReport.platformIncome)} · Harici:{' '}
              {formatMoney(pnlReport.externalIncome)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Toplam Yol & İşletme Gideri</span>
              <ArrowDownRight className="h-4 w-4 text-rose-600" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-rose-700">
              {formatMoney(pnlReport.totalExpenses)}
            </div>
            <div className="mt-1.5 text-xs text-muted-foreground tabular-nums">
              Yol (COGS): {formatMoney(pnlReport.totalCogs)} · OPEX:{' '}
              {formatMoney(pnlReport.totalOpex)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Net Dönem Karı / Zararı</span>
              {pnlReport.netPeriodProfit >= 0 ? (
                <TrendingUp className="h-4 w-4 text-emerald-600" />
              ) : (
                <TrendingDown className="h-4 w-4 text-rose-600" />
              )}
            </div>
            <div
              className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
                pnlReport.netPeriodProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {formatMoney(pnlReport.netPeriodProfit)}
            </div>
            <div className="mt-1.5 text-xs text-muted-foreground tabular-nums">
              Net Marj: %{pnlReport.netMarginPct.toFixed(1)} · Brüt Marj: %
              {pnlReport.grossMarginPct.toFixed(1)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>
                {isCompanyMode && pendingApprovals.length > 0
                  ? 'Onay Bekleyen Şoför Fişleri'
                  : 'KDV Mahsuplaşma Dengesi'}
              </span>
              {isCompanyMode && pendingApprovals.length > 0 ? (
                <Clock className="h-4 w-4 text-amber-600" />
              ) : (
                <Landmark className="h-4 w-4 text-slate-600" />
              )}
            </div>
            {isCompanyMode && pendingApprovals.length > 0 ? (
              <>
                <div className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-amber-700">
                  {pendingApprovals.length} Fiş
                </div>
                <button
                  type="button"
                  onClick={() => setCompanyTab('approvals')}
                  className="mt-1.5 text-xs font-semibold text-primary hover:underline"
                >
                  İncele ve Onayla →
                </button>
              </>
            ) : (
              <>
                <div className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-foreground">
                  {formatMoney(Math.abs(pnlReport.netVatPayable))}
                </div>
                <div className="mt-1.5 text-xs text-muted-foreground">
                  {pnlReport.netVatPayable >= 0 ? 'Ödenecek Net KDV' : 'Devreden KDV Alacağı'}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Sekme Menüsü (Role Göre) */}
      {isCompanyMode ? (
        <>
          <div className="flex flex-wrap items-center gap-1 border-b border-border">
            {(
              [
                ['cards', 'Finans Kartları (Ana / Araç / Sürücü)', CreditCard],
                ['pnl', 'Kar / Zarar (P&L) & Mali Analiz', TrendingUp],
                ['ledger', 'Hareket Defteri', FileText],
                [
                  'approvals',
                  `Şoför Fiş Onayları${pendingApprovals.length > 0 ? ` (${pendingApprovals.length})` : ''}`,
                  UserCheck,
                ],
              ] as const
            ).map(([key, label, Icon]) => {
              const active = companyTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCompanyTab(key)}
                  className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
                    active
                      ? 'border-slate-900 text-foreground'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              );
            })}
          </div>

          {/* SEKME 1: FİNANS KARTLARI HİYERARŞİSİ */}
          {companyTab === 'cards' && (
            <div className="space-y-6">
              {/* Şirket Ana Finans Kartı (Executive Dark Treasury Card) */}
              {data.masterCard && (
                <div className="rounded-2xl bg-slate-950 p-6 text-white shadow-sm sm:p-7">
                  <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-slate-400">
                        <Building2 className="h-4 w-4 text-slate-300" />
                        Şirket Ana Finans Kartı (Konsolide Master Hesap)
                      </div>
                      <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
                        {data.masterCard.title}
                      </h2>
                      <p className="text-xs text-slate-400">
                        Tüm Yük Deposu hakedişleri, harici navlun gelirleri, araç alt kartları ve
                        genel şirket giderleri bu ana kartta konsolide edilir.
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-6 border-t border-slate-800 pt-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
                      <div>
                        <div className="text-xs text-slate-400">Toplam Gelir</div>
                        <div className="mt-1 text-lg font-semibold tabular-nums text-emerald-400 sm:text-xl">
                          {formatMoney(data.masterCard.totalIncome)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-400">Toplam Gider</div>
                        <div className="mt-1 text-lg font-semibold tabular-nums text-rose-400 sm:text-xl">
                          {formatMoney(data.masterCard.totalExpense)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-400">Konsolide Net Bakiye</div>
                        <div className="mt-1 text-lg font-bold tabular-nums text-white sm:text-xl">
                          {formatMoney(data.masterCard.netBalance)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Araç Alt Finans Kartları */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-foreground">
                      Araç Alt Finans Kartları ({vehicleCards.length})
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Filonuzdaki her plaka için otomatik açılan yakıt, HGS, bakım ve navlun
                      kartları.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setNewCardType('VEHICLE');
                      setCardDialogOpen(true);
                    }}
                  >
                    <Plus className="mr-1.5 h-3.5 w-3.5" />
                    Araç Kartı Ekle
                  </Button>
                </div>

                {vehicleCards.length === 0 ? (
                  <Card>
                    <CardContent className="py-10 text-center text-sm text-muted-foreground">
                      Kayıtlı araç bulunamadı. Filom ekranından araç eklediğinizde veya "Araç Kartı
                      Ekle" dediğinizde plaka bazlı finans kartları burada görünür.
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {vehicleCards.map((vc) => (
                      <Card key={vc.cardId} className="flex flex-col justify-between">
                        <CardHeader className="pb-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 text-base font-bold text-foreground">
                                <Truck className="h-4 w-4 text-slate-700" />
                                {vc.plateNumber || vc.title}
                              </div>
                              <CardDescription className="mt-0.5 text-xs">
                                {vc.title}
                              </CardDescription>
                            </div>
                            <span
                              className={`text-sm font-bold tabular-nums ${
                                vc.netBalance >= 0 ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {formatMoney(vc.netBalance)}
                            </span>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                          <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs">
                            <div>
                              <div className="text-muted-foreground">Navlun Geliri</div>
                              <div className="mt-0.5 font-semibold tabular-nums text-emerald-700">
                                {formatMoney(vc.totalIncome)}
                              </div>
                            </div>
                            <div>
                              <div className="text-muted-foreground">Yol & Bakım Gideri</div>
                              <div className="mt-0.5 font-semibold tabular-nums text-rose-700">
                                {formatMoney(vc.totalExpense)}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="flex-1"
                              onClick={() =>
                                openQuickModal('EXPENSE', { vehicleCardId: vc.cardId })
                              }
                            >
                              + Gider Gir
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="flex-1"
                              onClick={() => {
                                setPnlVehicleFilter(vc.cardId);
                                setCompanyTab('pnl');
                              }}
                            >
                              P&L Analizi →
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </div>

              {/* Sürücü Alt Finans Kartları */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-foreground">
                      Sürücü Alt Finans Kartları ({driverCards.length})
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Şoför yol avansları, harcırah ödemeleri, maaş/prim ve fiş harcamaları.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setNewCardType('DRIVER');
                      setCardDialogOpen(true);
                    }}
                  >
                    <Plus className="mr-1.5 h-3.5 w-3.5" />
                    Sürücü Kartı Ekle
                  </Button>
                </div>

                {driverCards.length === 0 ? (
                  <Card>
                    <CardContent className="py-8 text-center text-sm text-muted-foreground">
                      Henüz sürücü alt kartı bulunmuyor.
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {driverCards.map((dc) => (
                      <Card key={dc.cardId}>
                        <CardHeader className="pb-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <CardTitle className="text-sm font-bold">{dc.title}</CardTitle>
                              <CardDescription className="text-xs">
                                Avans & Harcırah Takip Kartı
                              </CardDescription>
                            </div>
                            <span className="text-sm font-bold tabular-nums text-slate-900">
                              {formatMoney(dc.totalExpense)}
                            </span>
                          </div>
                        </CardHeader>
                        <CardContent className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="flex-1"
                            onClick={() => openQuickModal('ADVANCE', { driverCardId: dc.cardId })}
                          >
                            + Yol Avansı
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="flex-1"
                            onClick={() => {
                              setLedgerCardFilter(dc.cardId);
                              setCompanyTab('ledger');
                            }}
                          >
                            Hareketler →
                          </Button>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SEKME 2: P&L VE ANALİZ */}
          {companyTab === 'pnl' && renderPnlAndAnalyticsSection()}

          {/* SEKME 3: HAREKET DEFTERİ */}
          {companyTab === 'ledger' && renderLedgerSection()}

          {/* SEKME 4: ŞOFÖR FİŞ ONAYLARI */}
          {companyTab === 'approvals' && (
            <Card>
              <CardHeader className="border-b border-border pb-4">
                <CardTitle className="text-lg">
                  Onay Bekleyen Şoför Yol Masrafları ({pendingApprovals.length})
                </CardTitle>
                <CardDescription>
                  Onayladığınız fişler ilgili aracın alt kartına, şirket ana kartına ve P&L
                  tablosuna anında yansır.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-4">
                {pendingApprovals.length === 0 ? (
                  <div className="py-12 text-center text-sm text-muted-foreground">
                    Şu anda onay bekleyen şoför masraf fişi bulunmuyor.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {pendingApprovals.map((tx) => (
                      <div
                        key={tx.txId}
                        className="flex flex-col gap-4 py-4 md:flex-row md:items-center md:justify-between"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground">{tx.category}</span>
                            <span className="text-xs text-muted-foreground">
                              · Gönderen: <strong>{tx.submittedByName || 'Şoför'}</strong>
                            </span>
                            {tx.vehicleCardId && cardTitleMap.get(tx.vehicleCardId) && (
                              <span className="text-xs text-slate-700">
                                · Araç: <strong>{cardTitleMap.get(tx.vehicleCardId)}</strong>
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground tabular-nums">
                            {new Date(tx.transactionDate).toLocaleDateString('tr-TR')} · Matrah:{' '}
                            {formatCurrency(tx.netAmount, normalizeCurrency(tx.currency, 'TRY'))} + KDV (%{tx.vatRate}):{' '}
                            {formatCurrency(tx.vatAmount, normalizeCurrency(tx.currency, 'TRY'))}
                            {tx.odometerKm ? ` · ${formatCompactNumber(tx.odometerKm)} km` : ''}
                          </div>
                          {tx.description && (
                            <p className="text-xs text-muted-foreground">{tx.description}</p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="mr-2 text-right font-bold tabular-nums text-foreground">
                            {formatCurrency(tx.amount, normalizeCurrency(tx.currency, 'TRY'))}
                          </div>
                          {tx.receiptUrl && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                setPreviewReceipt({
                                  url: tx.receiptUrl!,
                                  title: `${tx.category} — ${tx.submittedByName || 'Şoför'}`,
                                  subtitle: `${new Date(tx.transactionDate).toLocaleDateString('tr-TR')} · ${formatCurrency(tx.amount, normalizeCurrency(tx.currency, 'TRY'))}`,
                                })
                              }
                            >
                              <Receipt className="mr-1.5 h-3.5 w-3.5" />
                              Fişi Gör
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            disabled={approveMutation.isPending}
                            onClick={() =>
                              approveMutation.mutate({ txId: tx.txId, action: 'approve' })
                            }
                          >
                            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                            Onayla ve İşle
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="text-rose-700 hover:text-rose-800"
                            disabled={approveMutation.isPending}
                            onClick={() =>
                              approveMutation.mutate({ txId: tx.txId, action: 'reject' })
                            }
                          >
                            <XCircle className="mr-1.5 h-3.5 w-3.5" />
                            Reddet
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </>
      ) : (
        /* BİREYSEL SÜRÜCÜ (SOLO_DRIVER) TEK ANA FİNANS KARTI GÖRÜNÜMÜ */
        <>
          {data.masterCard && (
            <div className="rounded-2xl bg-slate-950 p-6 text-white shadow-sm">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-slate-400">
                    <CreditCard className="h-4 w-4 text-slate-300" />
                    Bireysel Taşıyıcı Ana Finans Kartı
                  </div>
                  <h2 className="text-xl font-bold">{data.masterCard.title}</h2>
                  <p className="text-xs text-slate-400">
                    Aracınızın akaryakıt, HGS, bakım, Bağ-Kur, vergi ve tüm navlun gelirlerini tek
                    karttan yönetin.
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-6 border-t border-slate-800 pt-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
                  <div>
                    <div className="text-xs text-slate-400">Toplam Gelir</div>
                    <div className="mt-1 text-lg font-semibold tabular-nums text-emerald-400">
                      {formatMoney(data.masterCard.totalIncome)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Toplam Gider</div>
                    <div className="mt-1 text-lg font-semibold tabular-nums text-rose-400">
                      {formatMoney(data.masterCard.totalExpense)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Net Kazanç Bakiyesi</div>
                    <div className="mt-1 text-lg font-bold tabular-nums text-white">
                      {formatMoney(data.masterCard.netBalance)}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center gap-1 border-b border-border">
            <button
              type="button"
              onClick={() => setSoloTab('expenses')}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
                soloTab === 'expenses'
                  ? 'border-slate-900 text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Fuel className="h-4 w-4" />
              Araç & Yol Masrafları
            </button>
            <button
              type="button"
              onClick={() => setSoloTab('pnl')}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
                soloTab === 'pnl'
                  ? 'border-slate-900 text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <TrendingUp className="h-4 w-4" />
              Genel Gelir-Gider, P&L ve Net Kazanç Özeti
            </button>
          </div>

          {soloTab === 'expenses' ? renderLedgerSection() : renderPnlAndAnalyticsSection()}
        </>
      )}

      {/* GELİR / GİDER / AVANS EKLE MODALI */}
      <Dialog open={txDialogOpen} onOpenChange={setTxDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {txForm.type === 'INCOME'
                ? 'Harici Gelir / Navlun Ekle'
                : txForm.type === 'ADVANCE'
                  ? 'Şoför Yol Avansı Kaydet'
                  : 'Yol / İşletme Gideri Ekle'}
            </DialogTitle>
            <DialogDescription>
              KDV matrahı otomatik ayrıştırılır ve seçili finans kartına anında işlenir.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Tür seçici */}
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['INCOME', 'Gelir'],
                  ['EXPENSE', 'Gider'],
                  ...(isCompanyMode ? [['ADVANCE', 'Avans']] : []),
                ] as Array<[FinanceTransactionType, string]>
              ).map(([tKey, label]) => (
                <Button
                  key={tKey}
                  type="button"
                  size="sm"
                  variant={txForm.type === tKey ? 'default' : 'outline'}
                  onClick={() =>
                    setTxForm((prev) => ({
                      ...prev,
                      type: tKey,
                      source: tKey === 'INCOME' ? 'EXTERNAL_FREIGHT' : 'MANUAL_ENTRY',
                      vatRate: tKey === 'ADVANCE' ? 0 : 20,
                      category:
                        tKey === 'INCOME'
                          ? 'Harici Yük/Navlun Geliri'
                          : tKey === 'ADVANCE'
                            ? 'Yol Avansı'
                            : 'Akaryakıt (Motorin/Benzin)',
                    }))
                  }
                >
                  {label}
                </Button>
              ))}
            </div>

            {/* Kategori */}
            <div className="space-y-1.5">
              <Label>Muhasebe Kategorisi</Label>
              <select
                value={txForm.category}
                onChange={(e) => setTxForm((prev) => ({ ...prev, category: e.target.value }))}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {txForm.type === 'INCOME' ? (
                  INCOME_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))
                ) : txForm.type === 'ADVANCE' ? (
                  ADVANCE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))
                ) : (
                  <>
                    <optgroup label="Doğrudan Yol / Sefer Maliyetleri (COGS)">
                      {COGS_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Araç İşletme & Bakım">
                      {VEHICLE_OPEX_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Genel Yönetim, Personel & Vergi">
                      {GENERAL_OPEX_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </optgroup>
                  </>
                )}
              </select>
            </div>

            {/* Tutar ve KDV */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Brüt Tutar (KDV Dahil {symbol})</Label>
                <Input
                  type="number"
                  min="1"
                  step="0.01"
                  placeholder={currency === 'EUR' ? 'Örn. 450' : 'Örn. 12500'}
                  value={txForm.amount}
                  onChange={(e) => setTxForm((prev) => ({ ...prev, amount: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>KDV Oranı</Label>
                <select
                  value={txForm.vatRate}
                  onChange={(e) =>
                    setTxForm((prev) => ({
                      ...prev,
                      vatRate: Number(e.target.value) as VatRate,
                    }))
                  }
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value={20}>%20 KDV</option>
                  <option value={10}>%10 KDV</option>
                  <option value={0}>%0 (KDV Yok / Muaf)</option>
                </select>
              </div>
            </div>

            {liveVatPreview && (
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 tabular-nums">
                <span>
                  Matrah (Net): <strong>{formatMoney(liveVatPreview.netAmount)}</strong>
                </span>
                <span>
                  KDV (%{liveVatPreview.vatRate}):{' '}
                  <strong>{formatMoney(liveVatPreview.vatAmount)}</strong>
                </span>
              </div>
            )}

            {/* Şirket Modunda Araç / Sürücü Alt Kart Seçimi */}
            {isCompanyMode && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Araç Alt Kartı (Opsiyonel)</Label>
                  <select
                    value={txForm.vehicleCardId}
                    onChange={(e) =>
                      setTxForm((prev) => ({ ...prev, vehicleCardId: e.target.value }))
                    }
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Şirket Ana Kartı (Genel)</option>
                    {vehicleCards.map((vc) => (
                      <option key={vc.cardId} value={vc.cardId}>
                        {vc.plateNumber ? `${vc.plateNumber} — ${vc.title}` : vc.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label>Sürücü Alt Kartı (Opsiyonel)</Label>
                  <select
                    value={txForm.driverCardId}
                    onChange={(e) =>
                      setTxForm((prev) => ({ ...prev, driverCardId: e.target.value }))
                    }
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Sürücü Bağlantısı Yok</option>
                    {driverCards.map((dc) => (
                      <option key={dc.cardId} value={dc.cardId}>
                        {dc.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Tarih & KM */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>İşlem Tarihi</Label>
                <Input
                  type="date"
                  value={txForm.transactionDate}
                  onChange={(e) =>
                    setTxForm((prev) => ({ ...prev, transactionDate: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Araç KM (Yakıt/Bakım için)</Label>
                <Input
                  type="number"
                  min="0"
                  placeholder="Örn. 184200"
                  value={txForm.odometerKm}
                  onChange={(e) => setTxForm((prev) => ({ ...prev, odometerKm: e.target.value }))}
                />
              </div>
            </div>

            {/* Fiş / Fatura Yükleme */}
            <div className="space-y-1.5">
              <Label>Fiş / Fatura Belgesi (Görsel veya PDF)</Label>
              <Input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) =>
                  setTxForm((prev) => ({
                    ...prev,
                    receiptFile: e.target.files?.[0] ?? null,
                  }))
                }
              />
              {txForm.receiptFile && (
                <p className="text-xs text-emerald-700">Seçildi: {txForm.receiptFile.name}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Açıklama</Label>
              <Textarea
                rows={2}
                placeholder="Fatura no, güzergâh veya işlem açıklaması..."
                value={txForm.description}
                onChange={(e) => setTxForm((prev) => ({ ...prev, description: e.target.value }))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setTxDialogOpen(false)}>
              Vazgeç
            </Button>
            <Button
              type="button"
              disabled={createTxMutation.isPending || uploadingReceipt}
              onClick={() => createTxMutation.mutate(txForm)}
            >
              {uploadingReceipt
                ? 'Belge Yükleniyor...'
                : createTxMutation.isPending
                  ? 'Kaydediliyor...'
                  : 'Kaydet ve Kartlara İşle'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ALT FİNANS KARTI EKLE MODALI */}
      <Dialog open={cardDialogOpen} onOpenChange={setCardDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Yeni Alt Finans Kartı Oluştur</DialogTitle>
            <DialogDescription>
              Şirket ana kartına bağlı yeni bir Araç veya Sürücü finans kartı tanımlayın.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                size="sm"
                variant={newCardType === 'VEHICLE' ? 'default' : 'outline'}
                onClick={() => setNewCardType('VEHICLE')}
              >
                <Truck className="mr-1.5 h-4 w-4" />
                Araç Kartı
              </Button>
              <Button
                type="button"
                size="sm"
                variant={newCardType === 'DRIVER' ? 'default' : 'outline'}
                onClick={() => setNewCardType('DRIVER')}
              >
                <UserCheck className="mr-1.5 h-4 w-4" />
                Sürücü Kartı
              </Button>
            </div>

            {newCardType === 'VEHICLE' && (
              <div className="space-y-1.5">
                <Label>Araç Plakası</Label>
                <Input
                  placeholder="Örn. 34 ABC 123"
                  value={newCardPlate}
                  onChange={(e) => setNewCardPlate(e.target.value.toUpperCase())}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label>{newCardType === 'VEHICLE' ? 'Kart Başlığı / Model' : 'Sürücü Adı Soyadı'}</Label>
              <Input
                placeholder={
                  newCardType === 'VEHICLE'
                    ? 'Örn. 34 ABC 123 (Mercedes Actros)'
                    : 'Örn. Ahmet Yılmaz — Sürücü Kartı'
                }
                value={newCardTitle}
                onChange={(e) => setNewCardTitle(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCardDialogOpen(false)}>
              Vazgeç
            </Button>
            <Button
              type="button"
              disabled={createCardMutation.isPending}
              onClick={() => createCardMutation.mutate()}
            >
              {createCardMutation.isPending ? 'Oluşturuluyor...' : 'Kartı Oluştur'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* FİŞ / FATURA ÖNİZLEME MODALI */}
      <Dialog open={!!previewReceipt} onOpenChange={(o) => !o && setPreviewReceipt(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{previewReceipt?.title}</DialogTitle>
            <DialogDescription>{previewReceipt?.subtitle}</DialogDescription>
          </DialogHeader>
          {previewReceipt && (
            <div className="space-y-3">
              {previewReceipt.url.includes('application/pdf') ||
              previewReceipt.url.toLowerCase().endsWith('.pdf') ? (
                <div className="rounded-lg border bg-muted/30 p-6 text-center">
                  <FileText className="mx-auto mb-2 h-10 w-10 text-slate-600" />
                  <p className="text-sm text-muted-foreground">
                    PDF faturayı yeni sekmede görüntüleyebilir veya indirebilirsiniz.
                  </p>
                  <Button asChild className="mt-3" variant="outline">
                    <a href={previewReceipt.url} target="_blank" rel="noreferrer">
                      <ExternalLink className="mr-2 h-4 w-4" />
                      PDF Belgesini Aç
                    </a>
                  </Button>
                </div>
              ) : (
                <img
                  src={previewReceipt.url}
                  alt="Fiş / Fatura Önizleme"
                  className="max-h-[65vh] w-full rounded-lg border object-contain bg-slate-50"
                />
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
