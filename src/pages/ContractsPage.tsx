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
import { useAuth } from '@/hooks/useAuth';

interface ContractRow extends ContractViewModel {
  driverName?: string | null;
  vehiclePlate?: string | null;
}

export function ContractsPage() {
  const { dbUser, role } = useAuth();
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
    title: 'Lojistik ve Taşıma Hizmet Sözleşmesi',
    contentHtml: DEFAULT_SERVICE_CONTRACT_HTML,
    version: 1,
    updatedAt: new Date().toISOString(),
    updatedByName: 'Sistem Varsayılan Şablonu',
  };

  if (isCompanyDriver) {
    return (
      <div className="container mx-auto max-w-2xl px-4 py-12">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ShieldAlert className="h-5 w-5 text-primary" />
              Erişim Kısıtlı
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <p>
              Taşıyıcı lojistik firmasına bağlı sürücü hesapları onay bekleyen sözleşmeleri ve taşıma hacmi bilgilerini görüntüleyemez.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" asChild>
                <Link to="/panel">Kontrol Paneline Dön</Link>
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link to="/talepler">Yük Taleplerini Gör</Link>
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
        `Hizmet Sözleşmesi ana şablonu (v${updated.version}) kaydedildi. Yeni ihalelerde güncel hükümler geçerli olacak.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sözleşme şablonu kaydedilemedi.');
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
          `Sözleşme her iki tarafça onaylanarak kesinleşti ve "${res.pdfFileName || 'Hizmet_Sozlesmesi.pdf'}" olarak İhale Dosyasına kaydedildi.`
        );
      } else {
        toast.success(
          'Dijital onayınız zaman damgasıyla kaydedildi. Durum: Karşı Tarafın Onayı Bekleniyor.'
        );
      }
      await qc.invalidateQueries({ queryKey: ['contracts'] });
      await qc.invalidateQueries({ queryKey: ['load-detail'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sözleşme dijital onayı kaydedilemedi.');
    } finally {
      setSigning(false);
    }
  };

  const handleDownloadPdf = async (c: ContractRow) => {
    setDownloadingId(c.id);
    try {
      const res = await downloadContractPdf(buildPdfInputFromContract(c));
      toast.success(`${res.fileName} başarıyla indirildi.`);
    } catch {
      toast.error('Türkçe PDF dosyası oluşturulamadı.');
    } finally {
      setDownloadingId(null);
    }
  };

  const pendingCount = contracts.filter((c) => !c.fullySignedAt).length;
  const finalizedCount = contracts.filter((c) => Boolean(c.fullySignedAt)).length;

  return (
    <div className="container mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Hizmet Sözleşmesi Yönetimi ve Dijital Onay
          </h1>
          <p className="text-sm text-muted-foreground">
            Kabul edilen teklifler için dinamik verilerle oluşturulan kişiselleştirilmiş sözleşmeleri inceleyin, çift taraflı dijital onaylayın ve İhale Dosyası PDF çıktısını indirin.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-muted-foreground tabular-nums">
          <span>
            Onay Bekleyen: <strong className="text-foreground">{pendingCount}</strong>
          </span>
          <span>
            Kesinleşmiş PDF: <strong className="text-emerald-700 dark:text-emerald-400">{finalizedCount}</strong>
          </span>
        </div>
      </div>

      {/* Ana Hizmet Sözleşmesi Şablon Kartı (Admin düzenleyebilir, tüm taraflar inceleyebilir) */}
      <ServiceContractTemplateCard
        template={activeTemplate}
        canEdit={isAdmin}
        saving={savingTemplate}
        onSaveTemplate={handleSaveTemplate}
      />

      {/* İhale Sözleşmeleri ve Çift Taraflı Dijital Onay Listesi */}
      <div className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">
          İhale Sözleşmeleri ve Dijital Onay Kayıtları
        </h2>

        {isLoading ? (
          <div className="text-sm text-muted-foreground">Sözleşmeler yükleniyor...</div>
        ) : contracts.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              Henüz oluşturulmuş hizmet sözleşmeniz bulunmuyor. Bir yük ilanında teklif kabul edildiğinde kişiselleştirilmiş sözleşme burada otomatik olarak açılır.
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
              const statusText = getContractStatusLabelTr(
                c.status,
                Boolean(c.customerApprovedAt),
                Boolean(c.carrierApprovedAt)
              );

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
                        {statusText}
                      </span>
                      <span className="font-bold text-foreground tabular-nums">
                        {c.price.toLocaleString('tr-TR')} TL
                      </span>
                    </div>

                    <CardTitle className="text-base">{c.loadTitle}</CardTitle>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-muted-foreground">
                      <span>Talep ID: {c.requestCode}</span>
                      {c.tripCode && <span>· Trip_ID: {c.tripCode}</span>}
                      <span>· Şablon v{c.templateVersion ?? 1}</span>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    <div className="grid gap-2 rounded-lg border border-border bg-muted/25 p-3 text-xs">
                      <div className="flex flex-wrap justify-between gap-1">
                        <span className="text-muted-foreground">Müşteri (Yük Sahibi):</span>
                        <span className="font-medium text-foreground">
                          {c.partyDetails?.customerTitle || '-'}
                        </span>
                      </div>
                      <div className="flex flex-wrap justify-between gap-1">
                        <span className="text-muted-foreground">Taşıyıcı:</span>
                        <span className="font-medium text-foreground">
                          {c.partyDetails?.carrierTitle || '-'}
                        </span>
                      </div>
                      {(c.vehiclePlate || c.partyDetails?.carrierPlate) && (
                        <div className="flex flex-wrap justify-between gap-1">
                          <span className="text-muted-foreground">Araç Plakası:</span>
                          <span className="font-mono font-medium text-foreground">
                            {c.vehiclePlate || c.partyDetails?.carrierPlate}
                          </span>
                        </div>
                      )}
                      {c.partyDetails?.pickupAddress && c.partyDetails?.deliveryAddress && (
                        <div className="flex flex-wrap justify-between gap-1">
                          <span className="text-muted-foreground">Güzergâh:</span>
                          <span className="font-medium text-foreground text-right">
                            {c.partyDetails.pickupAddress} → {c.partyDetails.deliveryAddress}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg border border-border/70 px-2.5 py-2">
                        <div className="text-[11px] text-muted-foreground">Müşteri Onayı</div>
                        <div
                          className={`font-semibold ${
                            c.customerApprovedAt
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {c.customerApprovedAt
                            ? formatTurkishDateTime(c.customerApprovedAt)
                            : 'Onay Bekliyor'}
                        </div>
                      </div>
                      <div className="rounded-lg border border-border/70 px-2.5 py-2">
                        <div className="text-[11px] text-muted-foreground">Taşıyıcı Onayı</div>
                        <div
                          className={`font-semibold ${
                            c.carrierApprovedAt
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {c.carrierApprovedAt
                            ? formatTurkishDateTime(c.carrierApprovedAt)
                            : 'Onay Bekliyor'}
                        </div>
                      </div>
                    </div>

                    {isFinalized && (
                      <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
                        <FolderArchive className="h-4 w-4 shrink-0" />
                        <span className="truncate">
                          İhale Dosyası: <strong>{c.pdfFileName || `Hizmet_Sozlesmesi_${c.requestCode}.pdf`}</strong>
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
                        {isFinalized ? 'İhale Dosyası PDF İndir' : 'Taslak PDF İndir'}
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
                          ? 'Sözleşmeyi İncele ve Onayla'
                          : isFinalized
                          ? 'Kesinleşmiş Sözleşmeyi Gör'
                          : 'Sözleşmeyi Önizle'}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Çift Taraflı Dijital Onay & PDF Önizleme Modalı */}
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
