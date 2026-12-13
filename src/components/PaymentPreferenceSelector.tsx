import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  CheckCircle2,
  CreditCard,
  Info,
  Landmark,
  Lock,
  ShieldAlert,
} from 'lucide-react';
import { toast } from 'sonner';
import { Label } from '@/components/ui/label';
import type { LoadPaymentMethod, LoadPaymentTerm } from '@/lib/payment-terms';

interface PaymentPreferenceSelectorProps {
  paymentMethod: LoadPaymentMethod;
  paymentTerm: LoadPaymentTerm;
  isCorporateVerified: boolean;
  onChange: (next: { paymentMethod: LoadPaymentMethod; paymentTerm: LoadPaymentTerm }) => void;
  showProfileLink?: boolean;
}

const CORPORATE_REQUIRED_WARNING =
  'Vadeli ilan açabilmek için profilinizden vergi levhanızı yükleyip kurumsal onay almanız gerekmektedir.';

export function PaymentPreferenceSelector({
  paymentMethod,
  paymentTerm,
  isCorporateVerified,
  onChange,
  showProfileLink = true,
}: PaymentPreferenceSelectorProps) {
  const [lockedClickNotice, setLockedClickNotice] = useState<string | null>(null);

  const handleSelectMethod = (method: LoadPaymentMethod) => {
    setLockedClickNotice(null);
    if (method === 'CREDIT_CARD') {
      onChange({ paymentMethod: 'CREDIT_CARD', paymentTerm: 'UPFRONT' });
    } else {
      const nextTerm: LoadPaymentTerm =
        paymentTerm === 'INVOICE_PLUS_15' || paymentTerm === 'INVOICE_PLUS_30'
          ? isCorporateVerified
            ? paymentTerm
            : 'ON_DELIVERY'
          : 'ON_DELIVERY';
      onChange({ paymentMethod: 'BANK_TRANSFER', paymentTerm: nextTerm });
    }
  };

  const handleSelectTerm = (term: LoadPaymentTerm, requiresCorporate: boolean) => {
    if (requiresCorporate && !isCorporateVerified) {
      setLockedClickNotice(CORPORATE_REQUIRED_WARNING);
      toast.warning(CORPORATE_REQUIRED_WARNING);
      return;
    }
    setLockedClickNotice(null);
    onChange({ paymentMethod: 'BANK_TRANSFER', paymentTerm: term });
  };

  const bankTermOptions: Array<{
    value: LoadPaymentTerm;
    label: string;
    sublabel: string;
    requiresCorporate: boolean;
  }> = [
    {
      value: 'ON_DELIVERY',
      label: 'Yük Teslim Onayı Geldiğinde (Teslim Anında Peşin Havale/EFT)',
      sublabel: 'QR/PIN teslimat onayı ile aynı gün taşıyıcı IBAN hesabına aktarılır.',
      requiresCorporate: false,
    },
    {
      value: 'INVOICE_PLUS_15',
      label: 'Fatura +15 Gün Vadeli Havale/EFT',
      sublabel: 'Taşıma faturasının tebliğini takip eden 15 takvim günü vadeli.',
      requiresCorporate: true,
    },
    {
      value: 'INVOICE_PLUS_30',
      label: 'Fatura +30 Gün Vadeli Havale/EFT',
      sublabel: 'Taşıma faturasının tebliğini takip eden 30 takvim günü vadeli.',
      requiresCorporate: true,
    },
  ];

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
          <Landmark className="h-4 w-4 text-primary" />
          Ödeme Şekli Tercihi *
        </Label>
        {isCorporateVerified ? (
          <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            Vergi Levhası Onaylı Kurumsal Hesap
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600">
            <Building2 className="h-3.5 w-3.5 text-slate-500" />
            Kurumsal Vergi Onayı Bekliyor
          </span>
        )}
      </div>

      {/* Primary Payment Method Radio Cards */}
      <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Ödeme Şekli Tercihi">
        <button
          type="button"
          role="radio"
          aria-checked={paymentMethod === 'CREDIT_CARD'}
          onClick={() => handleSelectMethod('CREDIT_CARD')}
          className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
            paymentMethod === 'CREDIT_CARD'
              ? 'border-primary bg-white ring-2 ring-primary/15 shadow-xs'
              : 'border-slate-200 bg-white/80 hover:border-slate-300'
          }`}
        >
          <span
            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
              paymentMethod === 'CREDIT_CARD'
                ? 'border-primary bg-primary'
                : 'border-slate-300 bg-white'
            }`}
          >
            {paymentMethod === 'CREDIT_CARD' && (
              <span className="h-1.5 w-1.5 rounded-full bg-white" />
            )}
          </span>
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <CreditCard className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
              Kredi Kartı ile Güvenli Ödeme (Yük Deposu Güvencesi)
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Peşin kredi kartı emanet havuzu. Teslimat QR/PIN onayı sonrası %5 platform bedeli düşülerek net hakediş aktarılır.
            </p>
          </div>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={paymentMethod === 'BANK_TRANSFER'}
          onClick={() => handleSelectMethod('BANK_TRANSFER')}
          className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
            paymentMethod === 'BANK_TRANSFER'
              ? 'border-primary bg-white ring-2 ring-primary/15 shadow-xs'
              : 'border-slate-200 bg-white/80 hover:border-slate-300'
          }`}
        >
          <span
            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
              paymentMethod === 'BANK_TRANSFER'
                ? 'border-primary bg-primary'
                : 'border-slate-300 bg-white'
            }`}
          >
            {paymentMethod === 'BANK_TRANSFER' && (
              <span className="h-1.5 w-1.5 rounded-full bg-white" />
            )}
          </span>
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <Landmark className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              Hesaba Havale / EFT (Taşıyıcı Firma veya Sürücü IBAN&apos;ına Bankalararası Transfer)
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Teslim anında peşin veya onaylı kurumsal hesaplar için Fatura +15 / +30 gün vadeli doğrudan IBAN transferi.
            </p>
          </div>
        </button>
      </div>

      {/* Conditional Bank Transfer Term Selection */}
      {paymentMethod === 'BANK_TRANSFER' && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-xs font-bold text-slate-900">
              Vade Seçimi (Zorunlu) *
            </Label>
            <span className="text-[11px] text-slate-500">
              Sözleşme ödeme maddesine otomatik işlenir
            </span>
          </div>

          <div className="space-y-2" role="radiogroup" aria-label="Vade Seçimi">
            {bankTermOptions.map((opt) => {
              const locked = opt.requiresCorporate && !isCorporateVerified;
              const selected = paymentTerm === opt.value && !locked;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-disabled={locked}
                  onClick={() => handleSelectTerm(opt.value, opt.requiresCorporate)}
                  className={`flex w-full items-start justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    locked
                      ? 'border-slate-200 bg-slate-100/80 text-slate-400 cursor-not-allowed'
                      : selected
                      ? 'border-emerald-500 bg-emerald-50/50 text-slate-900 cursor-pointer'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        locked
                          ? 'border-slate-300 bg-slate-200'
                          : selected
                          ? 'border-emerald-600 bg-emerald-600'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                    </span>
                    <div>
                      <div className={`text-xs font-semibold ${locked ? 'text-slate-500' : 'text-slate-900'}`}>
                        {opt.label}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{opt.sublabel}</div>
                    </div>
                  </div>
                  {opt.requiresCorporate && (
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold ${
                        locked
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      {locked ? <Lock className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                      Kurumsal
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Mandatory Corporate Policy Info Box */}
          <div className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50/80 px-3 py-2.5 text-xs text-blue-950">
            <Info className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">
                Vadeli ilanları (Fatura +15 ve Fatura +30) yalnızca vergi levhası onaylı kurumsal yük verenler açabilir.
              </p>
              {!isCorporateVerified && showProfileLink && (
                <p className="text-[11px] text-blue-800">
                  Kurumsal onay almak için{' '}
                  <Link
                    to="/panel?profil=1"
                    className="font-bold underline hover:text-blue-950"
                  >
                    Profil &amp; Vergi Levhası Doğrulama
                  </Link>{' '}
                  ekranından belgenizi yükleyebilirsiniz.
                </p>
              )}
            </div>
          </div>

          {lockedClickNotice && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-950">
              <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p>{lockedClickNotice}</p>
                {showProfileLink && (
                  <Link
                    to="/panel?profil=1"
                    className="inline-block text-[11px] font-bold text-amber-900 underline"
                  >
                    Profilime Git ve Vergi Levhası Yükle →
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
