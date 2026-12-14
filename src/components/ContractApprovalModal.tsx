import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FileSignature,
  FolderArchive,
  Landmark,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SafeContractHtmlView } from '@/components/SafeContractHtmlView';
import { downloadContractPdf, generateContractPdf } from '@/lib/contract-pdf';
import {
  formatTurkishDateTime,
  getContractStatusLabelTr,
  type ContractPartyDetails,
  type DigitalApprovalStamp,
} from '@/lib/service-contract';
import {
  formatIbanSpaced,
  getPaymentBadgeClasses,
  getPaymentBadgeLabel,
  getPaymentTermShortLabel,
  normalizeLoadPaymentMethod,
} from '@/lib/payment-terms';
import { useLanguage } from '@/hooks/useLanguage';
import { formatCurrency, normalizeCurrency, type AppCurrency } from '@/lib/currency';
import { formatBidAmountWithConversion, formatExchangeRateTr } from '@/lib/exchange-rates';

export interface ContractViewModel {
  id: string;
  requestId: string;
  requestCode: string;
  tripCode?: string | null;
  loadTitle: string;
  customerId: string;
  carrierId: string;
  price: number;
  currency?: AppCurrency | string | null;
  targetCurrency?: AppCurrency | string | null;
  exchangeRate?: number | null;
  convertedAmount?: number | null;
  templateVersion?: number;
  contentHtml?: string | null;
  content: string;
  status?: 'pending' | 'waiting_counterparty' | 'finalized' | string;
  partyDetails?: Partial<ContractPartyDetails> | null;
  customerApprovedAt: string | null;
  customerApprovedBy?: string | null;
  customerApprovedIp?: string | null;
  carrierApprovedAt: string | null;
  carrierApprovedBy?: string | null;
  carrierApprovedIp?: string | null;
  fullySignedAt: string | null;
  documentHash?: string | null;
  pdfFileName?: string | null;
  createdAt: string;
}

interface ContractApprovalModalProps {
  contract: ContractViewModel | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentUserId: string;
  canApproveAsCustomer: boolean;
  canApproveAsCarrier: boolean;
  signing?: boolean;
  onApprove: (contractId: string) => Promise<void> | void;
}

export function buildPdfInputFromContract(contract: ContractViewModel) {
  const customerStamp: DigitalApprovalStamp | null = contract.customerApprovedAt
    ? {
        partyRole: 'customer',
        partyName: contract.partyDetails?.customerTitle || 'Müşteri (Yük Sahibi)',
        userId: contract.customerApprovedBy || contract.customerId,
        approvedAt: contract.customerApprovedAt,
        ipAddress: contract.customerApprovedIp || 'Doğrulanmış Oturum',
        statement: 'Okudum, onaylıyorum',
      }
    : null;

  const carrierStamp: DigitalApprovalStamp | null = contract.carrierApprovedAt
    ? {
        partyRole: 'carrier',
        partyName: contract.partyDetails?.carrierTitle || 'Taşıyıcı',
        userId: contract.carrierApprovedBy || contract.carrierId,
        approvedAt: contract.carrierApprovedAt,
        ipAddress: contract.carrierApprovedIp || 'Doğrulanmış Oturum',
        statement: 'Okudum, onaylıyorum',
      }
    : null;

  return {
    contractId: contract.id,
    requestCode: contract.requestCode,
    tripCode: contract.tripCode,
    loadTitle: contract.loadTitle,
    price: contract.price,
    currency: normalizeCurrency(contract.currency ?? contract.partyDetails?.currency),
    targetCurrency: contract.targetCurrency
      ? normalizeCurrency(contract.targetCurrency)
      : contract.partyDetails?.targetCurrency
        ? normalizeCurrency(contract.partyDetails.targetCurrency)
        : null,
    exchangeRate: contract.exchangeRate ?? contract.partyDetails?.exchangeRate ?? null,
    convertedAmount: contract.convertedAmount ?? null,
    templateVersion: contract.templateVersion ?? 1,
    contentHtml: contract.contentHtml,
    contentText: contract.content,
    partyDetails: contract.partyDetails,
    customerStamp,
    carrierStamp,
    fullySignedAt: contract.fullySignedAt,
    documentHash: contract.documentHash,
  };
}

export function ContractApprovalModal({
  contract,
  open,
  onOpenChange,
  canApproveAsCustomer,
  canApproveAsCarrier,
  signing = false,
  onApprove,
}: ContractApprovalModalProps) {
  const { lang, t } = useLanguage();
  const [checked, setChecked] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(false);

  useEffect(() => {
    setChecked(false);
    setPdfPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, [contract?.id, open]);

  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    };
  }, [pdfPreviewUrl]);

  if (!contract) return null;

  const isFinalized = Boolean(
    contract.fullySignedAt || (contract.customerApprovedAt && contract.carrierApprovedAt)
  );
  const isWaitingCounterparty = Boolean(
    !isFinalized && (contract.customerApprovedAt || contract.carrierApprovedAt)
  );
  const currentPartyNeedsApproval =
    !isFinalized &&
    ((canApproveAsCustomer && !contract.customerApprovedAt) ||
      (canApproveAsCarrier && !contract.carrierApprovedAt));

  const currentPartyAlreadyApproved =
    !isFinalized &&
    ((canApproveAsCustomer && Boolean(contract.customerApprovedAt)) ||
      (canApproveAsCarrier && Boolean(contract.carrierApprovedAt)));

  const statusText =
    lang === 'en'
      ? isFinalized
        ? 'Finalized'
        : isWaitingCounterparty
        ? 'Awaiting Counterparty'
        : 'Pending Approval'
      : getContractStatusLabelTr(
          contract.status,
          Boolean(contract.customerApprovedAt),
          Boolean(contract.carrierApprovedAt)
        );

  const handlePreviewPdf = async () => {
    setLoadingPdf(true);
    try {
      const result = await generateContractPdf(buildPdfInputFromContract(contract));
      setPdfPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return result.blobUrl;
      });
    } catch {
      toast.error(t('PDF önizlemesi oluşturulamadı.', 'Could not generate PDF preview.'));
    } finally {
      setLoadingPdf(false);
    }
  };

  const handleDownload = async () => {
    setLoadingPdf(true);
    try {
      const res = await downloadContractPdf(buildPdfInputFromContract(contract));
      toast.success(t(`${res.fileName} başarıyla indirildi.`, `${res.fileName} downloaded.`));
    } catch {
      toast.error(t('PDF dosyası oluşturulamadı.', 'Could not generate PDF file.'));
    } finally {
      setLoadingPdf(false);
    }
  };

  const d = contract.partyDetails;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div className="text-xs text-muted-foreground font-mono">
              {t('Talep ID:', 'Request ID:')} {contract.requestCode}
              {contract.tripCode ? ` · Trip_ID: ${contract.tripCode}` : ''}
              {` · ${t('Şablon', 'Template')} v${contract.templateVersion ?? 1}`}
            </div>
            <span
              className={`text-xs font-semibold ${
                isFinalized
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : isWaitingCounterparty
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-primary'
              }`}
            >
              {statusText}
            </span>
          </div>
          <DialogTitle className="text-xl">
            {t('Lojistik ve Taşıma Hizmet Sözleşmesi', 'Logistics & Freight Service Contract')} —{' '}
            {contract.loadTitle}
          </DialogTitle>
          <DialogDescription>
            {t(
              'Kabul edilen ihale bilgileriyle otomatik oluşturulmuş kişiselleştirilmiş sözleşme metni ve çift taraflı dijital onay ekranı.',
              'Personalized service contract generated from the accepted offer with bilateral digital approval.'
            )}
          </DialogDescription>
        </DialogHeader>

        {d && (
          <div className="grid gap-3 sm:grid-cols-3 rounded-xl border border-border bg-muted/25 p-4 text-xs">
            <div className="space-y-1">
              <div className="font-semibold text-foreground">
                {t('Müşteri (Yük Sahibi)', 'Customer (Shipper)')}
              </div>
              <div className="text-foreground">{d.customerTitle || '-'}</div>
              <div className="text-muted-foreground">
                {t('Vergi/TCKN:', 'Tax/ID:')} {d.customerTaxId || '-'}
              </div>
              <div className="text-muted-foreground">{d.customerContact || '-'}</div>
            </div>
            <div className="space-y-1">
              <div className="font-semibold text-foreground">
                {t('Taşıyıcı (Firma / Sürücü)', 'Carrier (Company / Driver)')}
              </div>
              <div className="text-foreground">{d.carrierTitle || '-'}</div>
              <div className="text-muted-foreground">
                {t('Plaka:', 'Plate:')} {d.carrierPlate || '-'}
              </div>
              <div className="text-muted-foreground">
                {t('Vergi/TCKN:', 'Tax/ID:')} {d.carrierTaxId || '-'}
              </div>
            </div>
            <div className="space-y-1">
              <div className="font-semibold text-foreground">
                {t('İhale ve Yük Özeti', 'Tender & Cargo Summary')}
              </div>
              <div className="text-foreground">
                {d.pickupAddress || '-'} → {d.deliveryAddress || '-'}
              </div>
              <div className="text-muted-foreground">
                {d.cargoType || t('Ticari Yük', 'Commercial Cargo')} · {d.weightKg || '-'}
              </div>
              <div className="font-bold text-primary tabular-nums">
                {contract.convertedAmount &&
                contract.targetCurrency &&
                contract.currency &&
                contract.currency !== contract.targetCurrency
                  ? formatBidAmountWithConversion(
                      contract.price,
                      contract.currency,
                      contract.convertedAmount,
                      contract.targetCurrency
                    ).combined
                  : d.agreedPrice || formatCurrency(contract.price, contract.currency)}
              </div>
              {contract.exchangeRate &&
                contract.targetCurrency &&
                contract.currency &&
                contract.currency !== contract.targetCurrency && (
                  <div className="text-[10px] text-muted-foreground tabular-nums">
                    {t('TCMB İşlem Kuru:', 'TCMB Rate:')} 1 € = {formatExchangeRateTr(contract.exchangeRate)} ₺
                  </div>
                )}
            </div>
          </div>
        )}

        {d && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <Landmark className="h-4 w-4 text-primary" />
                {t('Ödeme Şekli ve Vade Özeti', 'Payment Method & Term Summary')}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold ${getPaymentBadgeClasses(
                    d.paymentMethod,
                    d.paymentTerm
                  )}`}
                >
                  {getPaymentBadgeLabel(
                    d.paymentMethod,
                    d.paymentTerm,
                    lang === 'en' ? 'en' : 'tr'
                  )}
                </span>
                <span className="rounded bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                  {t('Vade:', 'Term:')}{' '}
                  {getPaymentTermShortLabel(
                    d.paymentMethod,
                    d.paymentTerm,
                    lang === 'en' ? 'en' : 'tr'
                  )}
                </span>
              </div>
            </div>

            {normalizeLoadPaymentMethod(d.paymentMethod) === 'BANK_TRANSFER' && (
              <div className="grid gap-1.5 rounded-lg border border-slate-200 bg-white p-2.5 text-[11px] sm:grid-cols-2">
                <div>
                  <span className="text-muted-foreground">Hesap Sahibi / Unvan:</span>{' '}
                  <strong className="text-foreground">
                    {d.carrierBankAccountHolder || d.carrierTitle || '-'}
                  </strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Banka Adı:</span>{' '}
                  <strong className="text-foreground">{d.carrierBankName || '-'}</strong>
                </div>
                <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono">
                    <span className="font-sans text-muted-foreground">IBAN:</span>{' '}
                    <strong className="text-foreground">{formatIbanSpaced(d.carrierIban)}</strong>
                  </span>
                  <span className="text-muted-foreground">
                    Açıklama:{' '}
                    <strong className="font-mono text-foreground">
                      {contract.requestCode} Nolu Sefer Taşıma Bedeli
                    </strong>
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {pdfPreviewUrl ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <FolderArchive className="h-4 w-4 text-primary" />
                {t('İhale Dosyası PDF Önizleme', 'Tender File PDF Preview')} (
                {contract.pdfFileName || `Hizmet_Sozlesmesi_${contract.requestCode}.pdf`})
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  URL.revokeObjectURL(pdfPreviewUrl);
                  setPdfPreviewUrl(null);
                }}
              >
                {t('Sözleşme Metnine Dön', 'Back to Contract Text')}
              </Button>
            </div>
            <iframe
              title="Hizmet Sözleşmesi PDF Önizleme"
              src={pdfPreviewUrl}
              className="h-[460px] w-full rounded-xl border border-border bg-white"
            />
          </div>
        ) : (
          <div className="max-h-[420px] overflow-y-auto rounded-xl border border-border bg-card p-5">
            {contract.contentHtml ? (
              <SafeContractHtmlView html={contract.contentHtml} />
            ) : (
              <pre className="whitespace-pre-wrap text-xs font-sans leading-relaxed text-foreground">
                {contract.content}
              </pre>
            )}
          </div>
        )}

        <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <ShieldCheck className="h-4 w-4 text-primary" />
              {t('Dijital Onay ve Zaman Damgası Kaydı', 'Digital Approval & Timestamp Record')}
            </div>
            {contract.documentHash && (
              <span className="font-mono text-[11px] text-muted-foreground">
                SHA-256: {contract.documentHash.slice(0, 18)}…
              </span>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <div className="rounded-lg border border-border bg-background p-3 space-y-1">
              <div className="font-semibold text-foreground">
                {t('Müşteri (Yük Sahibi) Onayı', 'Customer (Shipper) Approval')}
              </div>
              {contract.customerApprovedAt ? (
                <>
                  <div className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {t('Okudum, onaylıyorum (Dijital Onaylı)', 'Read & Approved (Digitally Signed)')}
                  </div>
                  <div className="text-muted-foreground tabular-nums">
                    {t('Tarih / Saat:', 'Date / Time:')}{' '}
                    {formatTurkishDateTime(contract.customerApprovedAt)}
                  </div>
                  <div className="text-muted-foreground font-mono text-[11px]">
                    ID: {(contract.customerApprovedBy || contract.customerId).slice(0, 14)} · IP:{' '}
                    {contract.customerApprovedIp || t('Doğrulanmış Oturum', 'Verified Session')}
                  </div>
                </>
              ) : (
                <div className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                  <Clock className="h-3.5 w-3.5" />
                  {t('Müşteri onayı bekleniyor', 'Awaiting customer approval')}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-border bg-background p-3 space-y-1">
              <div className="font-semibold text-foreground">
                {t('Taşıyıcı (Firma / Sürücü) Onayı', 'Carrier (Company / Driver) Approval')}
              </div>
              {contract.carrierApprovedAt ? (
                <>
                  <div className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {t('Okudum, onaylıyorum (Dijital Onaylı)', 'Read & Approved (Digitally Signed)')}
                  </div>
                  <div className="text-muted-foreground tabular-nums">
                    {t('Tarih / Saat:', 'Date / Time:')}{' '}
                    {formatTurkishDateTime(contract.carrierApprovedAt)}
                  </div>
                  <div className="text-muted-foreground font-mono text-[11px]">
                    ID: {(contract.carrierApprovedBy || contract.carrierId).slice(0, 14)} · IP:{' '}
                    {contract.carrierApprovedIp || t('Doğrulanmış Oturum', 'Verified Session')}
                  </div>
                </>
              ) : (
                <div className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                  <Clock className="h-3.5 w-3.5" />
                  {t('Taşıyıcı onayı bekleniyor', 'Awaiting carrier approval')}
                </div>
              )}
            </div>
          </div>

          {currentPartyNeedsApproval && (
            <div className="space-y-3 border-t border-border pt-3">
              <label className="flex items-start gap-2.5 text-xs text-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-input accent-primary cursor-pointer"
                />
                <span>
                  {t(
                    'Yukarıda yer alan Lojistik ve Taşıma Hizmet Sözleşmesi hükümlerini, taraf bilgilerini ve kabul edilen teklif tutarını eksiksiz okudum, anladım ve dijital zaman damgası ile onaylıyorum.',
                    'I have read, understood, and digitally approve all terms, party details, and agreed freight pricing in the Logistics & Freight Service Contract above.'
                  )}
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="hero"
                  disabled={!checked || signing}
                  className="whitespace-nowrap"
                  onClick={() => onApprove(contract.id)}
                >
                  {signing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t('Onay Kaydediliyor...', 'Saving Approval...')}
                    </>
                  ) : (
                    <>
                      <FileSignature className="h-4 w-4" />
                      {t('Okudum, onaylıyorum', 'I Read & Approve')}
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {currentPartyAlreadyApproved && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200">
              <Clock className="h-4 w-4 shrink-0" />
              {t(
                'Dijital onayınız zaman damgasıyla kaydedildi. Durum: Karşı Tarafın Onayı Bekleniyor. Karşı taraf da onayladığında kesinleşmiş PDF otomatik olarak İhale Dosyasına eklenecektir.',
                'Your digital approval has been recorded with a timestamp. Status: Awaiting Counterparty Approval. Once both parties approve, the finalized PDF is archived automatically.'
              )}
            </div>
          )}

          {isFinalized && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-3 text-xs">
              <div className="flex items-center gap-2 font-medium text-emerald-900 dark:text-emerald-200">
                <FileCheck2 className="h-4 w-4 shrink-0" />
                <span>
                  {t(
                    'Sözleşme her iki tarafça onaylanarak kesinleşti ve İhale Dosyası belgelerine PDF olarak kaydedildi.',
                    'The contract was approved by both parties and archived as a finalized PDF.'
                  )}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={loadingPdf}
                  className="whitespace-nowrap"
                  onClick={handlePreviewPdf}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {t('PDF Görüntüle', 'Preview PDF')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="hero"
                  disabled={loadingPdf}
                  className="whitespace-nowrap"
                  onClick={handleDownload}
                >
                  <Download className="h-3.5 w-3.5" />
                  {t('Kesinleşmiş PDF İndir', 'Download Final PDF')}
                </Button>
              </div>
            </div>
          )}
        </div>

        {!isFinalized && (
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={loadingPdf}
              className="whitespace-nowrap"
              onClick={handleDownload}
            >
              <Download className="h-3.5 w-3.5" />
              {t('Taslak Sözleşmeyi PDF İndir', 'Download Draft Contract PDF')}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
