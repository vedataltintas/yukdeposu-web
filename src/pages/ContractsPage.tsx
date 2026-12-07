import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileSignature, CheckCircle2, Download, ShieldAlert } from 'lucide-react';
import { jsPDF } from 'jspdf';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiFetch } from '@/lib/api';
import { isDriverRole } from '@/lib/identifiers';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { toast } from 'sonner';

interface ContractItem {
  id: string;
  requestId: string;
  requestCode?: string;
  tripCode?: string | null;
  loadTitle: string;
  customerId: string;
  carrierId: string;
  price: number;
  content: string;
  driverName?: string | null;
  vehiclePlate?: string | null;
  customerApprovedAt: string | null;
  carrierApprovedAt: string | null;
  fullySignedAt: string | null;
  createdAt: string;
}

const asciiTr = (text: string) =>
  text
    .replace(/ğ/g, 'g')
    .replace(/Ğ/g, 'G')
    .replace(/ü/g, 'u')
    .replace(/Ü/g, 'U')
    .replace(/ş/g, 's')
    .replace(/Ş/g, 'S')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .replace(/ö/g, 'o')
    .replace(/Ö/g, 'O')
    .replace(/ç/g, 'c')
    .replace(/Ç/g, 'C');

export function ContractsPage() {
  const { dbUser, role } = useAuth();
  const { lang, t } = useLanguage();
  const qc = useQueryClient();
  const numLocale = lang === 'en' ? 'en-US' : 'tr-TR';
  const isDriver = isDriverRole(role);

  const { data: contracts = [], isLoading } = useQuery({
    queryKey: ['contracts'],
    queryFn: () => apiFetch<ContractItem[]>('/api/contracts'),
    enabled: !isDriver,
  });

  if (isDriver) {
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
                'Driver accounts linked to a logistics carrier cannot view pending contracts or freight volume.'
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

  const handleSign = async (id: string) => {
    try {
      await apiFetch(`/api/contracts/${id}/sign`, { method: 'POST' });
      toast.success(t('Sözleşme dijital olarak onaylandı.', 'Contract digitally signed.'));
      qc.invalidateQueries({ queryKey: ['contracts'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Onaylanamadı.', 'Approval failed.'));
    }
  };

  const handleDownloadPdf = (c: ContractItem) => {
    try {
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      doc.setFontSize(16);
      doc.text(
        lang === 'en'
          ? 'YUK DEPOSU FREIGHT SERVICE CONTRACT'
          : 'YUK DEPOSU TASIMA HIZMET SOZLESMESI',
        40,
        50
      );

      doc.setFontSize(10);
      doc.text(`${lang === 'en' ? 'Contract ID' : 'Sozlesme No'}: ${c.id}`, 40, 75);
      const idLine = [
        c.requestCode ? `${lang === 'en' ? 'Request ID' : 'Talep ID'}: ${c.requestCode}` : null,
        c.tripCode ? `Trip_ID: ${c.tripCode}` : null,
      ]
        .filter(Boolean)
        .join('   |   ');
      let nextY = 92;
      if (idLine) {
        doc.text(idLine, 40, nextY);
        nextY += 17;
      }
      doc.text(`${lang === 'en' ? 'Load' : 'Ilan'}: ${asciiTr(c.loadTitle)}`, 40, nextY);
      nextY += 17;
      doc.text(
        `${lang === 'en' ? 'Agreed Price' : 'Tutar'}: ${c.price.toLocaleString(numLocale)} TL`,
        40,
        nextY
      );

      const contentStartY = nextY + 30;
      const lines = doc.splitTextToSize(asciiTr(c.content), 510);
      doc.text(lines, 40, contentStartY);

      const yEnd = contentStartY + 20 + lines.length * 14;
      doc.text(
        `${lang === 'en' ? 'Customer Approval' : 'Musteri Onayi'}: ${
          c.customerApprovedAt
            ? new Date(c.customerApprovedAt).toLocaleString(numLocale)
            : lang === 'en'
            ? 'Pending'
            : 'Bekliyor'
        }`,
        40,
        yEnd
      );
      doc.text(
        `${lang === 'en' ? 'Carrier Approval' : 'Tasiyici Onayi'}: ${
          c.carrierApprovedAt
            ? new Date(c.carrierApprovedAt).toLocaleString(numLocale)
            : lang === 'en'
            ? 'Pending'
            : 'Bekliyor'
        }`,
        40,
        yEnd + 18
      );

      doc.save(`yukdeposu-contract-${c.id.slice(0, 8)}.pdf`);
      toast.success(t('Sözleşme PDF dosyası indirildi.', 'Contract PDF downloaded.'));
    } catch {
      toast.error(t('PDF oluşturulamadı.', 'Could not generate PDF.'));
    }
  };

  return (
    <div className="container mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {t('Taşıma Sözleşmeleri', 'Freight Contracts')}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t(
            'Kabul edilen teklifler için oluşturulan sözleşmeleri inceleyin, dijital onaylayın ve PDF olarak indirin.',
            'Review generated contracts for accepted bids, sign digitally, and download as PDF.'
          )}
        </p>
      </div>

      {isLoading ? (
        <div className="text-sm text-muted-foreground">{t('Yükleniyor...', 'Loading...')}</div>
      ) : contracts.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            {t('Henüz sözleşmeniz bulunmuyor.', 'You do not have any contracts yet.')}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {contracts.map((c) => {
            const isCustomer = dbUser?.id === c.customerId;
            const isCarrier = dbUser?.id === c.carrierId;
            const alreadyApproved =
              (isCustomer && !!c.customerApprovedAt) ||
              (isCarrier && !!c.carrierApprovedAt);

            return (
              <Card key={c.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      {c.fullySignedAt
                        ? t('İmzalandı', 'Signed')
                        : t('Onay Bekliyor', 'Pending Approval')}
                    </span>
                    <span className="font-semibold tabular-nums">
                      {c.price.toLocaleString(numLocale)} TL
                    </span>
                  </div>
                  <CardTitle className="text-base">{c.loadTitle}</CardTitle>
                  {(c.requestCode || c.tripCode) && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                      {c.requestCode && (
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono font-medium text-foreground">
                          {t('Talep ID', 'Request ID')}: {c.requestCode}
                        </span>
                      )}
                      {c.tripCode && (
                        <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono font-semibold text-primary">
                          Trip_ID: {c.tripCode}
                        </span>
                      )}
                    </div>
                  )}
                  {(c.driverName || c.vehiclePlate) && (
                    <div className="text-xs text-muted-foreground">
                      {c.driverName && (
                        <span>
                          {t('Sürücü', 'Driver')}:{' '}
                          <span className="font-medium text-foreground">{c.driverName}</span>
                        </span>
                      )}
                      {c.driverName && c.vehiclePlate ? ' · ' : ''}
                      {c.vehiclePlate && (
                        <span>
                          {t('Plaka', 'Plate')}:{' '}
                          <span className="font-mono font-medium text-foreground">
                            {c.vehiclePlate}
                          </span>
                        </span>
                      )}
                    </div>
                  )}
                </CardHeader>
                <CardContent className="space-y-4">
                  <pre className="whitespace-pre-wrap rounded-lg border bg-muted/30 p-3 text-xs font-sans">
                    {c.content}
                  </pre>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      {t('Müşteri', 'Customer')}:{' '}
                      {c.customerApprovedAt ? t('Onaylı', 'Approved') : t('Bekliyor', 'Pending')} ·{' '}
                      {t('Taşıyıcı', 'Carrier')}:{' '}
                      {c.carrierApprovedAt ? t('Onaylı', 'Approved') : t('Bekliyor', 'Pending')}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleDownloadPdf(c)}
                      >
                        <Download className="h-3.5 w-3.5" /> {t('PDF İndir', 'Download PDF')}
                      </Button>
                      {c.fullySignedAt ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                          <CheckCircle2 className="h-4 w-4" /> {t('Tamamlandı', 'Completed')}
                        </span>
                      ) : !alreadyApproved && (isCustomer || isCarrier) ? (
                        <Button size="sm" onClick={() => handleSign(c.id)}>
                          <FileSignature className="h-3.5 w-3.5" />{' '}
                          {t('Onayla ve İmzala', 'Approve & Sign')}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
