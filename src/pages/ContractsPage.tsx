import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  Download,
  FileSignature,
  FolderArchive,
  ShieldAlert,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  ContractApprovalModal,
  buildPdfInputFromContract,
  type ContractViewModel,
} from '@/components/ContractApprovalModal';
import { ServiceContractTemplateCard } from '@/components/ServiceContractTemplateCard';
import { apiFetch } from '@/lib/api';
import { downloadContractPdf } from '@/lib/contract-pdf';
import { isCompanyDriverProfile } from '@/lib/identifiers';
import {
  DEFAULT_SERVICE_CONTRACT_HTML,
  formatTurkishDateTime,
  getContractStatusLabelTr,
  resolveClientAuditIp,
  type ContractTemplateRecord,
} from '@/lib/service-contract';
import {
  formatIbanSpaced,
  getPaymentBadgeClasses,
  getPaymentBadgeLabel,
  normalizeLoadPaymentMethod,
} from '@/lib/payment-terms';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { formatCurrency } from '@/lib/currency';
import { formatBidAmountWithConversion } from '@/lib/exchange-rates';

interface ContractRow extends ContractViewModel {
  driverName?: string | null;
  vehiclePlate?: string | null;
}

export function ContractsPage() {
  const { dbUser, role, isDemo } = useAuth();
  const { lang, t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();
  const isCompanyDriver = isCompanyDriverProfile(dbUser);
  const isAdmin = role === 'admin';

  const [selectedContractId, setSelectedContractId] = useState<string | null>(
    () => searchParams.get('contract')
  );
  const [signing, setSigning] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const { data: contracts = [], isLoading } = useQuery({
    queryKey: ['contracts'],
    queryFn: () => apiFetch<ContractRow[]>('/api/contracts'),
    enabled: !isCompanyDriver,
  });

  const { data: contractTemplate } = useQuery({
    queryKey: ['contract-template'],
    queryFn: () => apiFetch<ContractTemplateRecord>('/api/contract-template'),
    enabled: !isCompanyDriver,
  });

  const contractParam = searchParams.get('contract');
  useEffect(() => {
    if (contractParam) {
      setSelectedContractId(contractParam);
    }
  }, [contractParam]);

  const activeTemplate: ContractTemplateRecord = contractTemplate ?? {
    title: t('Lojistik ve Taşıma Hizmet Sözleşmesi', 'Logistics & Freight Service Contract'),
    contentHtml: DEFAULT_SERVICE_CONTRACT_HTML,
    version: 1,
    updatedAt: new Date().toISOString(),
    updatedByName: t('Sistem Varsayılan Şablonu', 'System Default Template'),
  };

  if (isCompanyDriver) {
    return (
      <div className="container mx-auto max-w-2xl px-4 py-12">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ShieldAlert className="h-5 w-5 text-primary" />
              {t('Erişim Kısıtlı', 'Access Restricted')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <p>
              {t(
                'Taşıyıcı lojistik firmasına bağlı sürücü hesapları onay bekleyen sözleşmeleri ve taşıma hacmi bilgilerini görüntüleyemez.',
                'Driver accounts attached to a carrier company cannot view pending contracts or freight pricing details.'
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" asChild>
                <Link to="/panel">{t('Kontrol Paneline Dön', 'Back to Dashboard')}</Link>
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link to="/talepler">{t('Yük Taleplerini Gör', 'View Load Requests')}</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const activeContract = contracts.find((c) => c.id === selectedContractId) ?? null;

  const handleCloseModal = (open: boolean) => {
    if (!open) {
      setSelectedContractId(null);
      if (searchParams.has('contract')) {
        const next = new URLSearchParams(searchParams);
        next.delete('contract');
        setSearchParams(next, { replace: true });
      }
    }
  };

  const handleSaveTemplate = async (next: { title: string; contentHtml: string }) => {
    setSavingTemplate(true);
    try {
      const updated = await apiFetch<ContractTemplateRecord>('/api/contract-template', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
      qc.setQueryData(['contract-template'], updated);
      toast.success(
        t(
          `Hizmet Sözleşmesi ana şablonu (v${updated.version}) kaydedildi. Yeni ihalelerde güncel hükümler geçerli olacak.`,
          `Service Contract master template (v${updated.version}) saved. New tenders will use the updated terms.`
        )
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : t('Sözleşme şablonu kaydedilemedi.', 'Failed to save contract template.')
      );
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleApproveContract = async (contractId: string) => {
    setSigning(true);
    try {
      const clientIp = await resolveClientAuditIp();
      const res = await apiFetch<{
        ok?: boolean;
        status?: string;
        finalized?: boolean;
        pdfFileName?: string | null;
      }>(`/api/contracts/${contractId}/sign`, {
        method: 'POST',
        body: JSON.stringify({ acceptedTerms: true, clientIp }),
      });
      if (res?.finalized) {
        toast.success(
          t(
            `Sözleşme her iki tarafça onaylanarak kesinleşti ve "${res.pdfFileName || 'Hizmet_Sozlesmesi.pdf'}" olarak İhale Dosyasına kaydedildi.`,
            `Contract finalized by both parties and archived as "${res.pdfFileName || 'Service_Contract.pdf'}".`
          )
        );
      } else {
        toast.success(
          t(
            'Dijital onayınız zaman damgasıyla kaydedildi. Durum: Karşı Tarafın Onayı Bekleniyor.',
            'Your digital approval was recorded with a timestamp. Status: Awaiting Counterparty Approval.'
          )
        );
      }
      await qc.invalidateQueries({ queryKey: ['contracts'] });
      await qc.invalidateQueries({ queryKey: ['load-detail'] });
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : t('Sözleşme dijital onayı kaydedilemedi.', 'Failed to save digital contract approval.')
      );
    } finally {
      setSigning(false);
    }
  };

  const handleDownloadPdf = async (c: ContractRow) => {
    setDownloadingId(c.id);
    try {
      const res = await downloadContractPdf(buildPdfInputFromContract(c));
      toast.success(t(`${res.fileName} başarıyla indirildi.`, `${res.fileName} downloaded.`));
    } catch {
      toast.error(t('PDF dosyası oluşturulamadı.', 'Could not generate PDF file.'));
    } finally {
      setDownloadingId(null);
    }
  };

  const pendingCount = contracts.filter((c) => !c.fullySignedAt).length;
  const finalizedCount = contracts.filter((c) => Boolean(c.fullySignedAt)).length;

  const localizedStatus = (c: ContractRow) => {
    if (lang === 'en') {
      if (c.fullySignedAt || (c.customerApprovedAt && c.carrierApprovedAt)) return 'Finalized';
      if (c.customerApprovedAt || c.carrierApprovedAt) return 'Awaiting Counterparty';
      return 'Pending Approval';
    }
    return getContractStatusLabelTr(
      c.status,
      Boolean(c.customerApprovedAt),
      Boolean(c.carrierApprovedAt)
    );
  };

  return (
    <div className="container mx-auto px-4 py-8 space-y-6">
      {isDemo && (
        <div
          role="note"
          className="flex flex-wrap items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 text-xs text-amber-950"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div className="space-y-0.5">
            <div className="font-bold">
              {t('Demo Önizleme · Simüle Edilmiş E-Sözleşme Onayı', 'Demo Preview · Simulated E-Contract Approval')}
            </div>
            <p className="leading-relaxed">
              {t(
                'Demo modunda yapılan sözleşme onayları yalnızca bu tarayıcı oturumunda önizleme olarak saklanır; canlı veritabanına veya resmi ticari kayıtlara yazılmaz.',
                'Contract approvals performed in Demo Mode are stored locally for preview only and are never written to live legal or database records.'
              )}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {t(
              'Tarife, Kurallar ve Hizmet Sözleşmesi Yönetimi',
              'Rates, Rules & Service Contract Management'
            )}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t(
              'Kabul edilen teklifler için dinamik verilerle oluşturulan kişiselleştirilmiş sözleşmeleri inceleyin, çift taraflı dijital onaylayın ve İhale Dosyası PDF çıktısını indirin.',
              'Review personalized contracts generated for accepted offers, approve digitally by both parties, and download finalized PDF documents.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-muted-foreground tabular-nums">
          <span>
            {t('Onay Bekleyen:', 'Pending:')}{' '}
            <strong className="text-foreground">{pendingCount}</strong>
          </span>
          <span>
            {t('Kesinleşmiş PDF:', 'Finalized PDF:')}{' '}
            <strong className="text-emerald-700 dark:text-emerald-400">{finalizedCount}</strong>
          </span>
        </div>
      </div>

      <ServiceContractTemplateCard
        template={activeTemplate}
        canEdit={isAdmin}
        saving={savingTemplate}
        onSaveTemplate={handleSaveTemplate}
      />

      <div className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">
          {t(
            'İhale Sözleşmeleri ve Dijital Onay Kayıtları',
            'Tender Contracts & Digital Approval Records'
          )}
        </h2>

        {isLoading ? (
          <div className="text-sm text-muted-foreground">
            {t('Sözleşmeler yükleniyor...', 'Loading contracts...')}
          </div>
        ) : contracts.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              {t(
                'Henüz oluşturulmuş hizmet sözleşmeniz bulunmuyor. Bir yük ilanında teklif kabul edildiğinde kişiselleştirilmiş sözleşme burada otomatik olarak açılır.',
                'You have no service contracts yet. Once an offer is accepted on a shipment, your personalized contract appears here automatically.'
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {contracts.map((c) => {
              const isCustomer = dbUser?.id === c.customerId;
              const isCarrier = dbUser?.id === c.carrierId;
              const isFinalized = Boolean(
                c.fullySignedAt || (c.customerApprovedAt && c.carrierApprovedAt)
              );
              const needsMyApproval =
                !isFinalized &&
                ((isCustomer && !c.customerApprovedAt) || (isCarrier && !c.carrierApprovedAt));

              return (
                <Card key={c.id} className="flex flex-col justify-between">
                  <CardHeader className="pb-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          isFinalized
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : c.customerApprovedAt || c.carrierApprovedAt
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-primary'
                        }`}
                      >
                        {isFinalized ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <Clock className="h-3.5 w-3.5" />
                        )}
                        {localizedStatus(c)}
                      </span>
                      <span className="font-bold text-foreground tabular-nums text-right">
                        {c.convertedAmount && c.targetCurrency && c.currency && c.currency !== c.targetCurrency
                          ? formatBidAmountWithConversion(
                              c.price,
                              c.currency,
                              c.convertedAmount,
                              c.targetCurrency
                            ).combined
                          : formatCurrency(c.price, c.currency)}
                      </span>
                    </div>

                    <CardTitle className="text-base">{c.loadTitle}</CardTitle>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-muted-foreground">
                      <span>
                        {t('Talep ID:', 'Request ID:')} {c.requestCode}
                      </span>
                      {c.tripCode && <span>· Trip_ID: {c.tripCode}</span>}
                      <span>
                        · {t('Şablon', 'Template')} v{c.templateVersion ?? 1}
                      </span>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    <div className="grid gap-2 rounded-lg border border-border bg-muted/25 p-3 text-xs">
                      <div className="flex flex-wrap justify-between gap-1">
                        <span className="text-muted-foreground">
                          {t('Müşteri (Yük Sahibi):', 'Customer (Shipper):')}
                        </span>
                        <span className="font-medium text-foreground">
                          {c.partyDetails?.customerTitle || '-'}
                        </span>
                      </div>
                      <div className="flex flex-wrap justify-between gap-1">
                        <span className="text-muted-foreground">{t('Taşıyıcı:', 'Carrier:')}</span>
                        <span className="font-medium text-foreground">
                          {c.partyDetails?.carrierTitle || '-'}
                        </span>
                      </div>
                      {(c.vehiclePlate || c.partyDetails?.carrierPlate) && (
                        <div className="flex flex-wrap justify-between gap-1">
                          <span className="text-muted-foreground">
                            {t('Araç Plakası:', 'Vehicle Plate:')}
                          </span>
                          <span className="font-mono font-medium text-foreground">
                            {c.vehiclePlate || c.partyDetails?.carrierPlate}
                          </span>
                        </div>
                      )}
                      {c.partyDetails?.pickupAddress && c.partyDetails?.deliveryAddress && (
                        <div className="flex flex-wrap justify-between gap-1">
                          <span className="text-muted-foreground">{t('Güzergâh:', 'Route:')}</span>
                          <span className="font-medium text-foreground text-right">
                            {c.partyDetails.pickupAddress} → {c.partyDetails.deliveryAddress}
                          </span>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-1 border-t border-border/60 pt-2">
                        <span className="text-muted-foreground">
                          {t('Ödeme & Vade:', 'Payment & Term:')}
                        </span>
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getPaymentBadgeClasses(
                            c.partyDetails?.paymentMethod,
                            c.partyDetails?.paymentTerm
                          )}`}
                        >
                          {getPaymentBadgeLabel(
                            c.partyDetails?.paymentMethod,
                            c.partyDetails?.paymentTerm,
                            lang === 'en' ? 'en' : 'tr'
                          )}
                        </span>
                      </div>
                      {normalizeLoadPaymentMethod(c.partyDetails?.paymentMethod) === 'BANK_TRANSFER' &&
                        c.partyDetails?.carrierIban && (
                          <div className="flex flex-wrap justify-between gap-1 text-[11px]">
                            <span className="text-muted-foreground">Taşıyıcı IBAN:</span>
                            <span className="font-mono font-medium text-foreground">
                              {c.partyDetails.carrierBankName ? `${c.partyDetails.carrierBankName} · ` : ''}
                              {formatIbanSpaced(c.partyDetails.carrierIban)}
                            </span>
                          </div>
                        )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg border border-border/70 px-2.5 py-2">
                        <div className="text-[11px] text-muted-foreground">
                          {t('Müşteri Onayı', 'Customer Approval')}
                        </div>
                        <div
                          className={`font-semibold ${
                            c.customerApprovedAt
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {c.customerApprovedAt
                            ? formatTurkishDateTime(c.customerApprovedAt)
                            : t('Onay Bekliyor', 'Pending')}
                        </div>
                      </div>
                      <div className="rounded-lg border border-border/70 px-2.5 py-2">
                        <div className="text-[11px] text-muted-foreground">
                          {t('Taşıyıcı Onayı', 'Carrier Approval')}
                        </div>
                        <div
                          className={`font-semibold ${
                            c.carrierApprovedAt
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {c.carrierApprovedAt
                            ? formatTurkishDateTime(c.carrierApprovedAt)
                            : t('Onay Bekliyor', 'Pending')}
                        </div>
                      </div>
                    </div>

                    {isFinalized && (
                      <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
                        <FolderArchive className="h-4 w-4 shrink-0" />
                        <span className="truncate">
                          {t('İhale Dosyası:', 'Tender File:')}{' '}
                          <strong>
                            {c.pdfFileName || `Hizmet_Sozlesmesi_${c.requestCode}.pdf`}
                          </strong>
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={downloadingId === c.id}
                        className="whitespace-nowrap"
                        onClick={() => handleDownloadPdf(c)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        {isFinalized
                          ? t('İhale Dosyası PDF İndir', 'Download Final PDF')
                          : t('Taslak PDF İndir', 'Download Draft PDF')}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={needsMyApproval ? 'hero' : 'default'}
                        className="whitespace-nowrap"
                        onClick={() => setSelectedContractId(c.id)}
                      >
                        <FileSignature className="h-3.5 w-3.5" />
                        {needsMyApproval
                          ? t('Sözleşmeyi İncele ve Onayla', 'Review & Approve')
                          : isFinalized
                          ? t('Kesinleşmiş Sözleşmeyi Gör', 'View Final Contract')
                          : t('Sözleşmeyi Önizle', 'Preview Contract')}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <ContractApprovalModal
        contract={activeContract}
        open={Boolean(activeContract)}
        onOpenChange={handleCloseModal}
        currentUserId={dbUser?.id ?? ''}
        canApproveAsCustomer={Boolean(activeContract && dbUser?.id === activeContract.customerId)}
        canApproveAsCarrier={Boolean(activeContract && dbUser?.id === activeContract.carrierId)}
        signing={signing}
        onApprove={handleApproveContract}
      />
    </div>
  );
}
