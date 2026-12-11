export const SITE_ORIGIN = 'https://yukdeposu.com';
export const SITE_NAME = 'Yük Deposu';
export const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/assets/aistudio/global-lojistik_e5fd7101.png`;
export const SITE_LOGO_URL = `${SITE_ORIGIN}/assets/aistudio/yukdeposu-png_8b5c41fe.png`;

export const DEFAULT_SEO_TITLE =
  "Yük Deposu | Türkiye'nin Dijital Yük Borsası ve Ters İhale Lojistik Platformu";
export const DEFAULT_SEO_DESCRIPTION =
  'Yük Deposu ile yükünüz için onaylı nakliyecilerden ters ihale yöntemiyle en uygun teklifi alın. Şehirler arası nakliye, parça yük taşıma ve güvenli lojistik çözümleri.';

export interface SeoFaqItem {
  id: string;
  questionTr: string;
  answerTr: string;
  questionEn: string;
  answerEn: string;
}

export const SEO_FAQ_ITEMS: SeoFaqItem[] = [
  {
    id: 'nasil-calisir',
    questionTr: 'Yük Deposu Nasıl Çalışır?',
    answerTr:
      'Yük sahipleri saniyeler içinde çıkış-varış adresi, ağırlık, araç tipi ve ihale süresini belirleyerek yük ilanı açar. Evrakları onaylanmış nakliyeciler canlı ters ihale üzerinden rekabetçi fiyat teklifleri sunar. Müşteri en uygun teklifi onayladığında dijital taşıma sözleşmesi oluşturulur ve çift aşamalı QR/PIN doğrulaması ile yükleme-teslimat süreci canlı harita üzerinden takip edilir.',
    questionEn: 'How Does Yük Deposu Work?',
    answerEn:
      'Shippers publish a load request in seconds by entering origin, destination, cargo weight, vehicle type, and auction duration. Verified carriers submit competitive quotes in a live reverse auction. Once accepted, a digital service contract is issued and loading/delivery are tracked live with dual-stage QR/PIN verification.',
  },
  {
    id: 'ters-ihale-nedir',
    questionTr: 'Ters İhale Sistemi Nedir?',
    answerTr:
      'Ters ihale sisteminde nakliyeciler belirlenen geri sayım süresi (15 dakika, 30 dakika, 1 saat veya özel süre) içinde fiyatı aşağı çekerek yarışır. Her yeni teklif mevcut en düşük tekliften en az %2 veya ₺50 daha düşük olmalıdır; son 60 saniyede gelen en düşük tekliflerde adil rekabet için ihale süresi otomatik +1 dakika (Anti-Sniping) uzatılır.',
    questionEn: 'What Is the Reverse Auction System?',
    answerEn:
      'In a reverse auction, carriers compete by lowering their bid during the selected countdown window (15m, 30m, 1h, or custom). Each new bid must beat the lowest quote by at least 2% or ₺50, and last-minute lowest bids within the final 60 seconds automatically extend the timer by +1 minute (anti-sniping).',
  },
  {
    id: 'evrak-dogrulama',
    questionTr: 'Nakliyeci Evrakları Nasıl Doğrulanır?',
    answerTr:
      'Yük Deposu platformunda teklif verebilmek için sürücü ve lojistik firmalarının SRC belgesi, Psikoteknik raporu ve araç Ruhsat / K1-K2 yetki belgelerinin yönetim ekibi tarafından incelenip onaylanması zorunludur. Ayrıca sistem, yalnızca yükün araç tipi (Kamyonet, Panelvan, Kamyon, Tır) ve tonaj kriterine uyan taşıyıcıların teklif vermesine izin verir.',
    questionEn: 'How Are Carrier Documents Verified?',
    answerEn:
      'To bid on Yük Deposu, carriers and drivers must have their SRC license, Psychotechnical certificate, and Vehicle Registration / K1-K2 authority permits approved by our admin team. The system also filters eligibility by matching vehicle type and tonnage/dimensions.',
  },
  {
    id: 'odeme-teslimat-guvenligi',
    questionTr: 'Ödeme ve Teslimat Güvenliği Nasıl Sağlanır?',
    answerTr:
      'Teklif onaylandığında sistem yükleme (Pickup) ve teslimat (Delivery) için iki ayrı benzersiz 6 haneli QR/PIN kodu üretir. Sürücü yükleme anında ilk kodu, teslimat anında ise alıcının ikinci kodunu 500 metre GPS konum doğrulaması ve teslimat fotoğrafı (POD) eşliğinde onaylar. Teslimat doğrulandığında mutabakat ve %95 net taşıyıcı hakedişi otomatik kayda alınır.',
    questionEn: 'How Are Payment and Delivery Security Guaranteed?',
    answerEn:
      'Upon bid acceptance, two unique 6-digit QR/PIN codes are generated for Pickup and Delivery. The driver verifies loading with the Pickup PIN and completes delivery with the recipient Delivery PIN, 500m GPS proximity check, and Proof of Delivery (POD) photo, triggering automated settlement.',
  },
];

export interface RegionalCorridorSeo {
  slug: string;
  shortLabel: string;
  titleTr: string;
  metaTitleTr: string;
  metaDescriptionTr: string;
  heroSubtitleTr: string;
  originCity: string;
  destinationCity: string;
  distanceKm: string;
  estimatedTransit: string;
  recommendedVehicles: string[];
  serviceCategory: 'corridor' | 'vehicle';
  highlightsTr: string[];
  bodyParagraphsTr: string[];
}

export const REGIONAL_CORRIDORS: RegionalCorridorSeo[] = [
  {
    slug: 'istanbul-ankara-nakliye',
    shortLabel: 'İstanbul - Ankara Nakliye',
    titleTr: 'İstanbul - Ankara Nakliye ve Şehirler Arası Yük Taşıma',
    metaTitleTr: 'İstanbul Ankara Nakliye | Ters İhale Yük Taşıma - Yük Deposu',
    metaDescriptionTr:
      'İstanbul - Ankara nakliye ve parça yük taşımacılığında onaylı kamyon, kamyonet ve tır nakliyecilerinden canlı ters ihale ile en uygun fiyatı alın.',
    heroSubtitleTr:
      'İstanbul ve Ankara arasındaki tüm ticari, paletli, parsiyel ve komple yükleriniz için SRC ve K1-K2 onaylı nakliyecilerden dakikalar içinde rekabetçi teklif alın.',
    originCity: 'İstanbul',
    destinationCity: 'Ankara',
    distanceKm: '~450 km',
    estimatedTransit: '6 - 8 Saat',
    recommendedVehicles: ['Panelvan', 'Kamyonet', 'Kamyon (7.5t / 15t)', 'Tır'],
    serviceCategory: 'corridor',
    highlightsTr: [
      'TEM ve Anadolu Otoyolu üzerinden günlük düzenli komple ve parsiyel seferler',
      'İkitelli, Tuzla, Gebze ve Ostim / Sincan OSB kapıdan kapıya teslimat',
      'Çift aşamalı QR/PIN yükleme-teslimat doğrulaması ve canlı GPS takip',
    ],
    bodyParagraphsTr: [
      'İstanbul - Ankara lojistik koridoru Türkiye sanayi ve ticaret hacminin en yoğun hattıdır. Yük Deposu dijital yük borsası sayesinde boş dönüş yapan lisanslı araçlarla anında eşleşerek nakliye maliyetlerinizi %25’e kadar düşürebilirsiniz.',
      'İster tek palet parça yük (parsiyel), ister komple tır sevkiyatı olsun; ters ihale sisteminde sürücüler fiyatı aşağı çekerek yarışır ve tüm süreç dijital taşıma sözleşmesi güvencesiyle kayıt altına alınır.',
    ],
  },
  {
    slug: 'bursa-istanbul-yuk-tasima',
    shortLabel: 'Bursa - İstanbul Yük Taşıma',
    titleTr: 'Bursa - İstanbul Yük Taşıma ve Sanayi Lojistiği',
    metaTitleTr: 'Bursa İstanbul Yük Taşıma | Hızlı Nakliye Teklifi - Yük Deposu',
    metaDescriptionTr:
      'Bursa - İstanbul arası otomotiv, tekstil ve paletli yük taşımacılığı. Onaylı kamyonet ve kamyon filolarından ters ihale ile aynı gün nakliye teklifi alın.',
    heroSubtitleTr:
      'Bursa OSB, Nilüfer ve İnegöl çıkışlı tüm ticari sevkiyatlarınızı Osmangazi Köprüsü üzerinden İstanbul Avrupa ve Anadolu yakasına aynı gün güvenle ulaştırın.',
    originCity: 'Bursa',
    destinationCity: 'İstanbul',
    distanceKm: '~155 km',
    estimatedTransit: '2.5 - 4 Saat',
    recommendedVehicles: ['Panelvan', 'Kamyonet', 'Kamyon (3.5t / 7.5t)', 'Tır'],
    serviceCategory: 'corridor',
    highlightsTr: [
      'Otomotiv yan sanayi, tekstil ve mobilya yüklerine uygun kapalı kasa araçlar',
      'Aynı gün ekspres kamyonet ve paletli parça yük taşıma seçenekleri',
      '500 m GPS konum kontrollü teslimat fotoğrafı (POD) ve anlık bildirim',
    ],
    bodyParagraphsTr: [
      'Bursa ve İstanbul arasındaki yüksek frekanslı üretim tedarik zinciri, hızlı ve kesintisiz araç temini gerektirir. Yük Deposu üzerinden yayınladığınız yük ilanları bölgedeki onaylı taşıyıcılara anlık bildirim olarak ulaşır.',
      'Ters ihale geri sayım sayacı ile şeffaf fiyat rekabeti oluşur; yükünüz araca yüklendiği andan alıcı teslimatına kadar harita üzerinden canlı olarak izlenir.',
    ],
  },
  {
    slug: 'izmir-antalya-parsiyel-yuk',
    shortLabel: 'İzmir - Antalya Parsiyel Yük',
    titleTr: 'İzmir - Antalya Parsiyel Yük ve Ege-Akdeniz Nakliye',
    metaTitleTr: 'İzmir Antalya Parsiyel Yük Taşıma | Nakliye Borsası - Yük Deposu',
    metaDescriptionTr:
      'İzmir - Antalya arası parsiyel (parça) yük, paletli kargo ve soğuk zincir nakliye çözümleri. Onaylı taşıyıcılardan ters ihale ile hemen teklif alın.',
    heroSubtitleTr:
      'İzmir liman ve sanayi bölgelerinden Antalya, Denizli ve Muğla hattına parça yük, komple araç ve soğuk zincir taşımacılığında en uygun navlun teklifleri.',
    originCity: 'İzmir',
    destinationCity: 'Antalya',
    distanceKm: '~460 km',
    estimatedTransit: '6 - 8 Saat',
    recommendedVehicles: ['Kapalı Van / Palet', 'Kamyonet', 'Soğuk Zincir', 'Kamyon'],
    serviceCategory: 'corridor',
    highlightsTr: [
      'Gıda, tarım, turizm ve yapı malzemelerine uygun parsiyel ve frigofirik araçlar',
      'Parça yüklerde yalnızca yükünüzün kapladığı hacim kadar ödeme avantajı',
      'U-ETDS uyumlu dijital hizmet sözleşmesi ve KVKK güvenceli evrak yönetimi',
    ],
    bodyParagraphsTr: [
      'İzmir - Antalya parsiyel yük hattında düzenli hareket eden onaylı taşıyıcılar sayesinde tek palet ya da birkaç koli ticari gönderiniz için komple araç kiralamanıza gerek kalmaz.',
      'Ölçü ve tonaj bilgilerinizi girerek açtığınız ilana yalnızca uygun hacimli araç sahipleri teklif verir; böylece hasarsız ve zamanında teslimat garanti altına alınır.',
    ],
  },
  {
    slug: 'kamyonet-nakliye',
    shortLabel: 'Kamyonet Nakliye',
    titleTr: 'Kamyonet Nakliye ve Şehir İçi / Şehirler Arası Ekspres Taşıma',
    metaTitleTr: 'Kamyonet Nakliye Fiyatları | Hızlı Yük Taşıma - Yük Deposu',
    metaDescriptionTr:
      'Şehir içi ve şehirler arası kamyonet nakliye, panelvan yük taşıma ve ekspres parça yük hizmetleri. SRC belgeli onaylı şoförlerden anında ters ihale teklifi alın.',
    heroSubtitleTr:
      '3.5 tona kadar paletli, kolili veya acil ticari yükleriniz için İstanbul, Ankara, İzmir ve tüm Türkiye genelinde onaylı kamyonet ve panelvan filosu.',
    originCity: 'Türkiye Geneli',
    destinationCity: '81 İl',
    distanceKm: 'Şehir İçi & Şehirler Arası',
    estimatedTransit: 'Aynı Gün / 24 Saat',
    recommendedVehicles: ['Kamyonet', 'Panelvan', 'Kapalı Van / Palet', 'Açık Kasa'],
    serviceCategory: 'vehicle',
    highlightsTr: [
      'Kamyon giriş yasağı olan şehir merkezlerine hızlı erişim avantajı',
      'SRC, Psikoteknik ve K1/K2 belgeleri doğrulanmış profesyonel sürücüler',
      'Komple veya parsiyel kamyonet nakliye için dakikalar içinde canlı fiyat düşüşü',
    ],
    bodyParagraphsTr: [
      'Kamyonet nakliye hizmeti, özellikle dar zamanlı ticari teslimatlar, e-ticaret depo transferleri ve şehir içi dağıtımlar için en hızlı karayolu çözümüdür.',
      'Yük Deposu’nda aracın kasa ölçüleri ve taşıma kapasitesi yükünüzle otomatik eşleştirilir; yükleme ve teslimat anı 6 haneli QR/PIN kodlarıyla güvenceye alınır.',
    ],
  },
  {
    slug: 'tir-yuk-ilanlari',
    shortLabel: 'Tır Yük İlanları',
    titleTr: 'Tır Yük İlanları ve Ağır Ticari Komple Taşımacılık',
    metaTitleTr: 'Güncel Tır Yük İlanları | Dijital Yük Borsası - Yük Deposu',
    metaDescriptionTr:
      'Türkiye geneli güncel tır yük ilanları, 13.60 tenteli/frigo/açık kasa tır ve ağır nakliye talepleri. Doğrulanmış yük sahipleriyle komisyonsuz şeffaf teklif süreci.',
    heroSubtitleTr:
      '13.60 tenteli, açık kasa, sal kasa ve soğuk zincir tırlar için fabrika çıkışlı güncel yük ilanlarını inceleyin, boş dönüşlerinizi kazanca çevirin.',
    originCity: '81 İl Sanayi & Liman',
    destinationCity: 'Yurt İçi & Uluslararası',
    distanceKm: 'Tüm Türkiye Koridorları',
    estimatedTransit: '24 - 48 Saat',
    recommendedVehicles: ['Tır (13.60 Tenteli)', 'Kamyon (15 t)', 'Soğuk Zincir', 'Açık Kasa'],
    serviceCategory: 'vehicle',
    highlightsTr: [
      'Fabrika, liman ve antrepo çıkışlı yüksek tonajlı doğrulanmış tır yük ilanları',
      'Şeffaf ters ihale sıralaması ve teslimat sonrası otomatik %95 net hakediş mutabakatı',
      'Filo sahipleri için araç-sürücü atama ve canlı GPS operasyon yönetimi',
    ],
    bodyParagraphsTr: [
      'Yük Deposu tır yük ilanları ekranı, hem kurumsal yük sahiplerini hem de K1/L1 yetki belgeli lojistik filolarını tek merkezde buluşturur.',
      'Filo yöneticileri birden fazla tır ve sürücüyü panelden yönetebilir, ihaleyi kazandıkları seferleri tek tıkla sürücü mobil ekranına aktararak tüm teslimat belgelerini dijital ortamda arşivleyebilir.',
    ],
  },
  {
    slug: 'ankara-izmir-nakliye',
    shortLabel: 'Ankara - İzmir Nakliye',
    titleTr: 'Ankara - İzmir Nakliye ve Ege Koridoru Yük Taşımacılığı',
    metaTitleTr: 'Ankara İzmir Nakliye | Komple ve Parça Yük - Yük Deposu',
    metaDescriptionTr:
      'Ankara - İzmir nakliye ve parça yük taşıma hizmetleri. Onaylı kamyonet, kamyon ve tır nakliyecilerinden canlı ters ihale ile en uygun teklifi hemen alın.',
    heroSubtitleTr:
      'İç Anadolu sanayi merkezlerinden İzmir liman ve organize sanayi bölgelerine düzenli, sigortalı ve canlı takip edilebilir nakliye seferleri.',
    originCity: 'Ankara',
    destinationCity: 'İzmir',
    distanceKm: '~585 km',
    estimatedTransit: '7 - 9 Saat',
    recommendedVehicles: ['Kamyonet', 'Kamyon (7.5t / 15t)', 'Tır', 'Kapalı Van / Palet'],
    serviceCategory: 'corridor',
    highlightsTr: [
      'Ostim, İvedik ve Başkent OSB çıkışlı yükler için günlük İzmir araç tedariği',
      'İzmir Alsancak ve Aliağa liman bağlantılı ihracat yük taşımacılığı',
      'Dijital hizmet sözleşmesi ve çift aşamalı teslimat doğrulama güvencesi',
    ],
    bodyParagraphsTr: [
      'Ankara - İzmir hattında taşınan makine, yedek parça, ambalaj ve paletli ticari mallar için güvenilir nakliyeci bulmak Yük Deposu ile birkaç dakika sürer.',
      'Ters ihale yöntemiyle farklı taşıyıcıların tekliflerini anlık karşılaştırın, evrakları onaylı en uygun araçla sevkiyatınızı güvenle başlatın.',
    ],
  },
];

export function buildOrganizationAndWebSiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${SITE_ORIGIN}/#organization`,
        name: SITE_NAME,
        alternateName: 'yukdeposu.com',
        url: SITE_ORIGIN,
        logo: {
          '@type': 'ImageObject',
          url: SITE_LOGO_URL,
        },
        description: DEFAULT_SEO_DESCRIPTION,
        areaServed: {
          '@type': 'Country',
          name: 'Turkey',
        },
        contactPoint: [
          {
            '@type': 'ContactPoint',
            contactType: 'customer service',
            email: 'destek@yukdeposu.com',
            availableLanguage: ['Turkish', 'English'],
            areaServed: 'TR',
          },
        ],
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_ORIGIN}/#website`,
        url: SITE_ORIGIN,
        name: SITE_NAME,
        inLanguage: 'tr-TR',
        publisher: {
          '@id': `${SITE_ORIGIN}/#organization`,
        },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${SITE_ORIGIN}/talepler?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  };
}

export function buildServiceJsonLd(params?: {
  name?: string;
  description?: string;
  url?: string;
  areaServed?: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name:
      params?.name ??
      'Şehirler Arası Yük Taşımacılığı, Kamyonet/Kamyon/Tır Nakliye ve Ters İhale Lojistik Hizmetleri',
    serviceType: 'Freight & Logistics Exchange',
    description: params?.description ?? DEFAULT_SEO_DESCRIPTION,
    url: params?.url ?? SITE_ORIGIN,
    provider: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: SITE_ORIGIN,
      logo: SITE_LOGO_URL,
    },
    areaServed: {
      '@type': 'Country',
      name: params?.areaServed ?? 'Turkey',
    },
  };
}

export function buildFaqJsonLd(lang: 'tr' | 'en' = 'tr') {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: SEO_FAQ_ITEMS.map((item) => ({
      '@type': 'Question',
      name: lang === 'en' ? item.questionEn : item.questionTr,
      acceptedAnswer: {
        '@type': 'Answer',
        text: lang === 'en' ? item.answerEn : item.answerTr,
      },
    })),
  };
}

export function buildBreadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: `${SITE_ORIGIN}${item.path}`,
    })),
  };
}
