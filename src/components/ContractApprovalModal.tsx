import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FileSignature,
  FolderArchive,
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

export interface ContractViewModel {
  id: string;
  requestId: string;
  requestCode: string;
  tripCode?: string | null;
  loadTitle: string;
  customerId: string;
  carrierId: string;
  price: number;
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

  const statusText = getContractStatusLabelTr(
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
      toast.error('PDF önizlemesi oluşturulamadı.');
    } finally {
      setLoadingPdf(false);
    }
  };

  const handleDownload = async () => {
    setLoadingPdf(true);
    try {
      const res = await downloadContractPdf(buildPdfInputFromContract(contract));
      toast.success(`${res.fileName} başarıyla indirildi.`);
    } catch {
      toast.error('PDF dosyası oluşturulamadı.');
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
              Talep ID: {contract.requestCode}
              {contract.tripCode ? ` · Trip_ID: ${contract.tripCode}` : ''}
              {` · Şablon v${contract.templateVersion ?? 1}`}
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
            Lojistik ve Taşıma Hizmet Sözleşmesi — {contract.loadTitle}
          </DialogTitle>
          <DialogDescription>
            Kabul edilen ihale bilgileriyle otomatik oluşturulmuş kişiselleştirilmiş sözleşme metni ve çift taraflı dijital onay ekranı.
          </DialogDescription>
        </DialogHeader>

        {/* Dinamik Taraf & İhale Özeti */}
        {d && (
          <div className="grid gap-3 sm:grid-cols-3 rounded-xl border border-border bg-muted/25 p-4 text-xs">
            <div className="space-y-1">
              <div className="font-semibold text-foreground">Müşteri (Yük Sahibi)</div>
              <div className="text-foreground">{d.customerTitle || '-'}</div>
              <div className="text-muted-foreground">Vergi/TCKN: {d.customerTaxId || '-'}</div>
              <div className="text-muted-foreground">{d.customerContact || '-'}</div>
            </div>
            <div className="space-y-1">
              <div className="font-semibold text-foreground">Taşıyıcı (Firma / Sürücü)</div>
              <div className="text-foreground">{d.carrierTitle || '-'}</div>
              <div className="text-muted-foreground">Plaka: {d.carrierPlate || '-'}</div>
              <div className="text-muted-foreground">Vergi/TCKN: {d.carrierTaxId || '-'}</div>
            </div>
            <div className="space-y-1">
              <div className="font-semibold text-foreground">İhale ve Yük Özeti</div>
              <div className="text-foreground">
                {d.pickupAddress || '-'} → {d.deliveryAddress || '-'}
              </div>
              <div className="text-muted-foreground">
                {d.cargoType || 'Ticari Yük'} · {d.weightKg || '-'}
              </div>
              <div className="font-bold text-primary tabular-nums">
                {d.agreedPrice || `${contract.price.toLocaleString('tr-TR')} TL`}
              </div>
            </div>
          </div>
        )}

        {/* PDF Önizleme Veya Sözleşme Metni */}
        {pdfPreviewUrl ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <FolderArchive className="h-4 w-4 text-primary" />
                İhale Dosyası PDF Önizleme ({contract.pdfFileName || `Hizmet_Sozlesmesi_${contract.requestCode}.pdf`})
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
                Sözleşme Metnine Dön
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

        {/* Çift Taraflı Dijital Onay Zaman Damgası İmza Bloğu */}
        <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Dijital Onay ve Zaman Damgası Kaydı
            </div>
            {contract.documentHash && (
              <span className="font-mono text-[11px] text-muted-foreground">
                SHA-256: {contract.documentHash.slice(0, 18)}…
              </span>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <div className="rounded-lg border border-border bg-background p-3 space-y-1">
              <div className="font-semibold text-foreground">Müşteri (Yük Sahibi) Onayı</div>
              {contract.customerApprovedAt ? (
                <>
                  <div className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Okudum, onaylıyorum (Dijital Onaylı)
                  </div>
                  <div className="text-muted-foreground tabular-nums">
                    Tarih / Saat: {formatTurkishDateTime(contract.customerApprovedAt)}
                  </div>
                  <div className="text-muted-foreground font-mono text-[11px]">
                    ID: {(contract.customerApprovedBy || contract.customerId).slice(0, 14)} · IP:{' '}
                    {contract.customerApprovedIp || 'Doğrulanmış Oturum'}
                  </div>
                </>
              ) : (
                <div className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                  <Clock className="h-3.5 w-3.5" />
                  Müşteri onayı bekleniyor
                </div>
              )}
            </div>

            <div className="rounded-lg border border-border bg-background p-3 space-y-1">
              <div className="font-semibold text-foreground">Taşıyıcı (Firma / Sürücü) Onayı</div>
              {contract.carrierApprovedAt ? (
                <>
                  <div className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Okudum, onaylıyorum (Dijital Onaylı)
                  </div>
                  <div className="text-muted-foreground tabular-nums">
                    Tarih / Saat: {formatTurkishDateTime(contract.carrierApprovedAt)}
                  </div>
                  <div className="text-muted-foreground font-mono text-[11px]">
                    ID: {(contract.carrierApprovedBy || contract.carrierId).slice(0, 14)} · IP:{' '}
                    {contract.carrierApprovedIp || 'Doğrulanmış Oturum'}
                  </div>
                </>
              ) : (
                <div className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                  <Clock className="h-3.5 w-3.5" />
                  Taşıyıcı onayı bekleniyor
                </div>
              )}
            </div>
          </div>

          {/* Onay Kutucuğu ve "Okudum, onaylıyorum" Butonu */}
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
                  Yukarıda yer alan <strong>Lojistik ve Taşıma Hizmet Sözleşmesi</strong> hükümlerini, taraf bilgilerini ve kabul edilen teklif tutarını eksiksiz okudum, anladım ve dijital zaman damgası ile onaylıyorum.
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
                      Onay Kaydediliyor...
                    </>
                  ) : (
                    <>
                      <FileSignature className="h-4 w-4" />
                      Okudum, onaylıyorum
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {currentPartyAlreadyApproved && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200">
              <Clock className="h-4 w-4 shrink-0" />
              Dijital onayınız zaman damgasıyla kaydedildi. Durum: <strong>Karşı Tarafın Onayı Bekleniyor</strong>. Karşı taraf da onayladığında kesinleşmiş PDF otomatik olarak İhale Dosyasına eklenecektir.
            </div>
          )}

          {isFinalized && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-3 text-xs">
              <div className="flex items-center gap-2 font-medium text-emerald-900 dark:text-emerald-200">
                <FileCheck2 className="h-4 w-4 shrink-0" />
                <span>
                  Sözleşme her iki tarafça onaylanarak kesinleşti ve <strong>İhale Dosyası</strong> belgelerine PDF olarak kaydedildi.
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
                  PDF Görüntüle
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
                  Kesinleşmiş PDF İndir
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Taslak PDF indirme opsiyonu */}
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
              Taslak Sözleşmeyi PDF İndir
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
