/**
 * Yük Deposu — Ödeme Şekli, Vade Seçenekleri, Kurumsal Yetki ve Hizmet Sözleşmesi Dinamik Ödeme Maddesi Motoru
 */

export type LoadPaymentMethod = 'CREDIT_CARD' | 'BANK_TRANSFER';
export type LoadPaymentTerm = 'UPFRONT' | 'ON_DELIVERY' | 'INVOICE_PLUS_15' | 'INVOICE_PLUS_30';

export const DEFERRED_PAYMENT_TERMS: ReadonlyArray<LoadPaymentTerm> = [
  'INVOICE_PLUS_15',
  'INVOICE_PLUS_30',
];

export const TURKISH_BANK_LIST = [
  'Türkiye İş Bankası',
  'Ziraat Bankası',
  'Garanti BBVA',
  'Akbank',
  'Yapı Kredi',
  'VakıfBank',
  'Halkbank',
  'QNB Finansbank',
  'DenizBank',
  'Kuveyt Türk',
  'TEB',
  'ING Türkiye',
  'Albaraka Türk',
  'Türkiye Finans',
  'Şekerbank',
  'Fibabanka',
  'Odeabank',
  'Enpara.com',
];

export function isDeferredPaymentTerm(term?: string | null): boolean {
  return term === 'INVOICE_PLUS_15' || term === 'INVOICE_PLUS_30';
}

/**
 * Legacy ('kredi_karti' | 'havale_eft') ve yeni ('CREDIT_CARD' | 'BANK_TRANSFER') değerleri normalize eder.
 */
export function normalizeLoadPaymentMethod(raw?: string | null): LoadPaymentMethod {
  const upper = String(raw ?? '').trim().toUpperCase();
  if (upper === 'BANK_TRANSFER' || upper === 'HAVALE_EFT') {
    return 'BANK_TRANSFER';
  }
  return 'CREDIT_CARD';
}

export function normalizeLoadPaymentTerm(
  rawTerm?: string | null,
  method?: LoadPaymentMethod
): LoadPaymentTerm {
  const resolvedMethod = method ?? 'CREDIT_CARD';
  if (resolvedMethod === 'CREDIT_CARD') {
    return 'UPFRONT';
  }
  const upper = String(rawTerm ?? '').trim().toUpperCase();
  if (upper === 'INVOICE_PLUS_15') return 'INVOICE_PLUS_15';
  if (upper === 'INVOICE_PLUS_30') return 'INVOICE_PLUS_30';
  return 'ON_DELIVERY';
}

export function getPaymentBadgeLabel(
  paymentMethod?: string | null,
  paymentTerm?: string | null,
  lang: 'tr' | 'en' = 'tr'
): string {
  const method = normalizeLoadPaymentMethod(paymentMethod);
  const term = normalizeLoadPaymentTerm(paymentTerm, method);

  if (lang === 'en') {
    if (method === 'CREDIT_CARD') return 'Payment: Credit Card';
    if (term === 'INVOICE_PLUS_15') return 'Bank Transfer • Invoice +15 Days (Corporate)';
    if (term === 'INVOICE_PLUS_30') return 'Bank Transfer • Invoice +30 Days (Corporate)';
    return 'Bank Transfer • On Delivery';
  }

  if (method === 'CREDIT_CARD') {
    return 'Ödeme: Kredi Kartı';
  }
  if (term === 'INVOICE_PLUS_15') {
    return 'Havale/EFT • Fatura +15 Gün (Kurumsal)';
  }
  if (term === 'INVOICE_PLUS_30') {
    return 'Havale/EFT • Fatura +30 Gün (Kurumsal)';
  }
  return 'Havale/EFT • Teslim Anında';
}

export function getPaymentTermShortLabel(
  paymentMethod?: string | null,
  paymentTerm?: string | null,
  lang: 'tr' | 'en' = 'tr'
): string {
  const method = normalizeLoadPaymentMethod(paymentMethod);
  const term = normalizeLoadPaymentTerm(paymentTerm, method);

  if (lang === 'en') {
    if (method === 'CREDIT_CARD') return 'Upfront (Credit Card)';
    if (term === 'INVOICE_PLUS_15') return 'Invoice +15 Days';
    if (term === 'INVOICE_PLUS_30') return 'Invoice +30 Days';
    return 'On Delivery (Upfront Transfer)';
  }

  if (method === 'CREDIT_CARD') return 'Peşin (Kredi Kartı)';
  if (term === 'INVOICE_PLUS_15') return 'Fatura +15 Gün';
  if (term === 'INVOICE_PLUS_30') return 'Fatura +30 Gün';
  return 'Teslim Anında';
}

export function getPaymentBadgeClasses(
  paymentMethod?: string | null,
  paymentTerm?: string | null
): string {
  const method = normalizeLoadPaymentMethod(paymentMethod);
  const term = normalizeLoadPaymentTerm(paymentTerm, method);

  if (method === 'CREDIT_CARD') {
    return 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200';
  }
  if (term === 'INVOICE_PLUS_15' || term === 'INVOICE_PLUS_30') {
    return 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200';
  }
  return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200';
}

export function getBankTransferTermClause(paymentTerm: LoadPaymentTerm): string {
  if (paymentTerm === 'INVOICE_PLUS_15') {
    return "taşıma faturasının kesilip Müşteri'ye tebliğ edilmesini takip eden 15 (on beş) takvim günü içinde";
  }
  if (paymentTerm === 'INVOICE_PLUS_30') {
    return "taşıma faturasının kesilip Müşteri'ye tebliğ edilmesini takip eden 30 (otuz) takvim günü içinde";
  }
  return 'teslimatın QR/PIN kodu ile onaylandığı gün (teslim anında) peşin olarak';
}

export function formatIbanSpaced(raw?: string | null): string {
  const clean = String(raw ?? '').replace(/\s+/g, '').toUpperCase();
  if (!clean) return 'Sistemde kayıtlı değil';
  return clean.replace(/(.{4})/g, '$1 ').trim();
}

export function validateCarrierBankProfile(bank: {
  accountHolder?: string | null;
  bankName?: string | null;
  iban?: string | null;
}): {
  valid: boolean;
  missingFields: string[];
  normalizedIban: string;
} {
  const missingFields: string[] = [];
  const holder = String(bank.accountHolder ?? '').trim();
  const bankName = String(bank.bankName ?? '').trim();
  const normalizedIban = String(bank.iban ?? '').replace(/\s+/g, '').toUpperCase();

  if (holder.length < 3) {
    missingFields.push('Hesap Sahibi Unvanı / Adı Soyadı');
  }
  if (bankName.length < 2) {
    missingFields.push('Banka Adı');
  }
  if (!/^TR\d{24}$/.test(normalizedIban)) {
    missingFields.push('Geçerli TR IBAN Numarası (26 hane)');
  }

  return {
    valid: missingFields.length === 0,
    missingFields,
    normalizedIban,
  };
}

function escapeHtmlBasic(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Hizmet Sözleşmesi "Ödeme Şekli ve Vade Hükümleri" maddesini HTML ve düz metin olarak üretir.
 */
export function buildServiceContractPaymentClause(params: {
  paymentMethod?: string | null;
  paymentTerm?: string | null;
  requestCode: string;
  carrierAccountHolder?: string | null;
  carrierBankName?: string | null;
  carrierIban?: string | null;
}): { html: string; text: string } {
  const method = normalizeLoadPaymentMethod(params.paymentMethod);
  const term = normalizeLoadPaymentTerm(params.paymentTerm, method);
  const requestCode = params.requestCode || '-';

  if (method === 'CREDIT_CARD') {
    const text =
      "ÖDEME ŞEKLİ: Müşteri (Yük Veren), işbu sözleşmeye konu taşıma bedelini Yük Deposu güvenli ödeme altyapısı üzerinden Kredi Kartı ile peşin olarak ödeyecektir. Teslimatın QR/PIN kodu ile onaylanması ve resmi e-Fatura / e-Arşiv düzenlenmesinin ardından platform hizmet bedeli (%5) düşülerek kalan net tutar Taşıyıcı'nın sistemde kayıtlı banka hesabına aktarılacaktır.";
    const html = `<p><strong>ÖDEME ŞEKLİ:</strong> Müşteri (Yük Veren), işbu sözleşmeye konu taşıma bedelini Yük Deposu güvenli ödeme altyapısı üzerinden Kredi Kartı ile peşin olarak ödeyecektir. Teslimatın QR/PIN kodu ile onaylanması ve resmi e-Fatura / e-Arşiv düzenlenmesinin ardından platform hizmet bedeli (%5) düşülerek kalan net tutar Taşıyıcı'nın sistemde kayıtlı banka hesabına aktarılacaktır.</p>`;
    return { html, text };
  }

  const termPhrase = getBankTransferTermClause(term);
  const holder = String(params.carrierAccountHolder ?? '').trim() || 'Taşıyıcı (Sistemde Kayıtlı)';
  const bankName = String(params.carrierBankName ?? '').trim() || 'Taşıyıcı Bankası';
  const ibanFormatted = formatIbanSpaced(params.carrierIban);

  const text = [
    `ÖDEME ŞEKLİ VE VADE: Müşteri (Yük Veren), işbu sözleşmeye konu resmi e-Fatura / e-Arşiv kapsamındaki taşıma bedelini, ${termPhrase} doğrudan Taşıyıcı'nın (Tek Araçlı Sürücü / Lojistik Şirketi) aşağıda belirtilen banka hesabına Bankalararası Havale / EFT yoluyla ödeyecektir.`,
    `- Hesap Sahibi / Firma Unvanı: ${holder}`,
    `- Banka Adı: ${bankName}`,
    `- IBAN: ${ibanFormatted}`,
    `- Açıklama: ${requestCode} Nolu Sefer Taşıma Bedeli`,
  ].join('\n');

  const html = `<p><strong>ÖDEME ŞEKLİ VE VADE:</strong> Müşteri (Yük Veren), işbu sözleşmeye konu resmi e-Fatura / e-Arşiv kapsamındaki taşıma bedelini, <strong>${escapeHtmlBasic(termPhrase)}</strong> doğrudan Taşıyıcı'nın (Tek Araçlı Sürücü / Lojistik Şirketi) aşağıda belirtilen banka hesabına Bankalararası Havale / EFT yoluyla ödeyecektir.</p><ul><li><strong>Hesap Sahibi / Firma Unvanı:</strong> ${escapeHtmlBasic(holder)}</li><li><strong>Banka Adı:</strong> ${escapeHtmlBasic(bankName)}</li><li><strong>IBAN:</strong> ${escapeHtmlBasic(ibanFormatted)}</li><li><strong>Açıklama:</strong> ${escapeHtmlBasic(requestCode)} Nolu Sefer Taşıma Bedeli</li></ul>`;

  return { html, text };
}
