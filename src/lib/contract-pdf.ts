import { jsPDF } from 'jspdf';
import {
  computeContractSha256,
  formatTurkishDateTime,
  sanitizeContractHtml,
  type ContractPartyDetails,
  type DigitalApprovalStamp,
} from '@/lib/service-contract';
import {
  formatIbanSpaced,
  getPaymentBadgeLabel,
  getPaymentTermShortLabel,
  normalizeLoadPaymentMethod,
  normalizeLoadPaymentTerm,
} from '@/lib/payment-terms';

import { formatCurrencyPdf, normalizeCurrency, type AppCurrency } from '@/lib/currency';
import { formatExchangeRateTr } from '@/lib/exchange-rates';

export interface ContractPdfInput {
  contractId: string;
  requestCode: string;
  tripCode?: string | null;
  loadTitle: string;
  price: number;
  currency?: AppCurrency;
  templateVersion?: number;
  contentHtml?: string | null;
  contentText: string;
  partyDetails?: Partial<ContractPartyDetails> | null;
  customerStamp?: DigitalApprovalStamp | null;
  carrierStamp?: DigitalApprovalStamp | null;
  fullySignedAt?: string | null;
  documentHash?: string | null;
}

export interface GeneratedContractPdf {
  blob: Blob;
  blobUrl: string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
}

interface ParsedPdfBlock {
  kind: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'hr';
  text: string;
  indent?: number;
}

let cachedFontsPromise: Promise<{ regular: string; bold: string } | null> | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(chunk));
  }
  return btoa(binary);
}

/**
 * Türkçe karakterleri (ğ, Ğ, ü, Ü, ş, Ş, ı, İ, ö, Ö, ç, Ç) tam destekleyen
 * LiberationSans TrueType fontlarını yükler ve bellekte önbelleğe alır.
 */
async function loadTurkishFonts(): Promise<{ regular: string; bold: string } | null> {
  if (!cachedFontsPromise) {
    cachedFontsPromise = (async () => {
      try {
        const [regRes, boldRes] = await Promise.all([
          fetch('/fonts/LiberationSans-Regular.ttf'),
          fetch('/fonts/LiberationSans-Bold.ttf'),
        ]);
        if (!regRes.ok || !boldRes.ok) return null;
        const [regBuf, boldBuf] = await Promise.all([regRes.arrayBuffer(), boldRes.arrayBuffer()]);
        return {
          regular: arrayBufferToBase64(regBuf),
          bold: arrayBufferToBase64(boldBuf),
        };
      } catch {
        return null;
      }
    })();
  }
  return cachedFontsPromise;
}

function parseContractBlocks(contentHtml?: string | null, fallbackText?: string): ParsedPdfBlock[] {
  const blocks: ParsedPdfBlock[] = [];

  if (contentHtml && typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    const clean = sanitizeContractHtml(contentHtml);
    const doc = new DOMParser().parseFromString(clean, 'text/html');

    const walk = (el: Element, listDepth = 0) => {
      const tag = el.tagName.toUpperCase();
      if (tag === 'H1') {
        const txt = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (txt) blocks.push({ kind: 'h1', text: txt });
        return;
      }
      if (tag === 'H2') {
        const txt = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (txt) blocks.push({ kind: 'h2', text: txt });
        return;
      }
      if (tag === 'H3' || tag === 'H4') {
        const txt = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (txt) blocks.push({ kind: 'h3', text: txt });
        return;
      }
      if (tag === 'HR') {
        blocks.push({ kind: 'hr', text: '' });
        return;
      }
      if (tag === 'P' || tag === 'DIV') {
        const txt = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (txt) blocks.push({ kind: 'p', text: txt });
        return;
      }
      if (tag === 'UL' || tag === 'OL') {
        const ordered = tag === 'OL';
        let num = 1;
        for (const child of Array.from(el.children)) {
          if (child.tagName.toUpperCase() === 'LI') {
            const nested = Array.from(child.children).filter((c) => {
              const t = c.tagName.toUpperCase();
              return t === 'UL' || t === 'OL';
            });
            const clone = child.cloneNode(true) as HTMLElement;
            clone.querySelectorAll('ul, ol').forEach((n) => n.remove());
            const direct = (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
            if (direct) {
              const prefix = ordered ? `${num}. ` : listDepth === 0 ? '• ' : '– ';
              blocks.push({ kind: 'li', text: `${prefix}${direct}`, indent: listDepth * 14 });
            }
            nested.forEach((nl) => walk(nl, listDepth + 1));
            num += 1;
          }
        }
        return;
      }
      Array.from(el.children).forEach((child) => walk(child, listDepth));
    };

    Array.from(doc.body.children).forEach((child) => walk(child, 0));
  }

  if (blocks.length === 0 && fallbackText) {
    const rawLines = fallbackText.split('\n');
    for (const line of rawLines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/^[0-9]+\.\s+[A-ZÇĞİÖŞÜ\s]{4,}$/.test(trimmed)) {
        blocks.push({ kind: 'h2', text: trimmed });
      } else if (trimmed.startsWith('•') || trimmed.startsWith('- ')) {
        blocks.push({ kind: 'li', text: trimmed, indent: 6 });
      } else {
        blocks.push({ kind: 'p', text: trimmed });
      }
    }
  }

  return blocks;
}

/**
 * Tam Türkçe karakter destekli (UTF-8 LiberationSans) resmi Hizmet Sözleşmesi PDF belgesi üretir.
 */
export async function generateContractPdf(input: ContractPdfInput): Promise<GeneratedContractPdf> {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  const fonts = await loadTurkishFonts();
  const fontFamily = fonts ? 'LiberationSans' : 'helvetica';

  if (fonts) {
    doc.addFileToVFS('LiberationSans-Regular.ttf', fonts.regular);
    doc.addFont('LiberationSans-Regular.ttf', 'LiberationSans', 'normal');
    doc.addFileToVFS('LiberationSans-Bold.ttf', fonts.bold);
    doc.addFont('LiberationSans-Bold.ttf', 'LiberationSans', 'bold');
  }

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 46;
  const maxWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 54;
  let cursorY = 48;

  const ensureSpace = (neededHeight: number) => {
    if (cursorY + neededHeight > bottomLimit) {
      doc.addPage();
      cursorY = 50;
    }
  };

  // Üst Başlık Bandı
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 72, 'F');

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text('LOJİSTİK VE TAŞIMA HİZMET SÖZLEŞMESİ', marginX, 32);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  const metaLine = [
    `Sözleşme No: ${input.contractId}`,
    `Talep ID: ${input.requestCode}`,
    input.tripCode ? `Sefer ID: ${input.tripCode}` : null,
    `Şablon Sürümü: v${input.templateVersion ?? 1}`,
  ]
    .filter(Boolean)
    .join('   |   ');
  doc.text(metaLine, marginX, 52);

  cursorY = 92;

  // İhale & Taraflar Özet Kutusu
  const d = input.partyDetails ?? {};
  const resolvedPayMethod = normalizeLoadPaymentMethod(d.paymentMethod);
  const resolvedPayTerm = normalizeLoadPaymentTerm(d.paymentTerm, resolvedPayMethod);
  const paymentSummaryText =
    d.paymentSummaryLabel || getPaymentBadgeLabel(resolvedPayMethod, resolvedPayTerm, 'tr');
  const paymentTermText =
    d.paymentTermLabel || getPaymentTermShortLabel(resolvedPayMethod, resolvedPayTerm, 'tr');
  const resolvedCurrency = normalizeCurrency(input.currency ?? d.currency, 'TRY');
  const resolvedTargetCurrency = normalizeCurrency(d.targetCurrency ?? resolvedCurrency, resolvedCurrency);
  const hasCrossCurrency =
    resolvedCurrency !== resolvedTargetCurrency &&
    typeof d.exchangeRate === 'number' &&
    d.exchangeRate > 1 &&
    typeof d.convertedPrice === 'number' &&
    d.convertedPrice > 0;
  const hasBankTransferDetails = resolvedPayMethod === 'BANK_TRANSFER';
  const summaryBoxHeight = 110 + (hasBankTransferDetails ? 14 : 0) + (hasCrossCurrency ? 14 : 0);

  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(marginX, cursorY, maxWidth, summaryBoxHeight, 4, 4, 'FD');

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('SÖZLEŞME VE İHALE ÖZETİ', marginX + 12, cursorY + 16);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);

  const leftColX = marginX + 12;
  const rightColX = marginX + maxWidth / 2 + 8;

  const trimCol = (val: string, limit = 44) =>
    val.length > limit ? `${val.slice(0, limit - 1)}…` : val;

  doc.text(`Müşteri: ${trimCol(d.customerTitle || '-')}`, leftColX, cursorY + 32);
  doc.text(`Vergi/TCKN: ${trimCol(d.customerTaxId || '-')}`, leftColX, cursorY + 46);
  doc.text(`Yükleme: ${trimCol(d.pickupAddress || '-')}`, leftColX, cursorY + 60);
  doc.text(`Yük Cinsi / Ağırlık: ${trimCol(`${d.cargoType || '-'} · ${d.weightKg || '-'}`)}`, leftColX, cursorY + 74);

  doc.text(`Taşıyıcı: ${trimCol(d.carrierTitle || '-')}`, rightColX, cursorY + 32);
  doc.text(`Plaka / Vergi: ${trimCol(`${d.carrierPlate || '-'} · ${d.carrierTaxId || '-'}`)}`, rightColX, cursorY + 46);
  doc.text(`Boşaltma: ${trimCol(d.deliveryAddress || '-')}`, rightColX, cursorY + 60);
  doc.setFont(fontFamily, 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Kabul Edilen Tutar: ${trimCol(d.agreedPrice || formatCurrencyPdf(input.price, resolvedCurrency), 36)}`,
    rightColX,
    cursorY + 74
  );

  // Ödeme Şekli & Vade Satırı
  doc.setDrawColor(226, 232, 240);
  doc.line(leftColX, cursorY + 83, pageWidth - marginX - 12, cursorY + 83);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 58, 138);
  let extraLineY = cursorY + 97;
  doc.text(
    `Ödeme Şekli & Vade: ${trimCol(`${paymentSummaryText} (${paymentTermText})`, 78)}`,
    leftColX,
    extraLineY
  );

  if (hasCrossCurrency) {
    extraLineY += 14;
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    const fxLine = `Çapraz Döviz Kuru: 1 EUR = ${formatExchangeRateTr(d.exchangeRate!)} TRY · Karşılık: ${formatCurrencyPdf(
      d.convertedPrice!,
      resolvedTargetCurrency
    )}`;
    doc.text(trimCol(fxLine, 96), leftColX, extraLineY);
  }

  if (hasBankTransferDetails) {
    extraLineY += 14;
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    const bankLine = `Taşıyıcı Hesabı: ${d.carrierBankAccountHolder || d.carrierTitle || '-'} · ${d.carrierBankName || '-'} · ${formatIbanSpaced(d.carrierIban)}`;
    doc.text(trimCol(bankLine, 96), leftColX, extraLineY);
  }

  cursorY += summaryBoxHeight + 16;

  // Sözleşme Hükümleri (Zengin Metin Blokları)
  const blocks = parseContractBlocks(input.contentHtml, input.contentText);

  for (const block of blocks) {
    if (block.kind === 'hr') {
      ensureSpace(14);
      doc.setDrawColor(203, 213, 225);
      doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
      cursorY += 12;
      continue;
    }

    if (block.kind === 'h1') {
      ensureSpace(26);
      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(12);
      doc.setTextColor(15, 23, 42);
      const wrapped = doc.splitTextToSize(block.text, maxWidth);
      doc.text(wrapped, marginX, cursorY);
      cursorY += wrapped.length * 16 + 6;
      continue;
    }

    if (block.kind === 'h2') {
      ensureSpace(24);
      cursorY += 4;
      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      const wrapped = doc.splitTextToSize(block.text, maxWidth);
      doc.text(wrapped, marginX, cursorY);
      cursorY += wrapped.length * 14 + 4;
      continue;
    }

    if (block.kind === 'h3') {
      ensureSpace(20);
      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 41, 59);
      const wrapped = doc.splitTextToSize(block.text, maxWidth);
      doc.text(wrapped, marginX, cursorY);
      cursorY += wrapped.length * 13 + 3;
      continue;
    }

    const indent = block.kind === 'li' ? (block.indent ?? 0) + 10 : 0;
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    const wrapped = doc.splitTextToSize(block.text, maxWidth - indent);
    const lineHeight = 13;
    for (const line of wrapped) {
      ensureSpace(lineHeight + 2);
      doc.text(line, marginX + indent, cursorY);
      cursorY += lineHeight;
    }
    cursorY += block.kind === 'li' ? 3 : 6;
  }

  // Çift Taraflı Dijital Onay ve Zaman Damgası İmza Bloğu
  const verificationSource = [
    input.contractId,
    input.requestCode,
    input.contentText,
    input.customerStamp?.approvedAt ?? '',
    input.carrierStamp?.approvedAt ?? '',
  ].join('|');
  const sha256 = input.documentHash || (await computeContractSha256(verificationSource));

  ensureSpace(168);
  cursorY += 10;

  doc.setDrawColor(15, 23, 42);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(marginX, cursorY, maxWidth, 146, 5, 5, 'FD');

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('ÇİFT TARAFLI DİJİTAL ONAY VE ZAMAN DAMGASI İMZA BLOĞU', marginX + 12, cursorY + 18);

  const isFinalized = Boolean(input.fullySignedAt || (input.customerStamp && input.carrierStamp));
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(8.5);
  if (isFinalized) {
    doc.setTextColor(21, 128, 61);
    doc.text(
      `DURUM: KESİNLEŞTİ — ${formatTurkishDateTime(input.fullySignedAt ?? input.carrierStamp?.approvedAt ?? input.customerStamp?.approvedAt)}`,
      marginX + 12,
      cursorY + 32
    );
  } else {
    doc.setTextColor(180, 83, 9);
    doc.text('DURUM: KARŞI TARAFIN DİJİTAL ONAYI BEKLENİYOR (TASLAK)', marginX + 12, cursorY + 32);
  }

  const boxWidth = (maxWidth - 36) / 2;
  const sigTopY = cursorY + 42;

  const drawPartyBox = (
    x: number,
    title: string,
    stamp: DigitalApprovalStamp | null | undefined,
    fallbackName: string
  ) => {
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, sigTopY, boxWidth, 74, 3, 3, 'FD');

    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(title, x + 8, sigTopY + 14);

    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(`Taraf: ${trimCol(stamp?.partyName || fallbackName, 34)}`, x + 8, sigTopY + 28);

    if (stamp) {
      doc.setTextColor(21, 128, 61);
      doc.setFont(fontFamily, 'bold');
      doc.text('✓ Okudum, onaylıyorum (Dijital Onaylı)', x + 8, sigTopY + 41);
      doc.setFont(fontFamily, 'normal');
      doc.setTextColor(51, 65, 85);
      doc.text(`Tarih/Saat: ${formatTurkishDateTime(stamp.approvedAt)}`, x + 8, sigTopY + 53);
      doc.text(
        `Kullanıcı ID / IP: ${trimCol(`${stamp.userId.slice(0, 12)} · ${stamp.ipAddress}`, 34)}`,
        x + 8,
        sigTopY + 65
      );
    } else {
      doc.setTextColor(180, 83, 9);
      doc.text('Henüz dijital onay verilmedi', x + 8, sigTopY + 46);
    }
  };

  drawPartyBox(
    marginX + 12,
    'MÜŞTERİ (YÜK SAHİBİ / TAŞITAN)',
    input.customerStamp,
    d.customerTitle || 'Müşteri'
  );
  drawPartyBox(
    marginX + 24 + boxWidth,
    'TAŞIYICI (LOJİSTİK FİRMASI / SÜRÜCÜ)',
    input.carrierStamp,
    d.carrierTitle || 'Taşıyıcı'
  );

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Dijital Doğrulama Kodu (SHA-256): ${sha256.slice(0, 48)}   |   HMK m. 193 Uyarınca Elektronik Kayıt`,
    marginX + 12,
    cursorY + 134
  );

  // Altbilgi: Sayfa numaraları
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Yük Deposu · Dijital Hizmet Sözleşmesi (${input.requestCode})`,
      marginX,
      pageHeight - 24
    );
    doc.text(`Sayfa ${i} / ${totalPages}`, pageWidth - marginX, pageHeight - 24, {
      align: 'right',
    });
  }

  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);
  const safeCode = (input.requestCode || input.contractId).replace(/[^a-zA-Z0-9_-]/g, '');
  const fileName = `Hizmet_Sozlesmesi_${safeCode}.pdf`;

  return {
    blob,
    blobUrl,
    fileName,
    sizeBytes: blob.size,
    sha256,
  };
}

export async function downloadContractPdf(input: ContractPdfInput): Promise<GeneratedContractPdf> {
  const generated = await generateContractPdf(input);
  const a = document.createElement('a');
  a.href = generated.blobUrl;
  a.download = generated.fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(generated.blobUrl), 15000);
  return generated;
}
