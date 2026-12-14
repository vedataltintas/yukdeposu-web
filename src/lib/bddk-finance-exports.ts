/**
 * BDDK 6493 Muhasebe ve Finans Modülü — 40 Günlük Banka Mutabakatı Dışa Aktarım Motoru
 * Desteklenen Formatlar:
 *  - Excel (.xlsx) — Harici güvensiz paket gerektirmeyen saf OOXML (ZIP/UTF-8) üretici
 *  - CSV (.csv) — Excel Türkçe uyumlu UTF-8 BOM + noktalı virgül ayracı
 *  - PDF (.pdf) — Yatay A4, gömülü LiberationSans Türkçe TrueType fontlu resmi mutabakat raporu
 */

import { jsPDF } from 'jspdf';
import {
  round2,
  type CommissionInvoiceRecord,
  type ReconciliationLedgerEntry,
} from '@/lib/bddk-finance-store';
import {
  formatCurrencyPdf,
  getActiveCurrency,
  getCurrencyTextCode,
} from '@/lib/currency';

let pdfFontCache: { regular: string; bold: string } | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function ensureTurkishPdfFonts(doc: jsPDF): Promise<string> {
  try {
    if (!pdfFontCache) {
      const [regRes, boldRes] = await Promise.all([
        fetch('/fonts/LiberationSans-Regular.ttf'),
        fetch('/fonts/LiberationSans-Bold.ttf'),
      ]);
      if (regRes.ok && boldRes.ok) {
        const [regBuf, boldBuf] = await Promise.all([
          regRes.arrayBuffer(),
          boldRes.arrayBuffer(),
        ]);
        pdfFontCache = {
          regular: arrayBufferToBase64(regBuf),
          bold: arrayBufferToBase64(boldBuf),
        };
      }
    }
    if (pdfFontCache) {
      doc.addFileToVFS('LiberationSans-Regular.ttf', pdfFontCache.regular);
      doc.addFont('LiberationSans-Regular.ttf', 'LiberationSans', 'normal');
      doc.addFileToVFS('LiberationSans-Bold.ttf', pdfFontCache.bold);
      doc.addFont('LiberationSans-Bold.ttf', 'LiberationSans', 'bold');
      return 'LiberationSans';
    }
  } catch {
    // fallback
  }
  return 'helvetica';
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function statusLabelTr(status: ReconciliationLedgerEntry['mutabakatDurumu']): string {
  switch (status) {
    case 'mutabik':
      return 'Mutabık';
    case 'mutabakat_bekliyor':
      return 'Mutabakat Bekliyor';
    case 'mutabakat_farki':
      return 'MUTABAKAT FARKI';
    case 'ters_kayit':
      return 'Ters Kayıt (Düzeltme)';
  }
}

function payoutLabelTr(status: ReconciliationLedgerEntry['tasiyiciOdemeDurumu']): string {
  switch (status) {
    case 'emanette_bekliyor':
      return 'Emanette (Teslimat Bekliyor)';
    case 'odeme_bekliyor':
      return 'Ödeme Bekliyor';
    case 'odendi':
      return 'Ödendi';
    case 'ters_kayit':
      return 'Ters Kayıt';
  }
}

function methodLabelTr(entry: ReconciliationLedgerEntry): string {
  if (entry.odemeYontemi === 'kredi_karti') {
    return `Kredi Kartı (${entry.odemeSaglayici.toUpperCase()})`;
  }
  return 'Banka Havalesi / EFT';
}

function sanitizeSpreadsheetText(raw: string): string {
  const text = String(raw ?? '').replace(/\r?\n/g, ' ').trim();
  if (/^[=+\-@]/.test(text)) {
    return `'${text}`;
  }
  return text;
}

function csvEscape(value: string | number): string {
  const str = typeof value === 'number' ? value.toFixed(2).replace('.', ',') : sanitizeSpreadsheetText(value);
  return `"${str.replace(/"/g, '""')}"`;
}

// ---------- 1. CSV DIŞA AKTARIM (UTF-8 BOM, Türkçe Excel uyumlu) ----------
export function exportReconciliationCsv(
  entries: ReconciliationLedgerEntry[],
  dateRangeLabel: string
): string {
  const unitCode = getCurrencyTextCode();
  const headers = [
    'Kayıt No',
    'İşlem Tarihi',
    'Saat',
    'İhale Kodu',
    'Güzergâh',
    'Müşteri Unvanı',
    'Taşıyıcı Unvanı',
    'Taşıyıcı IBAN',
    'Ödeme Yöntemi',
    `Sistem Tutarı (${unitCode})`,
    `Banka Ekstre Tutarı (${unitCode})`,
    `Mutabakat Farkı (${unitCode})`,
    `Taşıyıcı Hak Ediş %95 (${unitCode})`,
    `Platform Komisyonu %5 (${unitCode})`,
    'Mutabakat Durumu',
    'Taşıyıcı Ödeme Durumu',
    'Havale / Dekont Ref',
    'Onaylayan',
  ];

  const rows = entries.map((e) => [
    csvEscape(e.id),
    csvEscape(e.islemTarihi),
    csvEscape(e.islemSaati),
    csvEscape(e.ihaleKodu),
    csvEscape(e.guzergah),
    csvEscape(e.musteriUnvan),
    csvEscape(e.tasiyiciUnvan),
    csvEscape(e.tasiyiciIban),
    csvEscape(methodLabelTr(e)),
    csvEscape(e.sistemTutariTry),
    e.bankaEkstreTutariTry === null ? csvEscape('Bekliyor') : csvEscape(e.bankaEkstreTutariTry),
    csvEscape(e.farkTutariTry),
    csvEscape(e.tasiyiciHakEdisTry),
    csvEscape(e.platformKomisyonTry),
    csvEscape(statusLabelTr(e.mutabakatDurumu)),
    csvEscape(payoutLabelTr(e.tasiyiciOdemeDurumu)),
    csvEscape(e.musteriDekontRef || e.havaleAciklamaKodu || e.subMerchantRef),
    csvEscape(e.mutabakatOnaylayan || '-'),
  ]);

  const bom = '\uFEFF';
  const csvContent = [
    csvEscape(`YÜK DEPOSU — 40 GÜNLÜK BANKA MUTABAKATI DEFTERİ (${dateRangeLabel})`),
    headers.map(csvEscape).join(';'),
    ...rows.map((r) => r.join(';')),
  ].join('\r\n');

  const filename = `yukdeposu_banka_mutabakati_${new Date().toISOString().slice(0, 10)}.csv`;
  triggerBlobDownload(new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' }), filename);
  return filename;
}

// ---------- 2. GERÇEK EXCEL (.xlsx) DIŞA AKTARIM (Saf OOXML + CRC32 ZIP) ----------
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createStoredZip(files: Array<{ name: string; content: string }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = encoder.encode(file.content);
    const checksum = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.length;
  const result = new Uint8Array(totalLength);
  let pos = 0;
  for (const p of [...localParts, ...centralParts, eocd]) {
    result.set(p, pos);
    pos += p.length;
  }
  return result;
}

function xmlEscape(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(colIdx: number): string {
  let n = colIdx + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function buildWorksheetXml(rows: Array<Array<string | number>>): string {
  const rowXml = rows
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1;
      const cellsXml = cells
        .map((val, cIdx) => {
          const ref = `${colLetter(cIdx)}${rowNum}`;
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}" t="n"><v>${round2(val)}</v></c>`;
          }
          const safeText = sanitizeSpreadsheetText(String(val ?? ''));
          return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(safeText)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowXml}</sheetData>
</worksheet>`;
}

export function exportReconciliationXlsx(
  entries: ReconciliationLedgerEntry[],
  invoices: CommissionInvoiceRecord[],
  dateRangeLabel: string
): string {
  const unitCode = getCurrencyTextCode();
  const ledgerRows: Array<Array<string | number>> = [
    ['YÜK DEPOSU — 40 GÜNLÜK BANKA MUTABAKATI DEFTERİ', dateRangeLabel],
    [
      'Kayıt No',
      'Tarih',
      'İhale Kodu',
      'Güzergâh',
      'Müşteri',
      'Taşıyıcı',
      'Taşıyıcı IBAN',
      'Ödeme Yöntemi',
      `Sistem Tutarı (${unitCode})`,
      `Banka Ekstresi (${unitCode})`,
      `Fark (${unitCode})`,
      `Taşıyıcı %95 (${unitCode})`,
      `Komisyon %5 (${unitCode})`,
      'Mutabakat Durumu',
      'Taşıyıcı Ödeme',
      'Referans / Dekont',
    ],
    ...entries.map((e) => [
      e.id,
      `${e.islemTarihi} ${e.islemSaati}`,
      e.ihaleKodu,
      e.guzergah,
      e.musteriUnvan,
      e.tasiyiciUnvan,
      e.tasiyiciIban,
      methodLabelTr(e),
      e.sistemTutariTry,
      e.bankaEkstreTutariTry ?? 'Bekliyor',
      e.farkTutariTry,
      e.tasiyiciHakEdisTry,
      e.platformKomisyonTry,
      statusLabelTr(e.mutabakatDurumu),
      payoutLabelTr(e.tasiyiciOdemeDurumu),
      e.musteriDekontRef || e.havaleAciklamaKodu || e.subMerchantRef,
    ]),
  ];

  const invoiceRows: Array<Array<string | number>> = [
    ['%5 PLATFORM KOMİSYON FATURALARI (KDV %20 DAHİL/HARİÇ)'],
    [
      'Kayıt No',
      'İhale Kodu',
      'Tarih',
      'Taşıyıcı Unvanı',
      'VKN / TCKN',
      `Toplam İhale (${unitCode})`,
      `Komisyon Matrahı (${unitCode})`,
      `KDV %20 (${unitCode})`,
      `Toplam %5 Komisyon (${unitCode})`,
      'Durum',
      'Fatura No',
    ],
    ...invoices.map((inv) => [
      inv.id,
      inv.ihaleKodu,
      inv.islemTarihi,
      inv.tasiyiciUnvan,
      inv.tasiyiciVkn,
      inv.toplamIhaleTutariTry,
      inv.matrahTry,
      inv.kdvTutariTry,
      inv.toplamKomisyonTry,
      inv.durum === 'kesildi'
        ? 'Kesildi'
        : inv.durum === 'iptal_ters_kayit'
          ? 'Ters Kayıt İptal'
          : 'Fatura Kesilecek',
      inv.faturaNo || '-',
    ]),
  ];

  const zipBytes = createStoredZip([
    {
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`,
    },
    {
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="40 Gunluk Mutabakat" sheetId="1" r:id="rId1"/>
    <sheet name="Komisyon Faturalari" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      content: buildWorksheetXml(ledgerRows),
    },
    {
      name: 'xl/worksheets/sheet2.xml',
      content: buildWorksheetXml(invoiceRows),
    },
  ]);

  const filename = `yukdeposu_40gun_mutabakat_${new Date().toISOString().slice(0, 10)}.xlsx`;
  const copy = new Uint8Array(zipBytes.byteLength);
  copy.set(zipBytes);
  triggerBlobDownload(
    new Blob([copy.buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    filename
  );
  return filename;
}

// ---------- 3. RESMİ TÜRKÇE PDF RAPORU (Yatay A4, LiberationSans UTF-8) ----------
export async function exportReconciliationPdf(params: {
  entries: ReconciliationLedgerEntry[];
  dateRangeLabel: string;
  actorName: string;
}): Promise<string> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const fontName = await ensureTurkishPdfFonts(doc);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 32;

  const totalSystem = round2(params.entries.reduce((s, e) => s + e.sistemTutariTry, 0));
  const totalCommission = round2(params.entries.reduce((s, e) => s + e.platformKomisyonTry, 0));
  const totalCarrier = round2(params.entries.reduce((s, e) => s + e.tasiyiciHakEdisTry, 0));
  const discrepancyCount = params.entries.filter((e) => e.mutabakatDurumu === 'mutabakat_farki').length;

  // Üst Başlık Bandı
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 64, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont(fontName, 'bold');
  doc.setFontSize(14);
  doc.text('YÜK DEPOSU — BDDK 6493 MUHASEBE & 40 GÜNLÜK BANKA MUTABAKATI RAPORU', margin, 28);
  doc.setFont(fontName, 'normal');
  doc.setFontSize(9);
  doc.text(
    `Dönem: ${params.dateRangeLabel}  |  Hazırlayan: ${params.actorName}  |  Oluşturma: ${new Date().toLocaleString('tr-TR')}`,
    margin,
    47
  );

  // Özet Kartları
  const activeCurrency = getActiveCurrency();
  const fmtPdf = (v: number) => formatCurrencyPdf(v, activeCurrency);
  let y = 80;
  const kpis = [
    { label: 'Toplam İşlem Hacmi', value: fmtPdf(totalSystem) },
    { label: 'Taşıyıcı Hak Ediş (%95)', value: fmtPdf(totalCarrier) },
    { label: 'Net Komisyon Geliri (%5)', value: fmtPdf(totalCommission) },
    { label: 'Mutabakat Farkı Uyarıları', value: `${discrepancyCount} Kayıt` },
  ];
  const cardW = (pageWidth - margin * 2 - 24) / 4;
  kpis.forEach((kpi, idx) => {
    const x = margin + idx * (cardW + 8);
    doc.setFillColor(idx === 3 && discrepancyCount > 0 ? 254 : 248, idx === 3 && discrepancyCount > 0 ? 242 : 250, idx === 3 && discrepancyCount > 0 ? 242 : 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(x, y, cardW, 42, 4, 4, 'FD');
    doc.setFont(fontName, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x + 10, y + 15);
    doc.setFont(fontName, 'bold');
    doc.setFontSize(11);
    doc.setTextColor(idx === 3 && discrepancyCount > 0 ? 185 : 15, idx === 3 && discrepancyCount > 0 ? 28 : 23, idx === 3 && discrepancyCount > 0 ? 28 : 42);
    doc.text(kpi.value, x + 10, y + 32);
  });

  y += 58;

  const cols = [
    { title: 'Tarih', w: 58 },
    { title: 'İhale Kodu', w: 72 },
    { title: 'Taşıyıcı', w: 122 },
    { title: 'Ödeme Yöntemi', w: 92 },
    { title: 'Sistem Tutarı', w: 76 },
    { title: 'Banka Ekstresi', w: 76 },
    { title: 'Fark', w: 62 },
    { title: 'Taşıyıcı %95', w: 74 },
    { title: 'Komisyon %5', w: 66 },
    { title: 'Durum', w: 80 },
  ];

  const drawTableHeader = () => {
    doc.setFillColor(30, 41, 59);
    doc.rect(margin, y, pageWidth - margin * 2, 20, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont(fontName, 'bold');
    doc.setFontSize(7.5);
    let x = margin + 4;
    for (const c of cols) {
      doc.text(c.title, x, y + 13);
      x += c.w;
    }
    y += 20;
  };

  drawTableHeader();

  for (let i = 0; i < params.entries.length; i++) {
    const e = params.entries[i];
    if (y > pageHeight - 54) {
      doc.addPage();
      y = 36;
      drawTableHeader();
    }

    const isDiff = e.mutabakatDurumu === 'mutabakat_farki';
    const isRev = e.mutabakatDurumu === 'ters_kayit';
    if (isDiff) {
      doc.setFillColor(254, 226, 226);
      doc.rect(margin, y, pageWidth - margin * 2, 18, 'F');
    } else if (isRev) {
      doc.setFillColor(254, 243, 199);
      doc.rect(margin, y, pageWidth - margin * 2, 18, 'F');
    } else if (i % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, pageWidth - margin * 2, 18, 'F');
    }

    doc.setFont(fontName, isDiff ? 'bold' : 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(isDiff ? 153 : 30, isDiff ? 27 : 41, isDiff ? 27 : 59);

    const cells = [
      e.islemTarihi,
      e.ihaleKodu,
      e.tasiyiciUnvan.slice(0, 24),
      methodLabelTr(e).slice(0, 18),
      fmtPdf(e.sistemTutariTry),
      e.bankaEkstreTutariTry === null ? 'Bekliyor' : fmtPdf(e.bankaEkstreTutariTry),
      e.farkTutariTry === 0 ? fmtPdf(0) : fmtPdf(e.farkTutariTry),
      fmtPdf(e.tasiyiciHakEdisTry),
      fmtPdf(e.platformKomisyonTry),
      statusLabelTr(e.mutabakatDurumu),
    ];

    let x = margin + 4;
    cells.forEach((txt, idx) => {
      doc.text(txt, x, y + 12);
      x += cols[idx].w;
    });
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + 18, pageWidth - margin, y + 18);
    y += 18;
  }

  // Alt Denetim Notu
  doc.setFont(fontName, 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    '6493 Sayılı Kanun ve VUK gereği onaylanmış finansal kayıtlar silinemez; hatalı işlemler yalnızca Ters Kayıt (İade/Düzeltme) ile düzeltilir.',
    margin,
    pageHeight - 20
  );

  const filename = `yukdeposu_banka_mutabakati_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
  return filename;
}
