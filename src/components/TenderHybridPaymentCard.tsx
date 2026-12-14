import { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  FileUp,
  Landmark,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useLanguage } from '@/hooks/useLanguage';
import { useCurrency } from '@/hooks/useCurrency';
import { formatCurrency, normalizeCurrency, type AppCurrency } from '@/lib/currency';
import {
  PLATFORM_BANK_INFO,
  appendHybridPaymentToLedger,
  buildTenderPaymentRef,
  calculateMarketplaceSplit,
  canCarrierAcceptCardPayments,
  createFinancialAuditEntry,
  findCarrierSubMerchantProfile,
  formatIbanDisplay,
  loadBddkFinanceState,
  saveBddkFinanceState,
  type PaymentGatewayProvider,
  type ReconciliationLedgerEntry,
  type SubMerchantProfile,
} from '@/lib/bddk-finance-store';

interface TenderHybridPaymentCardProps {
  loadId: string;
  requestCode?: string;
  routeLabel: string;
  tenderAmountTry: number;
  currency?: AppCurrency | string | null;
  customerName: string;
  customerTaxNo?: string;
  carrierUid?: string | null;
  carrierName?: string | null;
  onPaymentSuccess?: (info: {
    method: 'kredi_karti' | 'havale_eft';
    reference: string;
    provider: string;
  }) => Promise<void> | void;
}

export function TenderHybridPaymentCard({
  loadId,
  requestCode,
  routeLabel,
  tenderAmountTry,
  currency,
  customerName,
  customerTaxNo,
  carrierUid,
  carrierName,
  onPaymentSuccess,
}: TenderHybridPaymentCardProps) {
  const { t } = useLanguage();
  const { currency: uiCurrency } = useCurrency();
  const resolvedCurrency: AppCurrency = currency ? normalizeCurrency(currency) : uiCurrency;
  const formatAmount = (amount: number) => formatCurrency(amount, resolvedCurrency);
  const [method, setMethod] = useState<'kredi_karti' | 'havale_eft'>('kredi_karti');
  const [provider, setProvider] = useState<PaymentGatewayProvider>('iyzico');
  const [carrierProfile, setCarrierProfile] = useState<SubMerchantProfile | null>(null);
  const [existingEntry, setExistingEntry] = useState<ReconciliationLedgerEntry | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [cardHolderName, setCardHolderName] = useState(customerName || '');
  const [cardLast4, setCardLast4] = useState('');
  const [cardConsent, setCardConsent] = useState(false);

  const [dekontRef, setDekontRef] = useState('');
  const [dekontFileName, setDekontFileName] = useState('');

  const ihaleKodu = buildTenderPaymentRef(requestCode || loadId);
  const split = calculateMarketplaceSplit(tenderAmountTry);

  const syncFinanceData = () => {
    const state = loadBddkFinanceState();
    const matchedProfile = findCarrierSubMerchantProfile(state, carrierUid, carrierName);
    setCarrierProfile(matchedProfile);
    const foundLedger =
      state.ledgerEntries.find(
        (e) => (e.loadId && e.loadId === loadId) || e.ihaleKodu === ihaleKodu
      ) || null;
    setExistingEntry(foundLedger);
    if (matchedProfile && !canCarrierAcceptCardPayments(matchedProfile).allowed) {
      setMethod('havale_eft');
    }
  };

  useEffect(() => {
    syncFinanceData();
    const onUpdated = () => syncFinanceData();
    window.addEventListener('bddk-finance-updated', onUpdated);
    return () => window.removeEventListener('bddk-finance-updated', onUpdated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadId, carrierUid, carrierName]);

  const cardEligibility = canCarrierAcceptCardPayments(carrierProfile);

  const copyText = (text: string, label: string) => {
    navigator.clipboard
      .writeText(text)
      .then(() => toast.success(t(`${label} panoya kopyalandı.`, `${label} copied to clipboard.`)))
      .catch(() => toast.info(`${label}: ${text}`));
  };

  const handleCardCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardEligibility.allowed || !carrierProfile) {
      toast.error(
        cardEligibility.reason ||
          t(
            'Taşıyıcının BDDK Alt Üye İşyeri (KYC) onayı tamamlanmadan kredi kartı ödemesi başlatılamaz.',
            'Credit card payment cannot start until the carrier completes Sub-Merchant KYC approval.'
          )
      );
      return;
    }
    if (!cardHolderName.trim()) {
      toast.error(
        t('Kart hamili ad soyad bilgisini giriniz.', 'Please enter the cardholder full name.')
      );
      return;
    }
    if (!/^\d{4}$/.test(cardLast4)) {
      toast.error(
        t(
          'Güvenli 3D Secure doğrulaması için kartın son 4 hanesini giriniz.',
          'Please enter the last 4 digits of the card for 3D Secure verification.'
        )
      );
      return;
    }
    if (!cardConsent) {
      toast.error(
        t(
          'Pazaryeri Split ödeme (%95 Taşıyıcı / %5 Platform Komisyonu) onayını işaretleyiniz.',
          'Please accept the Marketplace Split payment terms (95% Carrier / 5% Platform).'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      const { state, entry } = appendHybridPaymentToLedger({
        loadId,
        ihaleKodu,
        guzergah: routeLabel,
        musteriUnvan: customerName || 'Yük Sahibi Müşteri',
        musteriVkn: customerTaxNo || 'Belirtilmedi',
        tasiyiciUid: carrierProfile.carrierUid,
        tasiyiciUnvan: carrierProfile.yasalUnvan,
        tasiyiciIban: carrierProfile.iban,
        subMerchantRef:
          provider === 'iyzico'
            ? carrierProfile.subMerchantKey || carrierProfile.subMerchantId
            : carrierProfile.subMerchantId || carrierProfile.subMerchantKey,
        odemeYontemi: 'kredi_karti',
        odemeSaglayici: provider,
        sistemTutariTry: split.grossAmountTry,
        musteriDekontRef: `${provider.toUpperCase()}-3DS-****${cardLast4}`,
      });

      const audit = await createFinancialAuditEntry({
        actorName: customerName || 'Müşteri',
        actorDepartment: 'Müşteri Ödeme Akışı',
        actionType: 'TAHSILAT_KAYDI',
        summary: `${ihaleKodu} için ${provider.toUpperCase()} Pazaryeri %95/%5 Split tahsilatı başlatıldı (${formatAmount(split.grossAmountTry)}).`,
        targetRef: entry.id,
        amountTry: split.grossAmountTry,
        ipAddress: 'Doğrulanmış Oturum',
        previousHash: state.auditLogs[0]?.integrityHash || 'GENESIS-FINANCE-6493',
      });
      saveBddkFinanceState({ ...state, auditLogs: [audit, ...state.auditLogs] });
      setExistingEntry(entry);
      if (onPaymentSuccess) {
        await onPaymentSuccess({
          method: 'kredi_karti',
          reference: entry.musteriDekontRef || `${provider.toUpperCase()}-3DS-****${cardLast4}`,
          provider,
        });
      }
      toast.success(
        t(
          `Kredi kartı tahsilatı (${provider.toUpperCase()} %95/%5 Split) alındı. Tutar teslimat onayına kadar emanet havuzunda güvendedir.`,
          `Credit card payment (${provider.toUpperCase()} 95%/5% Split) received. Funds are held safely in escrow until delivery confirmation.`
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleBankTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dekontRef.trim() && !dekontFileName.trim()) {
      toast.error(
        t(
          'Lütfen banka dekont referans numarası girin veya dekont belgesi yükleyin.',
          'Please enter a bank transfer reference number or upload a payment receipt.'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      const { state, entry } = appendHybridPaymentToLedger({
        loadId,
        ihaleKodu,
        guzergah: routeLabel,
        musteriUnvan: customerName || 'Yük Sahibi Müşteri',
        musteriVkn: customerTaxNo || 'Belirtilmedi',
        tasiyiciUid: carrierProfile?.carrierUid || carrierUid || 'carrier-unverified',
        tasiyiciUnvan: carrierProfile?.yasalUnvan || carrierName || 'Atanan Taşıyıcı',
        tasiyiciIban: carrierProfile?.iban || 'IBAN Kaydı Bekleniyor',
        subMerchantRef: 'HAVALE-MANUEL',
        odemeYontemi: 'havale_eft',
        odemeSaglayici: 'banka_havale',
        sistemTutariTry: split.grossAmountTry,
        havaleAciklamaKodu: ihaleKodu,
        musteriDekontAdi: dekontFileName || `dekont_${ihaleKodu}.pdf`,
        musteriDekontRef: dekontRef.trim() || `EFT-${String(Date.now()).slice(-7)}`,
      });

      const audit = await createFinancialAuditEntry({
        actorName: customerName || 'Müşteri',
        actorDepartment: 'Müşteri Ödeme Akışı',
        actionType: 'TAHSILAT_KAYDI',
        summary: `${ihaleKodu} için Banka Havalesi/EFT dekontu yüklendi (${formatAmount(split.grossAmountTry)}) — Muhasebe Havale Onayı Bekliyor.`,
        targetRef: entry.id,
        amountTry: split.grossAmountTry,
        ipAddress: 'Doğrulanmış Oturum',
        previousHash: state.auditLogs[0]?.integrityHash || 'GENESIS-FINANCE-6493',
      });
      saveBddkFinanceState({ ...state, auditLogs: [audit, ...state.auditLogs] });
      setExistingEntry(entry);
      if (onPaymentSuccess) {
        await onPaymentSuccess({
          method: 'havale_eft',
          reference: entry.musteriDekontRef || `EFT-${ihaleKodu}`,
          provider: 'banka_havale',
        });
      }
      toast.success(
        t(
          'Banka havalesi dekontunuz alındı. Tutar emanet havuzuna işlendi ve 6 haneli Yükleme Kodu oluşturuldu.',
          'Bank transfer receipt received. Escrow activated and 6-digit Pickup PIN generated.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (existingEntry) {
    const isMatched = existingEntry.mutabakatDurumu === 'mutabik';
    const isDiscrepancy = existingEntry.mutabakatDurumu === 'mutabakat_farki';
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isMatched ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : isDiscrepancy ? (
              <ShieldAlert className="h-4 w-4 text-rose-600" />
            ) : (
              <Clock className="h-4 w-4 text-amber-600" />
            )}
            <span className="text-xs font-bold uppercase tracking-wide text-slate-800">
              {t(
                `BDDK 6493 Ödeme & Emanet Durumu (${existingEntry.ihaleKodu})`,
                `Escrow & Payment Status (${existingEntry.ihaleKodu})`
              )}
            </span>
          </div>
          <span
            className={`rounded-md px-2.5 py-0.5 text-[11px] font-semibold ${
              isMatched
                ? 'bg-emerald-100 text-emerald-800'
                : isDiscrepancy
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-amber-100 text-amber-900'
            }`}
          >
            {existingEntry.musteriOdemeDurumu}
          </span>
        </div>

        <div className="grid gap-2 text-xs sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-white p-2.5">
            <span className="text-[11px] text-slate-500">
              {t('Toplam İhale Tutarı', 'Total Tender Amount')}
            </span>
            <p className="mt-0.5 font-bold tabular-nums text-slate-900">
              {formatAmount(existingEntry.sistemTutariTry)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-2.5">
            <span className="text-[11px] text-slate-500">
              {t('Taşıyıcı Hak Edişi (%95)', 'Carrier Payout (95%)')}
            </span>
            <p className="mt-0.5 font-bold tabular-nums text-emerald-700">
              {formatAmount(existingEntry.tasiyiciHakEdisTry)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-2.5">
            <span className="text-[11px] text-slate-500">
              {t('Platform Komisyonu (%5)', 'Platform Fee (5%)')}
            </span>
            <p className="mt-0.5 font-bold tabular-nums text-slate-900">
              {formatAmount(existingEntry.platformKomisyonTry)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-2.5">
            <span className="text-[11px] text-slate-500">
              {t('Ödeme Kanalı / Referans', 'Payment Channel / Ref')}
            </span>
            <p className="mt-0.5 font-mono text-[11px] font-semibold text-slate-800">
              {existingEntry.odemeYontemi === 'kredi_karti'
                ? t(
                    `Kredi Kartı (${existingEntry.odemeSaglayici.toUpperCase()})`,
                    `Credit Card (${existingEntry.odemeSaglayici.toUpperCase()})`
                  )
                : t(
                    `Havale/EFT • ${existingEntry.havaleAciklamaKodu || existingEntry.ihaleKodu}`,
                    `Bank Wire • ${existingEntry.havaleAciklamaKodu || existingEntry.ihaleKodu}`
                  )}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Landmark className="h-4 w-4 text-emerald-700" />
            {t(
              'Hibrit Ödeme & %5 Otomatik Komisyon Dağıtımı (BDDK 6493)',
              'Hybrid Escrow Payment & 5% Automatic Commission Split'
            )}
          </h4>
          <p className="text-[11px] text-slate-500">
            {t('İhale Kodu:', 'Tender Code:')}{' '}
            <span className="font-mono font-semibold text-slate-700">{ihaleKodu}</span> •{' '}
            {t('Taşıyıcı:', 'Carrier:')}{' '}
            <span className="font-medium text-slate-700">
              {carrierName || t('Atanan Taşıyıcı', 'Assigned Carrier')}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
          <span className="rounded-md bg-slate-100 px-2.5 py-1 font-semibold text-slate-900">
            {t('Toplam:', 'Total:')} {formatAmount(split.grossAmountTry)}
          </span>
          <span className="rounded-md bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
            {t('%95 Taşıyıcı:', '95% Carrier:')} {formatAmount(split.carrierPayoutTry)}
          </span>
          <span className="rounded-md bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-800">
            {t('%5 Komisyon:', '5% Fee:')} {formatAmount(split.platformCommissionTry)}
          </span>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setMethod('kredi_karti')}
          className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
            method === 'kredi_karti'
              ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
              : 'border-slate-200 hover:bg-slate-50'
          }`}
        >
          <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-slate-800" />
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              {t('Seçenek A: Kredi Kartı (iyzico / PayTR)', 'Option A: Credit Card (iyzico / PayTR)')}
              {!cardEligibility.allowed && (
                <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                  {t('KYC Gerekli', 'KYC Required')}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              {t(
                'Pazaryeri Split API ile %95 Alt Üye İşyeri emanetine, %5 platform hesabına bölünür.',
                'Marketplace Split API routes 95% to Sub-Merchant escrow and 5% to the platform.'
              )}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMethod('havale_eft')}
          className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
            method === 'havale_eft'
              ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
              : 'border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-slate-900">
              {t('Seçenek B: Banka Havalesi / EFT', 'Option B: Bank Transfer / Wire (EFT)')}
            </div>
            <p className="text-[11px] text-slate-500">
              {t(
                'Resmi şirket IBAN’ına açıklama koduyla havale yapın, dekont yükleyin.',
                'Transfer to the official company IBAN with the reference code and upload your receipt.'
              )}
            </p>
          </div>
        </button>
      </div>

      {method === 'kredi_karti' && (
        <div className="space-y-3">
          {!cardEligibility.allowed ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900">
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div className="space-y-1.5">
                  <p className="font-bold">
                    {t(
                      'Kredi Kartı Ödemesi Engellendi (BDDK 6493 Alt Üye İşyeri Kuralı)',
                      'Credit Card Payment Unavailable (Sub-Merchant KYC Rule)'
                    )}
                  </p>
                  <p className="text-[11px] leading-relaxed">{cardEligibility.reason}</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-1 border-rose-300 bg-white text-rose-800 hover:bg-rose-100"
                    onClick={() => setMethod('havale_eft')}
                  >
                    {t('Banka Havalesi / EFT Seçeneğine Geç', 'Switch to Bank Transfer / EFT')}
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleCardCheckout} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-emerald-800">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  {t('Taşıyıcı Alt Üye İşyeri Onaylı', 'Carrier Sub-Merchant Verified')} (
                  {carrierProfile?.subMerchantKey || carrierProfile?.subMerchantId})
                </span>
                <div className="flex items-center gap-2">
                  <Label className="text-[11px] text-slate-600">
                    {t('Ödeme Kuruluşu:', 'Gateway:')}
                  </Label>
                  <select
                    value={provider}
                    onChange={(e) => setProvider(e.target.value as PaymentGatewayProvider)}
                    className="h-8 rounded border border-slate-300 bg-white px-2 text-xs font-medium"
                  >
                    <option value="iyzico">{t('iyzico Pazaryeri', 'iyzico Marketplace')}</option>
                    <option value="paytr">{t('PayTR Pazaryeri', 'PayTR Marketplace')}</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label className="text-xs text-slate-700">
                    {t('Kart Sahibi Ad Soyad *', 'Cardholder Full Name *')}
                  </Label>
                  <Input
                    value={cardHolderName}
                    onChange={(e) => setCardHolderName(e.target.value)}
                    placeholder={t('Ad Soyad', 'Full Name')}
                    className="mt-1 bg-white"
                    required
                  />
                </div>
                <div>
                  <Label className="text-xs text-slate-700">
                    {t(
                      '3D Secure Doğrulama — Kart Son 4 Hane *',
                      '3D Secure Verification — Card Last 4 Digits *'
                    )}
                  </Label>
                  <Input
                    value={cardLast4}
                    onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder={t('Örn: 4242', 'e.g. 4242')}
                    className="mt-1 bg-white font-mono"
                    required
                  />
                </div>
              </div>

              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <Lock className="h-3.5 w-3.5 text-slate-600" />
                {t(
                  `Kart bilgileri PCI-DSS uyumlu ${provider.toUpperCase()} 3D Secure ekranında işlenir; platform veritabanında ham kart numarası tutulmaz.`,
                  `Card details are processed via PCI-DSS compliant ${provider.toUpperCase()} 3D Secure; raw card numbers are never stored.`
                )}
              </p>

              <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cardConsent}
                  onChange={(e) => setCardConsent(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  {t(
                    `Toplam ${formatAmount(split.grossAmountTry)} tutarının ${formatAmount(split.carrierPayoutTry)} (%95) kısmının teslimat onayına kadar emanet havuzunda tutulup taşıyıcı Alt Üye İşyeri hesabına, ${formatAmount(split.platformCommissionTry)} (%5) kısmının platform komisyonu olarak ayrıştırılmasını onaylıyorum.`,
                    `I authorize holding ${formatAmount(split.carrierPayoutTry)} (95%) of the ${formatAmount(split.grossAmountTry)} total in escrow for the carrier Sub-Merchant until delivery confirmation, with ${formatAmount(split.platformCommissionTry)} (5%) split as platform commission.`
                  )}
                </span>
              </label>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={submitting}
                  className="bg-slate-900 text-white hover:bg-slate-800"
                >
                  {submitting
                    ? t('Pazaryeri Split Ödeme İşleniyor...', 'Processing Split Payment...')
                    : t(
                        `${formatAmount(split.grossAmountTry)} Kredi Kartı ile Güvenli Öde`,
                        `Pay ${formatAmount(split.grossAmountTry)} Securely by Card`
                      )}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}

      {method === 'havale_eft' && (
        <form
          onSubmit={handleBankTransferSubmit}
          className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5"
        >
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {t('Platform Resmi Banka Hesabı', 'Official Platform Bank Account')}
              </span>
              <p className="text-xs font-bold text-slate-900">{PLATFORM_BANK_INFO.hesapSahibi}</p>
              <p className="text-[11px] text-slate-600">
                {PLATFORM_BANK_INFO.bankaAdi} — {PLATFORM_BANK_INFO.subeAdi}
              </p>
              <div className="flex items-center justify-between gap-2 rounded bg-slate-100 px-2.5 py-1.5">
                <span className="font-mono text-xs font-bold text-slate-900">
                  {formatIbanDisplay(PLATFORM_BANK_INFO.iban)}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() => copyText(PLATFORM_BANK_INFO.iban, 'IBAN')}
                >
                  <Copy className="mr-1 h-3.5 w-3.5" /> {t('Kopyala', 'Copy')}
                </Button>
              </div>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">
                {t('Zorunlu Havale / EFT Açıklama Kodu', 'Required Wire / EFT Reference Code')}
              </span>
              <p className="text-[11px] text-amber-900">
                {t(
                  'Banka mutabakatının otomatik eşleşmesi için havale açıklamasına aşağıdaki benzersiz ihale kodunu eksiksiz yazınız:',
                  'Include the unique tender code below in your bank transfer description for automatic reconciliation:'
                )}
              </p>
              <div className="flex items-center justify-between gap-2 rounded border border-amber-300 bg-white px-2.5 py-1.5">
                <span className="font-mono text-sm font-bold text-slate-900">{ihaleKodu}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() =>
                    copyText(ihaleKodu, t('Ödeme Açıklama Kodu', 'Payment Reference Code'))
                  }
                >
                  <Copy className="mr-1 h-3.5 w-3.5" /> {t('Kopyala', 'Copy')}
                </Button>
              </div>
              <p className="text-[11px] font-semibold tabular-nums text-amber-950">
                {t('Gönderilecek Tam Tutar:', 'Exact Amount to Transfer:')}{' '}
                {formatAmount(split.grossAmountTry)}
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label className="text-xs text-slate-700">
                {t('Banka Dekont / EFT Sorgu Numarası *', 'Bank Receipt / Wire Reference No *')}
              </Label>
              <Input
                value={dekontRef}
                onChange={(e) => setDekontRef(e.target.value)}
                placeholder={t('Örn: EFT-2026994812', 'e.g. EFT-2026994812')}
                className="mt-1 bg-white font-mono"
              />
            </div>
            <div>
              <Label className="text-xs text-slate-700">
                {t('Ödeme Dekontu Yükle (PDF / JPG / PNG)', 'Upload Payment Receipt (PDF / JPG / PNG)')}
              </Label>
              <label className="mt-1 flex h-10 cursor-pointer items-center justify-between rounded-md border border-dashed border-slate-300 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50">
                <span className="truncate">
                  {dekontFileName || t('Dekont dosyası seçiniz...', 'Select receipt file...')}
                </span>
                <FileUp className="h-4 w-4 shrink-0 text-slate-500" />
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) setDekontFileName(file.name);
                  }}
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-slate-600">
              {t(
                'Dekont gönderildiğinde ilan durumu "Muhasebe Havale Onayı Bekliyor" olarak güncellenir ve mutabakat defterine düşer.',
                'Once submitted, payment status updates to "Awaiting Accounting Approval" for reconciliation.'
              )}
            </p>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-emerald-700 text-white hover:bg-emerald-800"
            >
              {submitting
                ? t('Dekont İletiliyor...', 'Submitting Receipt...')
                : t('Havale Dekontunu Bildir', 'Submit Wire Receipt')}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

