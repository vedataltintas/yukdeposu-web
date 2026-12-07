import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  KeyRound,
  Landmark,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  canCarrierAcceptCardPayments,
  findCarrierSubMerchantProfile,
  formatIbanDisplay,
  loadBddkFinanceState,
  normalizeIban,
  taxpayerTypeLabel,
  upsertCarrierSubMerchantProfile,
  validateTaxOrIdentityNo,
  validateTurkishIban,
  type PaymentGatewayProvider,
  type SubMerchantProfile,
  type TaxpayerType,
} from '@/lib/bddk-finance-store';

interface CarrierFinanceProfileCardProps {
  carrierUid: string;
  carrierName: string;
  carrierEmail?: string | null;
  carrierRole: 'driver' | 'company';
}

const TURKISH_BANKS = [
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
];

export function CarrierFinanceProfileCard({
  carrierUid,
  carrierName,
  carrierEmail,
  carrierRole,
}: CarrierFinanceProfileCardProps) {
  const [existingProfile, setExistingProfile] = useState<SubMerchantProfile | null>(null);
  const [mukellefiyetTuru, setMukellefiyetTuru] = useState<TaxpayerType>(
    carrierRole === 'company' ? 'sirket' : 'sahis'
  );
  const [yasalUnvan, setYasalUnvan] = useState(carrierName || '');
  const [vergiNoVeyaTckn, setVergiNoVeyaTckn] = useState('');
  const [vergiDairesi, setVergiDairesi] = useState('');
  const [yetkiliAdSoyad, setYetkiliAdSoyad] = useState(carrierName || '');
  const [yetkiliTckn, setYetkiliTckn] = useState('');
  const [yetkiliTelefon, setYetkiliTelefon] = useState('');
  const [yetkiliEposta, setYetkiliEposta] = useState(carrierEmail || '');
  const [yasalAdres, setYasalAdres] = useState('');
  const [iban, setIban] = useState('');
  const [bankaAdi, setBankaAdi] = useState('Türkiye İş Bankası');
  const [provider, setProvider] = useState<PaymentGatewayProvider>('iyzico');

  const syncFromStore = () => {
    const state = loadBddkFinanceState();
    const found = findCarrierSubMerchantProfile(state, carrierUid, carrierName);
    if (found) {
      setExistingProfile(found);
      setMukellefiyetTuru(found.mukellefiyetTuru);
      setYasalUnvan(found.yasalUnvan);
      setVergiNoVeyaTckn(found.vergiNoVeyaTckn);
      setVergiDairesi(found.vergiDairesi);
      setYetkiliAdSoyad(found.yetkiliAdSoyad);
      setYetkiliTckn(found.yetkiliTckn);
      setYetkiliTelefon(found.yetkiliTelefon);
      setYetkiliEposta(found.yetkiliEposta);
      setYasalAdres(found.yasalAdres);
      setIban(found.iban);
      setBankaAdi(found.bankaAdi || 'Türkiye İş Bankası');
      setProvider(found.provider);
    }
  };

  useEffect(() => {
    syncFromStore();
    const onUpdated = () => syncFromStore();
    window.addEventListener('bddk-finance-updated', onUpdated);
    return () => window.removeEventListener('bddk-finance-updated', onUpdated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carrierUid, carrierName]);

  const ibanValidation = validateTurkishIban(iban);
  const taxValidation = validateTaxOrIdentityNo(vergiNoVeyaTckn, mukellefiyetTuru);
  const cardEligibility = canCarrierAcceptCardPayments(existingProfile);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!yasalUnvan.trim()) {
      toast.error('Yasal unvan veya ad soyad alanı zorunludur.');
      return;
    }
    if (!taxValidation.valid) {
      toast.error(taxValidation.message || 'Vergi No / TCKN geçersiz.');
      return;
    }
    if (!vergiDairesi.trim() && mukellefiyetTuru !== 'bireysel') {
      toast.error('Vergi dairesi bilgisi zorunludur.');
      return;
    }
    if (!yetkiliAdSoyad.trim() || !/^\d{11}$/.test(yetkiliTckn.replace(/\D/g, ''))) {
      toast.error('Yetkili kişi ad soyad ve 11 haneli TCKN bilgisi eksiksiz girilmelidir.');
      return;
    }
    if (!yasalAdres.trim() || yasalAdres.trim().length < 10) {
      toast.error('Geçerli bir yasal adres girilmelidir.');
      return;
    }
    if (!ibanValidation.valid) {
      toast.error(ibanValidation.message || 'Geçerli bir TR IBAN numarası giriniz.');
      return;
    }

    const isCriticalChange =
      existingProfile &&
      (normalizeIban(existingProfile.iban) !== ibanValidation.normalized ||
        existingProfile.vergiNoVeyaTckn !== taxValidation.normalized ||
        existingProfile.mukellefiyetTuru !== mukellefiyetTuru);

    const nextProfile: SubMerchantProfile = {
      id: existingProfile?.id || `SM-${String(Date.now()).slice(-4)}`,
      carrierUid,
      carrierName: carrierName || yasalUnvan.trim(),
      carrierRole,
      mukellefiyetTuru,
      yasalUnvan: yasalUnvan.trim(),
      vergiNoVeyaTckn: taxValidation.normalized,
      vergiDairesi: vergiDairesi.trim() || 'Vergi Muafiyeti',
      yetkiliAdSoyad: yetkiliAdSoyad.trim(),
      yetkiliTckn: yetkiliTckn.replace(/\D/g, ''),
      yetkiliTelefon: yetkiliTelefon.trim(),
      yetkiliEposta: yetkiliEposta.trim(),
      yasalAdres: yasalAdres.trim(),
      iban: ibanValidation.normalized,
      bankaAdi,
      provider,
      subMerchantKey: isCriticalChange ? '' : existingProfile?.subMerchantKey || '',
      subMerchantId: isCriticalChange ? '' : existingProfile?.subMerchantId || '',
      kycOnayDurumu:
        existingProfile?.kycOnayDurumu === 'Onaylandı' && !isCriticalChange
          ? 'Onaylandı'
          : 'Bekliyor',
      kycNotu: isCriticalChange
        ? 'IBAN/VKN değişikliği nedeniyle BDDK KYC doğrulaması yeniden inceleniyor.'
        : existingProfile?.kycOnayDurumu === 'Onaylandı'
          ? existingProfile.kycNotu
          : 'BDDK 6493 Alt Üye İşyeri ön hazırlık formu Muhasebe ve Finans onayına iletildi.',
      updatedAt: new Date().toISOString().slice(0, 10),
      approvedAt: isCriticalChange ? undefined : existingProfile?.approvedAt,
      approvedBy: isCriticalChange ? undefined : existingProfile?.approvedBy,
    };

    upsertCarrierSubMerchantProfile(nextProfile);
    setExistingProfile(nextProfile);
    toast.success(
      'BDDK Alt Üye İşyeri (Sub-Merchant) finans profiliniz kaydedildi ve finans birimine iletildi.'
    );
  };

  const statusStatus = existingProfile?.kycOnayDurumu || 'Bekliyor';

  return (
    <Card className="border-slate-200 shadow-sm">
      <CardHeader className="border-b border-slate-100 bg-slate-50/70">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Landmark className="h-5 w-5 text-emerald-700" />
              BDDK (6493 Sayılı Kanun) Alt Üye İşyeri & Finans Profili
            </CardTitle>
            <p className="mt-1 text-xs text-slate-600">
              Kredi kartı ile tahsilat (iyzico / PayTR Pazaryeri %95 hak ediş dağıtımı) alabilmek için
              BDDK mevzuatına uygun Alt Üye İşyeri (Sub-Merchant) bilgilerinizi eksiksiz tanımlayın.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {statusStatus === 'Onaylandı' ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                KYC Onaylandı
              </span>
            ) : statusStatus === 'Eksik Evrak' ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800">
                <AlertTriangle className="h-3.5 w-3.5" />
                Eksik Evrak
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
                <Clock className="h-3.5 w-3.5" />
                KYC Onayı Bekliyor
              </span>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-5 pt-5">
        {/* Kredi Kartı Uygunluk & Pazaryeri Entegrasyon Hazırlık Özeti */}
        <div
          className={`rounded-lg border p-3.5 text-xs ${
            cardEligibility.allowed
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
              : 'border-amber-200 bg-amber-50/80 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {cardEligibility.allowed ? (
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            ) : (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            )}
            <div className="space-y-1">
              <p className="font-semibold">
                {cardEligibility.allowed
                  ? 'Kredi Kartı (Pazaryeri Split Ödeme) Tahsilatı Aktif'
                  : 'Kredi Kartı Tahsilatı Kilitli — BDDK Alt Üye İşyeri Onayı Gerekli'}
              </p>
              <p className="text-[11px] leading-relaxed opacity-90">
                {cardEligibility.allowed
                  ? 'Müşteri kredi kartı ödemelerinde ihale tutarının %95’i doğrudan tanımlı IBAN / Alt Üye İşyeri hesabınıza aktarılır, %5 platform komisyonu otomatik ayrıştırılır.'
                  : cardEligibility.reason}
              </p>
              {existingProfile?.kycNotu && (
                <p className="text-[11px] font-medium">Finans Birimi Notu: {existingProfile.kycNotu}</p>
              )}
            </div>
          </div>
        </div>

        {/* Pazaryeri Entegrasyon Anahtar Alanları (Read-only) */}
        <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-3">
          <div>
            <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <KeyRound className="h-3.5 w-3.5" /> iyzico subMerchantKey
            </span>
            <p className="mt-1 font-mono text-xs font-semibold text-slate-900">
              {existingProfile?.subMerchantKey || 'Atama Bekleniyor'}
            </p>
          </div>
          <div>
            <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <CreditCard className="h-3.5 w-3.5" /> PayTR subMerchantId
            </span>
            <p className="mt-1 font-mono text-xs font-semibold text-slate-900">
              {existingProfile?.subMerchantId || 'Atama Bekleniyor'}
            </p>
          </div>
          <div>
            <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <Building2 className="h-3.5 w-3.5" /> Mükellefiyet & Onay
            </span>
            <p className="mt-1 text-xs font-semibold text-slate-900">
              {taxpayerTypeLabel(mukellefiyetTuru)} • {statusStatus}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <Label className="text-xs font-semibold text-slate-700">Mükellefiyet Türü *</Label>
              <select
                value={mukellefiyetTuru}
                onChange={(e) => setMukellefiyetTuru(e.target.value as TaxpayerType)}
                className="mt-1 flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                <option value="sahis">Şahıs Şirketi</option>
                <option value="sirket">Limited / Anonim Şirket</option>
                <option value="bireysel">Vergi Muafiyeti / Bireysel</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <Label className="text-xs font-semibold text-slate-700">
                Yasal Unvan / Ad Soyad *
              </Label>
              <Input
                value={yasalUnvan}
                onChange={(e) => setYasalUnvan(e.target.value)}
                placeholder="Örn: Anadolu Ekspres Lojistik A.Ş. veya Ad Soyad"
                className="mt-1"
                required
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <Label className="text-xs font-semibold text-slate-700">
                {mukellefiyetTuru === 'sirket' ? 'Vergi Kimlik No (10 Hane VKN) *' : 'T.C. Kimlik No (11 Hane TCKN) *'}
              </Label>
              <Input
                value={vergiNoVeyaTckn}
                onChange={(e) => setVergiNoVeyaTckn(e.target.value.replace(/\D/g, '').slice(0, 11))}
                placeholder={mukellefiyetTuru === 'sirket' ? '10 haneli VKN' : '11 haneli TCKN'}
                className="mt-1 font-mono"
                required
              />
              {vergiNoVeyaTckn && !taxValidation.valid && (
                <p className="mt-1 text-[11px] text-rose-600">{taxValidation.message}</p>
              )}
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-700">Vergi Dairesi *</Label>
              <Input
                value={vergiDairesi}
                onChange={(e) => setVergiDairesi(e.target.value)}
                placeholder="Örn: İkitelli Vergi Dairesi"
                className="mt-1"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-700">
                Tercih Edilen Pazaryeri Ödeme Kuruluşu
              </Label>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as PaymentGatewayProvider)}
                className="mt-1 flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                <option value="iyzico">iyzico Pazaryeri (Sub-Merchant)</option>
                <option value="paytr">PayTR Pazaryeri (Alt Üye İşyeri)</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-4">
            <div>
              <Label className="text-xs font-semibold text-slate-700">Yetkili Kişi Ad Soyad *</Label>
              <Input
                value={yetkiliAdSoyad}
                onChange={(e) => setYetkiliAdSoyad(e.target.value)}
                placeholder="Ad Soyad"
                className="mt-1"
                required
              />
            </div>
            <div>
              <Label className="text-xs font-semibold text-slate-700">Yetkili TCKN (11 Hane) *</Label>
              <Input
                value={yetkiliTckn}
                onChange={(e) => setYetkiliTckn(e.target.value.replace(/\D/g, '').slice(0, 11))}
                placeholder="11 haneli TCKN"
                className="mt-1 font-mono"
                required
              />
            </div>
            <div>
              <Label className="text-xs font-semibold text-slate-700">Yetkili Telefon *</Label>
              <Input
                value={yetkiliTelefon}
                onChange={(e) => setYetkiliTelefon(e.target.value)}
                placeholder="+90 5XX XXX XX XX"
                className="mt-1"
                required
              />
            </div>
            <div>
              <Label className="text-xs font-semibold text-slate-700">Finans / KEP E-posta *</Label>
              <Input
                type="email"
                value={yetkiliEposta}
                onChange={(e) => setYetkiliEposta(e.target.value)}
                placeholder="finans@firma.com.tr"
                className="mt-1"
                required
              />
            </div>
          </div>

          <div>
            <Label className="text-xs font-semibold text-slate-700">Resmi Yasal Adres *</Label>
            <Input
              value={yasalAdres}
              onChange={(e) => setYasalAdres(e.target.value)}
              placeholder="Mahalle, Cadde/Sokak, Kapı No, İlçe / İl"
              className="mt-1"
              required
            />
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="md:col-span-2">
              <Label className="text-xs font-semibold text-slate-700">
                Taşıyıcıya Ait Resmi TR IBAN Numarası (26 Hane — ISO 13616 MOD-97) *
              </Label>
              <Input
                value={formatIbanDisplay(iban)}
                onChange={(e) => setIban(normalizeIban(e.target.value).slice(0, 26))}
                placeholder="TR00 0000 0000 0000 0000 0000 00"
                className={`mt-1 font-mono tracking-wider ${
                  iban && !ibanValidation.valid
                    ? 'border-rose-400 focus:border-rose-500'
                    : iban && ibanValidation.valid
                      ? 'border-emerald-400 focus:border-emerald-600'
                      : ''
                }`}
                required
              />
              {iban ? (
                ibanValidation.valid ? (
                  <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    26 haneli TR IBAN (MOD-97) doğrulaması geçerli.
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] font-medium text-rose-600">
                    {ibanValidation.message}
                  </p>
                )
              ) : (
                <p className="mt-1 text-[11px] text-slate-500">
                  IBAN hesabı yalnızca yasal unvan veya şahıs adına kayıtlı olmalıdır.
                </p>
              )}
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-700">Banka Adı</Label>
              <select
                value={bankaAdi}
                onChange={(e) => setBankaAdi(e.target.value)}
                className="mt-1 flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                {TURKISH_BANKS.map((bank) => (
                  <option key={bank} value={bank}>
                    {bank}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <p className="text-[11px] text-slate-500">
              VKN/TCKN veya IBAN değişikliği yapıldığında BDDK uyumluluğu gereği KYC statüsü yeniden
              Muhasebe ve Finans onayına düşer.
            </p>
            <Button type="submit" className="bg-slate-900 text-white hover:bg-slate-800">
              BDDK Finans Profilini Kaydet & Onaya Gönder
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
