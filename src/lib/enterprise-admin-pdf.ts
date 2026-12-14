/**
 * Süper Yönetici Paneli Resmi Türkçe PDF Belge Üreticisi
 * - İptal ve Cayma Bedeli Şerhli Sözleşme PDF'i ("YÖNETİCİ KARARIYLA İPTAL EDİLMİŞTİR")
 * - Fiyat & Sözleşme Revizyonu Ek Protokol PDF'i
 * - Muhasebe Cari Hesap Ekstresi & KDV/Tevkifat Raporu PDF'i
 *
 * Türkçe karakterler (ğ, Ğ, ü, Ü, ş, Ş, ı, İ, ö, Ö, ç, Ç) gömülü LiberationSans TrueType fontlarıyla yerel olarak işlenir.
 */

import { jsPDF } from 'jspdf';
import {
  formatTrMoney,
  type CarrierPayoutRecord,
  type DisputeCase,
} from '@/lib/enterprise-admin-store';
import { formatTurkishDateTime } from '@/lib/service-contract';

let fontCache: { regular: string; bold: string } | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function ensureTurkishFonts(doc: jsPDF): Promise<string> {
  try {
    if (!fontCache) {
      const [regRes, boldRes] = await Promise.all([
        fetch('/fonts/LiberationSans-Regular.ttf'),
        fetch('/fonts/LiberationSans-Bold.ttf'),
      ]);
      if (regRes.ok && boldRes.ok) {
        const [regBuf, boldBuf] = await Promise.all([
          regRes.arrayBuffer(),
          boldRes.arrayBuffer(),
        ]);
        fontCache = {
          regular: arrayBufferToBase64(regBuf),
          bold: arrayBufferToBase64(boldBuf),
        };
      }
    }
    if (fontCache) {
      doc.addFileToVFS('LiberationSans-Regular.ttf', fontCache.regular);
      doc.addFont('LiberationSans-Regular.ttf', 'LiberationSans', 'normal');
      doc.addFileToVFS('LiberationSans-Bold.ttf', fontCache.bold);
      doc.addFont('LiberationSans-Bold.ttf', 'LiberationSans', 'bold');
      return 'LiberationSans';
    }
  } catch {
    // fallback
  }
  return 'helvetica';
}

export async function downloadDisputeCancellationPdf(params: {
  dispute: DisputeCase;
  adminName: string;
  ipAddress: string;
}): Promise<string> {
  const { dispute, adminName, ipAddress } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const font = await ensureTurkishFonts(doc);
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 44;
  const maxW = pageW - margin * 2;

  // Header Banner
  doc.setFillColor(153, 27, 27);
  doc.rect(0, 0, pageW, 74, 'F');
  doc.setFont(font, 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text('YÜK DEPOSU · YÖNETİCİ KARARIYLA İPTAL ŞERHİ', margin, 32);
  doc.setFont(font, 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `Uyuşmazlık Dosya No: ${dispute.caseNo}  |  Talep ID: ${dispute.requestCode}  |  Sözleşme Sürümü: ${dispute.contractVersionAtSigning}`,
    margin,
    52
  );

  // Red cancellation stamp box
  let y = 98;
  doc.setDrawColor(185, 28, 28);
  doc.setFillColor(254, 242, 242);
  doc.roundedRect(margin, y, maxW, 44, 5, 5, 'FD');
  doc.setFont(font, 'bold');
  doc.setFontSize(13);
  doc.setTextColor(185, 28, 28);
  doc.text('YÖNETİCİ KARARIYLA İPTAL EDİLMİŞTİR', pageW / 2, y + 27, { align: 'center' });
  y += 64;

  const writeRow = (label: string, value: string) => {
    doc.setFont(font, 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(55, 65, 81);
    doc.text(`${label}:`, margin, y);
    doc.setFont(font, 'normal');
    doc.setTextColor(17, 24, 39);
    const wrapped = doc.splitTextToSize(value, maxW - 155);
    doc.text(wrapped, margin + 155, y);
    y += Math.max(18, wrapped.length * 14 + 4);
  };

  writeRow('İhale Başlığı', dispute.loadTitle);
  writeRow('Güzergâh', dispute.route);
  writeRow('Müşteri (Yük Sahibi)', dispute.customerName);
  writeRow('Taşıyıcı / Araç Plakası', `${dispute.carrierName} (${dispute.carrierPlate})`);
  writeRow('İlk İhale Tutarı', formatTrMoney(dispute.agreedPrice));
  writeRow(
    'Kusurlu Taraf',
    dispute.faultyParty === 'tasiyici'
      ? `Taşıyıcı (${dispute.carrierName})`
      : dispute.faultyParty === 'musteri'
      ? `Müşteri (${dispute.customerName})`
      : 'Karşılıklı / Cezasız İptal'
  );
  writeRow(
    'Uygulanan Cayma Bedeli',
    dispute.appliedPenaltyAmount
      ? `${formatTrMoney(dispute.appliedPenaltyAmount)} (%${dispute.penaltyRatePercent} oranında kesilip mağdur tarafa aktarıldı)`
      : `${formatTrMoney(0)} (Cayma bedeli uygulanmadı)`
  );
  writeRow('Karar Gerekçesi', dispute.resolutionNote || dispute.summary);
  writeRow('Karar Tarihi / Saati', formatTurkishDateTime(dispute.resolvedAt || new Date().toISOString()));
  writeRow('Onaylayan Yetkili', `${adminName} · IP: ${ipAddress}`);

  y += 20;
  doc.setDrawColor(209, 213, 219);
  doc.line(margin, y, pageW - margin, y);
  y += 18;
  doc.setFont(font, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(107, 114, 128);
  const foot = doc.splitTextToSize(
    'İşbu iptal şerhi belgesi, YÜK DEPOSU Kurumsal Süper Yönetici Uyuşmazlık Çözüm Merkezi tarafından dijital zaman damgasıyla üretilmiş olup değiştirilemez denetim günlüğüne işlenmiştir.',
    maxW
  );
  doc.text(foot, margin, y);

  const fileName = `Iptal_Serhi_${dispute.caseNo}.pdf`;
  doc.save(fileName);
  return fileName;
}

export async function downloadPriceRevisionProtocolPdf(params: {
  dispute: DisputeCase;
  reason: string;
  adminName: string;
  ipAddress: string;
}): Promise<string> {
  const { dispute, reason, adminName, ipAddress } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const font = await ensureTurkishFonts(doc);
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 44;
  const maxW = pageW - margin * 2;

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 74, 'F');
  doc.setFont(font, 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text('SÖZLEŞME VE FİYAT REVİZYONU EK PROTOKOLÜ', margin, 32);
  doc.setFont(font, 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `Dosya No: ${dispute.caseNo}  |  Talep ID: ${dispute.requestCode}  |  Ana Sözleşme: ${dispute.contractVersionAtSigning}`,
    margin,
    52
  );

  let y = 104;
  const writeRow = (label: string, value: string) => {
    doc.setFont(font, 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(55, 65, 81);
    doc.text(`${label}:`, margin, y);
    doc.setFont(font, 'normal');
    doc.setTextColor(17, 24, 39);
    const wrapped = doc.splitTextToSize(value, maxW - 165);
    doc.text(wrapped, margin + 165, y);
    y += Math.max(18, wrapped.length * 14 + 4);
  };

  const nextPrice = dispute.revisedPrice ?? dispute.agreedPrice;
  const diff = nextPrice - dispute.agreedPrice;

  writeRow('Müşteri (Yük Sahibi)', dispute.customerName);
  writeRow('Taşıyıcı / Plaka', `${dispute.carrierName} (${dispute.carrierPlate})`);
  writeRow('İhale ve Güzergâh', `${dispute.loadTitle} — ${dispute.route}`);
  writeRow('Önceki Sözleşme Tutarı', formatTrMoney(dispute.agreedPrice));
  writeRow('Revize Edilen Yeni Tutar', `${formatTrMoney(nextPrice)} (Fark: ${diff >= 0 ? '+' : ''}${formatTrMoney(diff)})`);
  writeRow('Revizyon Gerekçesi', reason);
  writeRow('Taraf Mutabakatı', 'Müşteri ve Taşıyıcı dijital mutabakatı yönetici tarafından doğrulandı.');
  writeRow('Onaylayan Yönetici', `${adminName} · IP: ${ipAddress}`);
  writeRow('Düzenlenme Zaman Damgası', formatTurkishDateTime(new Date().toISOString()));

  y += 16;
  doc.setDrawColor(22, 163, 74);
  doc.setFillColor(240, 253, 244);
  doc.roundedRect(margin, y, maxW, 56, 5, 5, 'FD');
  doc.setFont(font, 'bold');
  doc.setFontSize(10);
  doc.setTextColor(21, 128, 61);
  doc.text('EK PROTOKOL HÜKMÜ', margin + 12, y + 20);
  doc.setFont(font, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(20, 83, 45);
  const clause = doc.splitTextToSize(
    `İşbu ek protokol, ${dispute.requestCode} numaralı ihalenin ana hizmet sözleşmesinin ayrılmaz bir parçasıdır. Emanet (Escrow) hak ediş tutarı ${formatTrMoney(nextPrice)} üzerinden güncellenmiştir.`,
    maxW - 24
  );
  doc.text(clause, margin + 12, y + 36);

  const fileName = `Ek_Protokol_Revizyon_${dispute.requestCode}.pdf`;
  doc.save(fileName);
  return fileName;
}

export async function downloadFinanceStatementPdf(params: {
  payouts: CarrierPayoutRecord[];
  actorName: string;
}): Promise<string> {
  const { payouts, actorName } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const font = await ensureTurkishFonts(doc);
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 40;

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 68, 'F');
  doc.setFont(font, 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(255, 255, 255);
  doc.text('YÜK DEPOSU · CARİ HESAP EKSTRESİ VE KDV / TEVKİFAT RAPORU', margin, 30);
  doc.setFont(font, 'normal');
  doc.setFontSize(9);
  doc.text(
    `Hazırlayan: ${actorName}  |  Tarih: ${formatTurkishDateTime(new Date().toISOString())}`,
    margin,
    49
  );

  let y = 92;
  const totalGross = payouts.reduce((s, p) => s + p.grossAmount, 0);
  const totalComm = payouts.reduce((s, p) => s + p.commissionAmount, 0);
  const totalVat = payouts.reduce((s, p) => s + p.vatAmount, 0);
  const totalWithholding = payouts.reduce((s, p) => s + p.withholdingAmount, 0);
  const totalNet = payouts.reduce((s, p) => s + p.netPayable, 0);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, pageW - margin * 2, 54, 4, 4, 'FD');
  doc.setFont(font, 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(`Toplam Brüt Hacim (GMV): ${formatTrMoney(totalGross)}`, margin + 12, y + 20);
  doc.text(`Net Platform Komisyonu: ${formatTrMoney(totalComm)}`, margin + 250, y + 20);
  doc.text(`Toplam KDV (%20): ${formatTrMoney(totalVat)}`, margin + 12, y + 40);
  doc.text(`KDV Tevkifat (2/10): ${formatTrMoney(totalWithholding)}   |   Net Hak Ediş: ${formatTrMoney(totalNet)}`, margin + 190, y + 40);
  y += 74;

  // Table header
  doc.setFont(font, 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Talep ID', margin, y);
  doc.text('Taşıyıcı', margin + 72, y);
  doc.text('Brüt', margin + 220, y);
  doc.text('Komisyon', margin + 280, y);
  doc.text('KDV / Tevk.', margin + 345, y);
  doc.text('Net Hak Ediş', margin + 425, y);
  doc.text('Durum', margin + 492, y);
  y += 6;
  doc.line(margin, y, pageW - margin, y);
  y += 14;

  doc.setFont(font, 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(17, 24, 39);

  for (const p of payouts) {
    if (y > 760) {
      doc.addPage();
      y = 50;
    }
    const statusLabel =
      p.status === 'odendi'
        ? 'Ödendi'
        : p.status === 'onaylandi'
        ? 'Onaylı'
        : p.status === 'itiraz_kilitli'
        ? 'Kilitli'
        : 'Emanette';
    doc.text(p.requestCode, margin, y);
    doc.text(p.carrierName.slice(0, 26), margin + 72, y);
    doc.text(formatTrMoney(p.grossAmount), margin + 220, y);
    doc.text(`${formatTrMoney(p.commissionAmount)} (%${p.commissionRate})`, margin + 280, y);
    doc.text(`${formatTrMoney(p.vatAmount)} / ${formatTrMoney(p.withholdingAmount)}`, margin + 345, y);
    doc.text(formatTrMoney(p.netPayable), margin + 425, y);
    doc.text(statusLabel, margin + 492, y);
    y += 18;
  }

  const fileName = `Cari_Hesap_KDV_Tevkifat_Raporu_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(fileName);
  return fileName;
}
