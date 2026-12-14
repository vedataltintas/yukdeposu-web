/**
 * Hizmet Sözleşmesi Yönetimi, Dinamik Değişken Motoru ve Dijital Onay Yardımcıları
 * Tüm metinler, değişkenler ve doğrulama kayıtları Türkçe standartlara uygundur.
 */

import {
  buildServiceContractPaymentClause,
  formatIbanSpaced,
  getPaymentBadgeLabel,
  getPaymentTermShortLabel,
  normalizeLoadPaymentMethod,
  normalizeLoadPaymentTerm,
  type LoadPaymentMethod,
  type LoadPaymentTerm,
} from '@/lib/payment-terms';
import {
  formatCurrency,
  getCurrencyFullName,
  normalizeCurrency,
  type AppCurrency,
} from '@/lib/currency';
import { formatExchangeRateTr } from '@/lib/exchange-rates';

export interface ContractVariableDefinition {
  key: string;
  token: string;
  label: string;
  group: 'musteri' | 'tasiyici' | 'ihale';
}

export const CONTRACT_VARIABLES: ContractVariableDefinition[] = [
  // Müşteri (Yük Sahibi)
  { key: 'SOZLESME_TARIHI', token: '{{SOZLESME_TARIHI}}', label: 'Sözleşme Tarihi', group: 'ihale' },
  { key: 'MUSTERI_UNVAN', token: '{{MUSTERI_UNVAN}}', label: 'Müşteri Ad/Unvan', group: 'musteri' },
  { key: 'MUSTERI_ADRES', token: '{{MUSTERI_ADRES}}', label: 'Müşteri Adresi', group: 'musteri' },
  { key: 'MUSTERI_VERGI_DAIRESI_NO', token: '{{MUSTERI_VERGI_DAIRESI_NO}}', label: 'Müşteri Vergi No / TCKN', group: 'musteri' },
  { key: 'MUSTERI_MERSIS', token: '{{MUSTERI_MERSIS}}', label: 'Müşteri Mersis No', group: 'musteri' },
  { key: 'MUSTERI_ILETISIM', token: '{{MUSTERI_ILETISIM}}', label: 'Müşteri İletişim', group: 'musteri' },

  // Taşıyıcı (Lojistik Firması / Sürücü)
  { key: 'TASIYICI_UNVAN', token: '{{TASIYICI_UNVAN}}', label: 'Taşıyıcı Ad/Unvan', group: 'tasiyici' },
  { key: 'TASIYICI_ADRES', token: '{{TASIYICI_ADRES}}', label: 'Taşıyıcı Adresi', group: 'tasiyici' },
  { key: 'TASIYICI_VERGI_TCKN', token: '{{TASIYICI_VERGI_TCKN}}', label: 'Taşıyıcı Vergi No / TCKN', group: 'tasiyici' },
  { key: 'TASIYICI_PLAKA', token: '{{TASIYICI_PLAKA}}', label: 'Araç Plakası', group: 'tasiyici' },
  { key: 'TASIYICI_YETKI_BELGESI', token: '{{TASIYICI_YETKI_BELGESI}}', label: 'Yetki Belgesi Türü/No', group: 'tasiyici' },
  { key: 'TASIYICI_ILETISIM', token: '{{TASIYICI_ILETISIM}}', label: 'Taşıyıcı İletişim', group: 'tasiyici' },
  { key: 'TASIYICI_BANKA_HESAP_SAHIBI', token: '{{TASIYICI_BANKA_HESAP_SAHIBI}}', label: 'Taşıyıcı Hesap Sahibi', group: 'tasiyici' },
  { key: 'TASIYICI_BANKA_ADI', token: '{{TASIYICI_BANKA_ADI}}', label: 'Taşıyıcı Banka Adı', group: 'tasiyici' },
  { key: 'TASIYICI_IBAN', token: '{{TASIYICI_IBAN}}', label: 'Taşıyıcı IBAN', group: 'tasiyici' },

  // İhale ve Yük Detayları
  { key: 'TALEP_ID', token: '{{TALEP_ID}}', label: 'İhale / Talep ID', group: 'ihale' },
  { key: 'SEFER_ID', token: '{{SEFER_ID}}', label: 'Sefer Kimliği (Trip_ID)', group: 'ihale' },
  { key: 'YUKLEME_ADRESI', token: '{{YUKLEME_ADRESI}}', label: 'Yükleme Adresi', group: 'ihale' },
  { key: 'BOSALTMA_ADRESI', token: '{{BOSALTMA_ADRESI}}', label: 'Boşaltma Adresi', group: 'ihale' },
  { key: 'YUK_CINSI', token: '{{YUK_CINSI}}', label: 'Yük Cinsi', group: 'ihale' },
  { key: 'YUK_AGIRLIK', token: '{{YUK_AGIRLIK}}', label: 'Yük Ağırlığı', group: 'ihale' },
  { key: 'TEKLIF_TUTARI', token: '{{TEKLIF_TUTARI}}', label: 'Kabul Edilen Teklif Tutarı', group: 'ihale' },
  { key: 'PARA_BIRIMI', token: '{{PARA_BIRIMI}}', label: 'Para Birimi', group: 'ihale' },
  { key: 'DOVIZ_KURU_BILGISI', token: '{{DOVIZ_KURU_BILGISI}}', label: 'Çapraz Kur Bilgisi', group: 'ihale' },
  { key: 'HEDEF_TARIH', token: '{{HEDEF_TARIH}}', label: 'Hedef Teslim Tarihi', group: 'ihale' },
  { key: 'ODEME_SEKLI_OZET', token: '{{ODEME_SEKLI_OZET}}', label: 'Ödeme Şekli Özeti', group: 'ihale' },
  { key: 'ODEME_VADE_BILGISI', token: '{{ODEME_VADE_BILGISI}}', label: 'Ödeme Vade Bilgisi', group: 'ihale' },
  { key: 'ODEME_SEKLI_VE_VADE_HUKUMLERI', token: '{{ODEME_SEKLI_VE_VADE_HUKUMLERI}}', label: 'Ödeme Şekli ve Vade Hükümleri', group: 'ihale' },
];

export interface ContractPartyDetails {
  contractDate: string;
  requestCode: string;
  tripCode: string;
  customerTitle: string;
  customerTaxId: string;
  customerMersis: string;
  customerAddress: string;
  customerContact: string;
  carrierTitle: string;
  carrierTaxId: string;
  carrierPlate: string;
  carrierLicenseNo: string;
  carrierAddress: string;
  carrierContact: string;
  carrierBankAccountHolder?: string | null;
  carrierBankName?: string | null;
  carrierIban?: string | null;
  pickupAddress: string;
  deliveryAddress: string;
  cargoType: string;
  weightKg: string;
  agreedPrice: string;
  currency?: AppCurrency;
  targetCurrency?: AppCurrency;
  exchangeRate?: number | null;
  convertedPrice?: number | null;
  exchangeRateDate?: string | null;
  targetDate: string;
  paymentMethod?: LoadPaymentMethod;
  paymentTerm?: LoadPaymentTerm;
  paymentSummaryLabel?: string;
  paymentTermLabel?: string;
}

export interface ContractTemplateRecord {
  title: string;
  contentHtml: string;
  version: number;
  updatedAt: string;
  updatedByName: string;
}

export interface DigitalApprovalStamp {
  partyRole: 'customer' | 'carrier';
  partyName: string;
  userId: string;
  approvedAt: string;
  ipAddress: string;
  statement: string;
}

export const SERVICE_CONTRACT_TEMPLATE_STORAGE_KEY = 'yukdeposu_service_contract_template_v1';

/**
 * Eklenen "LOJİSTİK VE TAŞIMA HİZMET SÖZLEŞMESİ" PDF belgesinin 12 maddelik tam metni
 * ve otomatik veri yerleştirme değişkenleri ile ana şablon.
 */
export const DEFAULT_SERVICE_CONTRACT_HTML = `<h1>LOJİSTİK VE TAŞIMA HİZMET SÖZLEŞMESİ</h1>

<h2>1. TARAFLAR</h2>
<p>İşbu Taşıma Hizmet Sözleşmesi (bundan böyle <strong>"Sözleşme"</strong> olarak anılacaktır), aşağıda bilgileri yer alan taraflar arasında <strong>{{SOZLESME_TARIHI}}</strong> tarihinde dijital ortamda düzenlenerek imzalanmıştır:</p>

<ul>
  <li><strong>LOJİSTİK FİRMASI / MÜŞTERİ (TAŞITAN / YÜK SAHİBİ):</strong>
    <ul>
      <li><strong>Unvanı / Adı Soyadı:</strong> {{MUSTERI_UNVAN}}</li>
      <li><strong>Adresi:</strong> {{MUSTERI_ADRES}}</li>
      <li><strong>Vergi Dairesi ve No / T.C. Kimlik No:</strong> {{MUSTERI_VERGI_DAIRESI_NO}}</li>
      <li><strong>Mersis No:</strong> {{MUSTERI_MERSIS}}</li>
      <li><strong>Telefon / E-posta:</strong> {{MUSTERI_ILETISIM}}</li>
    </ul>
    <p><em>(Bundan böyle "LOJİSTİK FİRMASI / TAŞITAN" olarak anılacaktır.)</em></p>
  </li>
  <li><strong>TAŞIYICI (LOJİSTİK FİRMASI / ALT TAŞIYICI / SÜRÜCÜ):</strong>
    <ul>
      <li><strong>Unvanı / Adı Soyadı:</strong> {{TASIYICI_UNVAN}}</li>
      <li><strong>Adresi:</strong> {{TASIYICI_ADRES}}</li>
      <li><strong>Vergi Dairesi ve No / T.C. Kimlik No:</strong> {{TASIYICI_VERGI_TCKN}}</li>
      <li><strong>Araç Plakası:</strong> {{TASIYICI_PLAKA}}</li>
      <li><strong>Yetki Belgesi Türü ve No:</strong> {{TASIYICI_YETKI_BELGESI}}</li>
      <li><strong>Telefon / E-posta:</strong> {{TASIYICI_ILETISIM}}</li>
    </ul>
    <p><em>(Bundan böyle "TAŞIYICI" olarak anılacaktır.)</em></p>
  </li>
</ul>
<p>Taraflar tek tek <strong>"Taraf"</strong>, birlikte <strong>"Taraflar"</strong> olarak anılacaktır.</p>

<h2>İHALE, SEFER VE YÜK DETAYLARI</h2>
<ul>
  <li><strong>İhale / Talep Kimliği:</strong> {{TALEP_ID}} · <strong>Sefer Kimliği (Trip_ID):</strong> {{SEFER_ID}}</li>
  <li><strong>Yükleme Adresi:</strong> {{YUKLEME_ADRESI}}</li>
  <li><strong>Boşaltma (Teslimat) Adresi:</strong> {{BOSALTMA_ADRESI}}</li>
  <li><strong>Yük Cinsi / İçeriği:</strong> {{YUK_CINSI}}</li>
  <li><strong>Toplam Ağırlık:</strong> {{YUK_AGIRLIK}}</li>
  <li><strong>Kabul Edilen Teklif Tutarı (Navlun):</strong> {{TEKLIF_TUTARI}}</li>
  <li><strong>Sözleşme Para Birimi:</strong> {{PARA_BIRIMI}}</li>
  <li><strong>Çapraz Döviz Kuru Bilgisi:</strong> {{DOVIZ_KURU_BILGISI}}</li>
  <li><strong>Ödeme Şekli ve Vade Tercihi:</strong> {{ODEME_SEKLI_OZET}} · Vade: {{ODEME_VADE_BILGISI}}</li>
  <li><strong>Hedef Teslim / Sefer Tarihi:</strong> {{HEDEF_TARIH}}</li>
</ul>

<h2>2. SÖZLEŞMENİN KONUSU VE KAPSAMI</h2>
<p>İşbu Sözleşme; LOJİSTİK FİRMASI'nın müşterilerine ait veya kendi uhdesindeki ticari emtianın, LOJİSTİK FİRMASI tarafından bildirilecek yükleme noktalarından teslim alınarak, belirlenen güzergâh ve süreler içerisinde teslim noktalarına (alıcılarına) karayolu ile hasarsız, eksiksiz ve güvenli bir şekilde taşınması hizmetinin TAŞIYICI tarafından yerine getirilmesine ilişkin şartları, tarafların hak ve yükümlülüklerini düzenler.</p>

<h2>3. YASAL ZORUNLULUKLAR VE BELGE YETERLİLİĞİ</h2>
<ol>
  <li><strong>Yetki Belgeleri:</strong> TAŞIYICI, Karayolu Taşıma Kanunu ve Karayolu Taşıma Yönetmeliği uyarınca yaptığı taşıma türüne uygun geçerli yetki belgelerine (K1, L1, C2 vb.) sahip olduğunu ve bu belgelerin Sözleşme süresince geçerli kalacağını taahhüt eder.</li>
  <li><strong>Araç ve Sürücü Evrakları:</strong> TAŞIYICI, taşımada kullanacağı araçların tüm yasal muayene, trafik sigortası, kasko ve taşıt kartlarının eksiksiz olduğunu; sürücülerin ise SRC belgesi, psikoteknik değerlendirme raporu ve ilgili sınıf ehliyete sahip bulunduğunu garanti eder.</li>
  <li><strong>Belge İbrazı:</strong> LOJİSTİK FİRMASI, her yükleme öncesinde veya Sözleşme süresince bu belgelerin suretlerini talep etme hakkına sahiptir. Eksik veya geçersiz belge tespit edilmesi halinde LOJİSTİK FİRMASI yüklemeyi iptal edebilir veya aracı reddedebilir; bu durumda doğacak tüm zarar ve bekleme maliyetleri TAŞIYICI'ya aittir.</li>
</ol>

<h2>4. OPERASYONEL YÜKÜMLÜLÜKLER</h2>
<ol>
  <li><strong>Araç Tedariki ve Zamanında Hazır Bulunma:</strong> TAŞIYICI, LOJİSTİK FİRMASI tarafından talep edilen nitelikteki (kapalı kasa, tenteli, frigo vb.) aracı, bildirilen tarih ve saatte yükleme noktasında temiz, kuru, kokusuz ve taşımaya elverişli şekilde hazır bulundurmakla yükümlüdür.</li>
  <li><strong>Yükleme, İstifleme ve Sabitleme:</strong> Yükleme esnasında araç sürücüsü nezaret etmek, yükün araç içerisine dengeli istiflenmesini sağlamak, gabari ve tonaj sınırlarına (Karayolları Trafik Kanunu limitlerine) uymak ve yükü spanzet, takoz vb. ekipmanlarla emniyete almak zorundadır. Aşırı tonaj nedeniyle kesilecek trafik cezaları ve doğacak zararlar münhasıran TAŞIYICI'ya aittir.</li>
  <li><strong>Sevk Evraklarının Kontrolü:</strong> Sürücü, yükleme tamamlandığında irsaliye, taşıma senedi, CMR (uluslararası taşımalarda) ve diğer sevk belgelerindeki adet, koli ve ağırlık bilgilerini fiili yük ile karşılaştırarak teslim almak zorundadır.</li>
  <li><strong>Güzergâh ve Süre:</strong> TAŞIYICI, belirlenen güzergâh dışına çıkmayacak, güvenli park alanları dışında aracı gözetimsiz bırakmayacak ve LOJİSTİK FİRMASI tarafından bildirilen teslimat (termin) süresine kesinlikle uyacaktır.</li>
  <li><strong>Bilgi Akışı ve Takip:</strong> TAŞIYICI, yükleme anı, yola çıkış, gümrük/aktarma işlemleri, olası gecikmeler, kaza veya arıza durumları ile teslimat anını derhal LOJİSTİK FİRMASI operasyon birimine bildirmekle yükümlüdür. Araçta GPS/uydu takip sistemi varsa erişim bilgilerinin paylaşılması talep edilebilir.</li>
  <li><strong>Alt Taşıyıcı Yasağı:</strong> TAŞIYICI, LOJİSTİK FİRMASI'nın yazılı onayı olmaksızın işi başka bir alt taşıyıcıya devredemez veya yükü başka bir araca aktaramaz.</li>
</ol>

<h2>5. TAŞIYICININ SORUMLULUĞU VE SİGORTA</h2>
<ol>
  <li><strong>Tam Sorumluluk:</strong> TAŞIYICI, emtiayı teslim aldığı andan alıcıya (veya LOJİSTİK FİRMASI'nın gösterdiği depoya) teslim edip teslim tesellüm belgesini imzalatana kadar geçen sürede meydana gelebilecek her türlü kayıp, çalınma, eksilme, ıslanma, kırılma, bozulma ve hasardan Türk Ticaret Kanunu (TTK) ve CMR Konvansiyonu hükümleri uyarınca kusursuz olarak sorumludur.</li>
  <li><strong>Taşıyıcı Sorumluluk Sigortası (FFL / CMR):</strong> TAŞIYICI, taşıdığı emtianın değerini karşılayacak limitte geçerli bir Taşıyıcı Mali Sorumluluk Sigortası (Yurtiçi Taşıyıcı Sorumluluk / CMR Sigortası) yaptırmak ve poliçe ile prim ödeme makbuzunu LOJİSTİK FİRMASI'na sunmak zorundadır.</li>
  <li><strong>Hasar ve Kaza Prosedürü:</strong> Taşıma esnasında kaza, hırsızlık veya hasar meydana gelmesi halinde TAŞIYICI;
    <ul>
      <li>Derhal kolluk kuvvetlerine başvurarak resmi kaza/olay tespit tutanağı tutturacak,</li>
      <li>Olay yerini ve hasarı fotoğraflayacak,</li>
      <li>En geç 2 (iki) saat içinde LOJİSTİK FİRMASI'na yazılı ve sözlü bildirimde bulunacak,</li>
      <li>Sigorta eksperinin incelemesi tamamlanana kadar yükü korumaya alacaktır.</li>
    </ul>
  </li>
  <li><strong>Tazmin:</strong> Sigorta şirketinin poliçe limitleri veya istisnalar nedeniyle ödemediği ya da eksik ödediği her türlü emtia zararı, müşteri cezaları ve üçüncü şahıs talepleri TAŞIYICI tarafından nakden ve defaten tazmin edilir. LOJİSTİK FİRMASI bu tutarları TAŞIYICI'nın hak edişlerinden tek taraflı mahsup etme hakkına sahiptir.</li>
</ol>

<h2>6. ÜCRET, FATURALANDIRMA VE ÖDEME ŞARTLARI</h2>
<ol>
  <li><strong>Navlun Ücreti ve Resmi Faturalandırma:</strong> Taşıma ücretleri (navlun), her bir sefer veya proje bazında Taraflarca mutabık kalınan fiyat listesi veya sefer emri (iş emri) üzerinden belirlenir. İşbu ihale kapsamında kabul edilen taşıma bedeli <strong>{{TEKLIF_TUTARI}}</strong> olarak mutabık kalınmıştır. Fiyatlara KDV hariçtir. Tüm ticari taşıma ve hakediş süreçleri yürürlükteki vergi mevzuatına uygun resmi e-Fatura / e-Arşiv fatura ve yasal kayıtlar üzerinden yürütülür.</li>
  <li><strong>Ek Masraflar:</strong> Aksi yazılı olarak kararlaştırılmadıkça yakıt, otoyol/köprü geçiş ücretleri, sürücü harcırahları, trafik cezaları ve bakım giderleri navlun ücretine dahildir.</li>
  <li><strong>Bekleme (Demuraj) Ücreti:</strong> Yükleme veya boşaltma noktasında TAŞIYICI'dan kaynaklanmayan nedenlerle 24 saati aşan beklemelerde, LOJİSTİK FİRMASI'nın önceden yazılı onayı alınmak kaydıyla günlük belirlenen tutar + KDV bekleme ücreti ödenir.</li>
  <li><strong>Ödeme Şekli ve Vade Hükümleri:</strong> {{ODEME_SEKLI_VE_VADE_HUKUMLERI}}</li>
</ol>

<h2>7. CEZAİ ŞARTLAR</h2>
<ol>
  <li><strong>Araç Tedarik Etmeme:</strong> Onaylanan sefer emrine rağmen aracın yükleme noktasına gönderilmemesi veya geç gönderilmesi nedeniyle seferin iptal olması halinde, LOJİSTİK FİRMASI'nın ikame araç temini için ödediği fiyat farkı ile birlikte sefer bedelinin %20'si oranında cezai şart TAŞIYICI'ya fatura edilir.</li>
  <li><strong>Termin Gecikmesi:</strong> Mücbir sebepler dışında teslimat süresinin aşılması halinde, LOJİSTİK FİRMASI müşterisinin uygulayacağı gecikme cezaları aynen TAŞIYICI'ya rücu edilir.</li>
  <li><strong>İzinsiz Aktarma / Devir:</strong> LOJİSTİK FİRMASI'nın yazılı onayı olmadan yükün başka araca aktarılması veya üçüncü kişiye devredilmesi halinde navlun bedelinin %25'i oranında cezai şart uygulanır.</li>
</ol>

<h2>8. REKABET YASAĞI VE GİZLİLİK</h2>
<ol>
  <li><strong>Müşteri Koruma (Rekabet Yasağı):</strong> TAŞIYICI, işbu Sözleşme kapsamında hizmet verdiği ve LOJİSTİK FİRMASI aracılığıyla tanıdığı gönderici ve alıcı müşterilerle, Sözleşme süresince ve Sözleşmenin sona ermesinden itibaren 2 (iki) yıl boyunca doğrudan veya dolaylı olarak (başka şirketler üzerinden) ticari ilişkiye giremez, fiyat teklifi veremez ve taşıma hizmeti sunamaz. Aksine davranış halinde TAŞIYICI, her bir ihlal için belirlenen cezai şartı ödemeyi kabul ve taahhüt eder.</li>
  <li><strong>Gizlilik ve KVKK:</strong> Taraflar, Sözleşme kapsamında edindikleri ticari sırları, müşteri listelerini, fiyat politikalarını ve operasyonel verileri üçüncü kişilerle paylaşamaz. Taraflar, 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında sürücü ve personel verilerinin hukuka uygun işlenmesinden sorumludur.</li>
</ol>

<h2>9. MÜCBİR SEBEPLER</h2>
<p>Doğal afetler, savaş, seferberlik, genel grev, salgın hastalıklar, resmi makamlarca yolların kapatılması gibi Tarafların kontrolü dışında gelişen ve önceden öngörülemeyen haller mücbir sebep sayılır. Mücbir sebebe maruz kalan Taraf, durumu derhal karşı Tarafa yazılı olarak bildirmek ve resmi makamlarca belgelendirmek zorundadır.</p>

<h2>10. SÖZLEŞMENİN SÜRESİ VE FESHİ</h2>
<ol>
  <li><strong>Süre:</strong> İşbu Sözleşme imza tarihinde yürürlüğe girer ve 1 (bir) yıl süreyle geçerlidir. Süre bitiminden en az 30 gün önce Taraflardan biri yazılı fesih bildiriminde bulunmadıkça Sözleşme aynı şartlarla birer yıllık dönemler halinde uzar.</li>
  <li><strong>Haklı Nedenle Fesih:</strong> LOJİSTİK FİRMASI; TAŞIYICI'nın yetki belgesinin iptali, sigortasız taşıma yapması, yükü izinsiz devretmesi, ağır ihmal veya kasıtla yüke zarar vermesi ya da konkordato/iflas sürecine girmesi hallerinde herhangi bir tazminat ödemeksizin Sözleşmeyi derhal tek taraflı feshedebilir.</li>
  <li><strong>Olağan Fesih:</strong> LOJİSTİK FİRMASI, herhangi bir gerekçe göstermeksizin 15 gün önceden yazılı bildirimde bulunarak Sözleşmeyi feshedebilir.</li>
</ol>

<h2>11. YETKİLİ MAHKEME VE DELİL SÖZLEŞMESİ</h2>
<ol>
  <li><strong>Delil Sözleşmesi:</strong> İşbu Sözleşmeden doğacak uyuşmazlıklarda LOJİSTİK FİRMASI'nın ticari defter, kayıt, bilgisayar ve sistem verileri ile e-posta/KEP yazışmaları ve platform üzerindeki dijital onay zaman damgaları HMK m. 193 uyarınca kesin delil teşkil eder.</li>
  <li><strong>Yetkili Mahkeme:</strong> Sözleşmenin uygulanmasından doğacak her türlü ihtilafın çözümünde Bursa Mahkemeleri ve İcra Daireleri yetkilidir.</li>
</ol>

<h2>12. YÜRÜRLÜK VE İMZA</h2>
<p>12 (on iki) ana maddeden oluşan işbu Sözleşme, Tarafların yetkili temsilcileri tarafından okunup anlaşılarak <strong>{{SOZLESME_TARIHI}}</strong> tarihinde dijital ortamda 2 (iki) nüsha hükmünde onaylanmış ve İhale Dosyasına kaydedilmiştir.</p>`;

const ALLOWED_TAGS = new Set([
  'H1',
  'H2',
  'H3',
  'H4',
  'P',
  'BR',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'UL',
  'OL',
  'LI',
  'HR',
  'DIV',
  'SPAN',
]);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Sıkı izin listesi (allowlist) tabanlı HTML temizleyici.
 * Tüm script, style, olay dinleyicileri ve öznitelikleri temizler; yalnızca temel metin biçimlendirme etiketlerini bırakır.
 */
export function sanitizeContractHtml(rawHtml: string): string {
  const input = String(rawHtml ?? '').trim();
  if (!input) return '';

  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return input
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
      .replace(/\son\w+="[^"]*"/gi, '')
      .replace(/\son\w+='[^']*'/gi, '')
      .replace(/javascript:/gi, '');
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(input, 'text/html');

  const serializeNode = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return escapeHtml(node.textContent ?? '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED') {
      return '';
    }
    const inner = Array.from(el.childNodes).map(serializeNode).join('');
    if (!ALLOWED_TAGS.has(tag)) {
      return inner;
    }
    const lower = tag.toLowerCase();
    if (lower === 'br' || lower === 'hr') {
      return `<${lower} />`;
    }
    return `<${lower}>${inner}</${lower}>`;
  };

  return Array.from(doc.body.childNodes).map(serializeNode).join('').trim();
}

export function loadLocalContractTemplate(): ContractTemplateRecord {
  const fallback: ContractTemplateRecord = {
    title: 'Lojistik ve Taşıma Hizmet Sözleşmesi',
    contentHtml: DEFAULT_SERVICE_CONTRACT_HTML,
    version: 1,
    updatedAt: new Date().toISOString(),
    updatedByName: 'Sistem Varsayılanı (PDF Şablonu)',
  };
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(SERVICE_CONTRACT_TEMPLATE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ContractTemplateRecord>;
    if (!parsed.contentHtml || parsed.contentHtml.trim().length < 20) return fallback;
    return {
      title: parsed.title?.trim() || fallback.title,
      contentHtml: sanitizeContractHtml(parsed.contentHtml),
      version: typeof parsed.version === 'number' && parsed.version > 0 ? parsed.version : 1,
      updatedAt: parsed.updatedAt || fallback.updatedAt,
      updatedByName: parsed.updatedByName || 'Yönetici',
    };
  } catch {
    return fallback;
  }
}

export function saveLocalContractTemplate(template: ContractTemplateRecord): ContractTemplateRecord {
  const clean: ContractTemplateRecord = {
    ...template,
    contentHtml: sanitizeContractHtml(template.contentHtml),
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(SERVICE_CONTRACT_TEMPLATE_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export function formatTurkishDate(isoOrDate?: string | Date | null): string {
  try {
    const d = isoOrDate ? new Date(isoOrDate) : new Date();
    if (Number.isNaN(d.getTime())) {
      return new Date().toLocaleDateString('tr-TR');
    }
    return d.toLocaleDateString('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return new Date().toLocaleDateString('tr-TR');
  }
}

export function formatTurkishDateTime(isoOrDate?: string | Date | null): string {
  try {
    const d = isoOrDate ? new Date(isoOrDate) : new Date();
    if (Number.isNaN(d.getTime())) {
      return new Date().toLocaleString('tr-TR');
    }
    return d.toLocaleString('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return new Date().toLocaleString('tr-TR');
  }
}

/**
 * Şablon HTML içindeki tüm {{DEGISKEN}} yer tutucularını gerçek ihale verileriyle doldurur.
 */
export function renderContractFromTemplate(
  templateHtml: string,
  details: ContractPartyDetails
): { renderedHtml: string; renderedText: string } {
  const safeTemplate = sanitizeContractHtml(templateHtml || DEFAULT_SERVICE_CONTRACT_HTML);
  const paymentMethod = normalizeLoadPaymentMethod(details.paymentMethod);
  const paymentTerm = normalizeLoadPaymentTerm(details.paymentTerm, paymentMethod);
  const paymentSummary =
    details.paymentSummaryLabel || getPaymentBadgeLabel(paymentMethod, paymentTerm, 'tr');
  const paymentTermLabel =
    details.paymentTermLabel || getPaymentTermShortLabel(paymentMethod, paymentTerm, 'tr');
  const carrierAccountHolder =
    details.carrierBankAccountHolder?.trim() || details.carrierTitle || 'Taşıyıcı';
  const carrierBankName = details.carrierBankName?.trim() || 'Sistemde Kayıtlı Banka';
  const carrierIbanDisplay = formatIbanSpaced(details.carrierIban);

  const paymentClause = buildServiceContractPaymentClause({
    paymentMethod,
    paymentTerm,
    requestCode: details.requestCode || '-',
    carrierAccountHolder,
    carrierBankName,
    carrierIban: details.carrierIban,
  });

  const resolvedCurrency = normalizeCurrency(details.currency, 'TRY');
  const resolvedTargetCurrency = normalizeCurrency(details.targetCurrency ?? resolvedCurrency, resolvedCurrency);
  const isCrossCurrency =
    resolvedCurrency !== resolvedTargetCurrency &&
    typeof details.exchangeRate === 'number' &&
    details.exchangeRate > 1 &&
    typeof details.convertedPrice === 'number' &&
    details.convertedPrice > 0;
  const fxSummary = isCrossCurrency
    ? `TCMB / Platform Günlük Kuru (1 € = ${formatExchangeRateTr(details.exchangeRate!)} ₺${
        details.exchangeRateDate ? ` · Bülten: ${details.exchangeRateDate}` : ''
      }) üzerinden ilan para birimi karşılığı: ${formatCurrency(details.convertedPrice!, resolvedTargetCurrency)}`
    : `Doğrudan ${getCurrencyFullName(resolvedCurrency)} üzerinden mutabık kalınmıştır (çapraz kur çevrimi gerekmemektedir).`;

  const replacements: Record<string, string> = {
    '{{SOZLESME_TARIHI}}': details.contractDate || formatTurkishDate(),
    '{{MUSTERI_UNVAN}}': details.customerTitle || 'Belirtilmedi',
    '{{MUSTERI_ADRES}}': details.customerAddress || 'Sistemde kayıtlı adres',
    '{{MUSTERI_VERGI_DAIRESI_NO}}': details.customerTaxId || 'Belirtilmedi',
    '{{MUSTERI_MERSIS}}': details.customerMersis || 'Belirtilmedi',
    '{{MUSTERI_ILETISIM}}': details.customerContact || 'Belirtilmedi',
    '{{TASIYICI_UNVAN}}': details.carrierTitle || 'Belirtilmedi',
    '{{TASIYICI_ADRES}}': details.carrierAddress || 'Sistemde kayıtlı adres',
    '{{TASIYICI_VERGI_TCKN}}': details.carrierTaxId || 'Belirtilmedi',
    '{{TASIYICI_PLAKA}}': details.carrierPlate || 'Sefer atamasında belirlenecek',
    '{{TASIYICI_YETKI_BELGESI}}': details.carrierLicenseNo || 'K1 / L1 Yetki Belgesi',
    '{{TASIYICI_ILETISIM}}': details.carrierContact || 'Belirtilmedi',
    '{{TASIYICI_BANKA_HESAP_SAHIBI}}': carrierAccountHolder,
    '{{TASIYICI_BANKA_ADI}}': carrierBankName,
    '{{TASIYICI_IBAN}}': carrierIbanDisplay,
    '{{TALEP_ID}}': details.requestCode || '-',
    '{{SEFER_ID}}': details.tripCode || '-',
    '{{YUKLEME_ADRESI}}': details.pickupAddress || '-',
    '{{BOSALTMA_ADRESI}}': details.deliveryAddress || '-',
    '{{YUK_CINSI}}': details.cargoType || 'Genel Ticari Yük',
    '{{YUK_AGIRLIK}}': details.weightKg || '-',
    '{{TEKLIF_TUTARI}}': details.agreedPrice || '-',
    '{{PARA_BIRIMI}}': getCurrencyFullName(resolvedCurrency),
    '{{DOVIZ_KURU_BILGISI}}': fxSummary,
    '{{HEDEF_TARIH}}': details.targetDate || details.contractDate || formatTurkishDate(),
    '{{ODEME_SEKLI_OZET}}': paymentSummary,
    '{{ODEME_VADE_BILGISI}}': paymentTermLabel,
  };

  let renderedHtml = safeTemplate;
  for (const [token, value] of Object.entries(replacements)) {
    renderedHtml = renderedHtml.split(token).join(escapeHtml(value));
  }

  // Dinamik Ödeme Şekli ve Vade Hükümleri HTML bloğunu yerleştir (eski özel şablonlarda da garanti edilir)
  if (renderedHtml.includes('{{ODEME_SEKLI_VE_VADE_HUKUMLERI}}')) {
    renderedHtml = renderedHtml
      .split('{{ODEME_SEKLI_VE_VADE_HUKUMLERI}}')
      .join(paymentClause.html);
  } else if (/<li><strong>Ödeme Koşulları:<\/strong>[\s\S]*?<\/li>/i.test(renderedHtml)) {
    renderedHtml = renderedHtml.replace(
      /<li><strong>Ödeme Koşulları:<\/strong>[\s\S]*?<\/li>/i,
      `<li><strong>Ödeme Şekli ve Vade Hükümleri:</strong> ${paymentClause.html}</li>`
    );
  } else if (renderedHtml.includes('<h2>7. CEZAİ ŞARTLAR</h2>')) {
    renderedHtml = renderedHtml.replace(
      '<h2>7. CEZAİ ŞARTLAR</h2>',
      `<h2>ÖDEME ŞEKLİ VE VADE HÜKÜMLERİ</h2>${paymentClause.html}<h2>7. CEZAİ ŞARTLAR</h2>`
    );
  } else {
    renderedHtml = `${renderedHtml}<h2>ÖDEME ŞEKLİ VE VADE HÜKÜMLERİ</h2>${paymentClause.html}`;
  }

  const renderedText = htmlToStructuredPlainText(renderedHtml);
  return { renderedHtml, renderedText };
}

/**
 * Zengin metin HTML içeriğini temiz, okunabilir düz metne dönüştürür.
 */
export function htmlToStructuredPlainText(html: string): string {
  const clean = sanitizeContractHtml(html);
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return clean
      .replace(/<h[1-4][^>]*>/gi, '\n\n')
      .replace(/<\/h[1-4]>/gi, '\n')
      .replace(/<li[^>]*>/gi, '\n• ')
      .replace(/<p[^>]*>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(clean, 'text/html');
  const lines: string[] = [];

  const walk = (node: Node, listContext?: { ordered: boolean; index: number; depth: number }) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? '').replace(/\s+/g, ' ');
      if (text.trim()) {
        if (lines.length === 0) lines.push(text.trim());
        else lines[lines.length - 1] += text;
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();

    if (tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4') {
      lines.push('');
      lines.push((el.textContent ?? '').trim());
      lines.push('');
      return;
    }
    if (tag === 'HR') {
      lines.push('------------------------------------------------------------');
      return;
    }
    if (tag === 'BR') {
      lines.push('');
      return;
    }
    if (tag === 'P' || tag === 'DIV') {
      const txt = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (txt) {
        lines.push(txt);
        lines.push('');
      }
      return;
    }
    if (tag === 'UL' || tag === 'OL') {
      const ordered = tag === 'OL';
      const depth = (listContext?.depth ?? 0) + 1;
      let idx = 1;
      for (const child of Array.from(el.children)) {
        if (child.tagName.toUpperCase() === 'LI') {
          const indent = '  '.repeat(Math.max(0, depth - 1));
          const prefix = ordered ? `${idx}. ` : '• ';
          // Separate direct text from nested lists
          const nestedLists = Array.from(child.children).filter((c) => {
            const ct = c.tagName.toUpperCase();
            return ct === 'UL' || ct === 'OL';
          });
          const clone = child.cloneNode(true) as HTMLElement;
          clone.querySelectorAll('ul, ol').forEach((n) => n.remove());
          const directText = (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
          if (directText) {
            lines.push(`${indent}${prefix}${directText}`);
          }
          nestedLists.forEach((nl) => walk(nl, { ordered: nl.tagName.toUpperCase() === 'OL', index: 1, depth }));
          idx += 1;
        }
      }
      if (depth === 1) lines.push('');
      return;
    }

    Array.from(el.childNodes).forEach((child) => walk(child, listContext));
  };

  Array.from(doc.body.childNodes).forEach((child) => walk(child));
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Web Crypto SHA-256 ile kesinleşen sözleşme için dijital doğrulama özeti üretir.
 */
export async function computeContractSha256(content: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoder = new TextEncoder();
      const data = encoder.encode(content);
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    }
  } catch {
    // fallback below
  }
  // Deterministic fallback hash when Web Crypto is unavailable
  let h = 2166136261;
  for (let i = 0; i < content.length; i += 1) {
    h ^= content.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `YD-${(h >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

/**
 * Dijital onay zaman damgası için istemci IP / doğrulama etiketi döndürür.
 */
export async function resolveClientAuditIp(): Promise<string> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1600);
    const res = await fetch('https://api.ipify.org?format=json', { signal: controller.signal });
    window.clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as { ip?: string };
      if (data.ip && typeof data.ip === 'string') {
        return data.ip.trim();
      }
    }
  } catch {
    // ignore network/CORS/timeout issues in sandboxed iframe
  }
  return typeof window !== 'undefined' && window.location?.hostname
    ? `Web-Oturum (${window.location.hostname})`
    : 'Doğrulanmış Dijital Oturum';
}

export function getContractStatusLabelTr(status?: string | null, customerApproved?: boolean, carrierApproved?: boolean): string {
  if (status === 'finalized' || (customerApproved && carrierApproved)) {
    return 'Kesinleşti (İhale Dosyasına Kaydedildi)';
  }
  if (status === 'waiting_counterparty' || customerApproved || carrierApproved) {
    return 'Karşı Tarafın Onayı Bekleniyor';
  }
  return 'Dijital Onay Bekleniyor';
}
