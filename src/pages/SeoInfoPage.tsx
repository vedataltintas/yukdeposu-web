import { Link, useParams, Navigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileCheck2,
  Mail,
  MapPin,
  Route,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SeoHead } from '@/components/SeoHead';
import { SeoFaqSection } from '@/components/SeoFaqSection';
import { LeadForm } from '@/components/LeadForm';
import {
  REGIONAL_CORRIDORS,
  SITE_ORIGIN,
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  buildServiceJsonLd,
} from '@/lib/seo-data';
import { useLanguage } from '@/hooks/useLanguage';
import { useAuth } from '@/hooks/useAuth';

export function CorridorLandingPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const { t } = useLanguage();

  const corridor = REGIONAL_CORRIDORS.find((c) => c.slug === slug);
  if (!corridor) {
    return <Navigate to="/" replace />;
  }

  const related = REGIONAL_CORRIDORS.filter((c) => c.slug !== corridor.slug);
  const canonicalPath = `/nakliye/${corridor.slug}`;

  return (
    <div className="bg-background">
      <SeoHead
        title={corridor.metaTitleTr}
        description={corridor.metaDescriptionTr}
        canonicalPath={canonicalPath}
        robots="index, follow"
        jsonLd={[
          buildServiceJsonLd({
            name: corridor.titleTr,
            description: corridor.metaDescriptionTr,
            url: `${SITE_ORIGIN}${canonicalPath}`,
            areaServed: `${corridor.originCity} - ${corridor.destinationCity}, Turkey`,
          }),
          buildBreadcrumbJsonLd([
            { name: 'Ana Sayfa', path: '/' },
            { name: corridor.shortLabel, path: canonicalPath },
          ]),
        ]}
      />

      <section className="gradient-hero text-brand-foreground">
        <div className="container mx-auto px-4 py-14 md:py-20">
          <nav
            aria-label="Breadcrumb"
            className="mb-6 flex flex-wrap items-center gap-1.5 text-xs text-white/75"
          >
            <Link to="/" className="hover:text-white">
              {t('Ana Sayfa', 'Home')}
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="text-white font-medium">{corridor.shortLabel}</span>
          </nav>

          <div className="max-w-3xl">
            <h1 className="text-3xl font-bold leading-tight md:text-5xl">{corridor.titleTr}</h1>
            <p className="mt-4 text-base leading-relaxed text-white/90 md:text-lg">
              {corridor.heroSubtitleTr}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button size="lg" variant="hero" asChild>
                <Link to={user ? '/yeni-ilan' : '/auth'}>
                  {t('Ücretsiz Yük İlanı Aç', 'Post a Free Load')}
                </Link>
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="border-white/30 bg-[#010c1e]/55 text-white hover:bg-white/20"
                asChild
              >
                <Link to="/ihale">{t('Canlı Ters İhaleleri Gör', 'View Live Auctions')}</Link>
              </Button>
            </div>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-xs">
              <div className="flex items-center gap-2 text-xs text-white/75">
                <MapPin className="h-4 w-4 text-accent" aria-hidden="true" />
                {t('Güzergah Kapsamı', 'Route Coverage')}
              </div>
              <p className="mt-1 text-base font-semibold text-white">
                {corridor.originCity} → {corridor.destinationCity}
              </p>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-xs">
              <div className="flex items-center gap-2 text-xs text-white/75">
                <Route className="h-4 w-4 text-accent" aria-hidden="true" />
                {t('Mesafe / Kapsam', 'Distance / Scope')}
              </div>
              <p className="mt-1 text-base font-semibold text-white">{corridor.distanceKm}</p>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-xs">
              <div className="flex items-center gap-2 text-xs text-white/75">
                <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
                {t('Tahmini Transit Süresi', 'Estimated Transit')}
              </div>
              <p className="mt-1 text-base font-semibold text-white">{corridor.estimatedTransit}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="container mx-auto grid gap-10 px-4 py-14 lg:grid-cols-3">
        <article className="space-y-6 lg:col-span-2">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">
              {corridor.shortLabel} {t('Operasyon Avantajları', 'Operational Advantages')}
            </h2>
            <div className="mt-4 space-y-4 text-base leading-relaxed text-muted-foreground">
              {corridor.bodyParagraphsTr.map((paragraph, idx) => (
                <p key={idx}>{paragraph}</p>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card p-6 shadow-card">
            <h3 className="text-lg font-semibold">
              {t('Bu Hatta Sunulan Standart Güvenceler', 'Included Service Guarantees')}
            </h3>
            <ul className="mt-4 space-y-3">
              {corridor.highlightsTr.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm text-foreground">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </article>

        <aside className="space-y-6">
          <div className="rounded-2xl border border-border bg-card p-6 shadow-card">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Truck className="h-5 w-5 text-primary" aria-hidden="true" />
              {t('Uygun Araç Tipleri', 'Recommended Vehicles')}
            </h2>
            <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
              {corridor.recommendedVehicles.map((v) => (
                <li key={v} className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
                  {v}
                </li>
              ))}
            </ul>
            <Button className="mt-6 w-full" asChild>
              <Link to={user ? '/yeni-ilan' : '/auth'}>
                {t('Hemen Teklif Topla', 'Start Collecting Bids')}
              </Link>
            </Button>
          </div>

          <nav
            aria-label={t('Diğer Lojistik Koridorları', 'Other Logistics Corridors')}
            className="rounded-2xl border border-border bg-secondary/40 p-6"
          >
            <h2 className="text-base font-semibold">
              {t('Diğer Popüler Hatlar', 'Other Popular Routes')}
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {related.map((item) => (
                <li key={item.slug}>
                  <Link
                    to={`/nakliye/${item.slug}`}
                    className="flex items-center justify-between text-muted-foreground transition-colors hover:text-primary"
                  >
                    <span>{item.shortLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </aside>
      </section>

      <SeoFaqSection />
    </div>
  );
}

interface CorporateSeoPageProps {
  mode: 'about' | 'how-it-works' | 'contact' | 'carrier-register';
}

export function CorporateSeoPage({ mode }: CorporateSeoPageProps) {
  const { lang, t } = useLanguage();
  const { user } = useAuth();

  if (mode === 'how-it-works') {
    const steps = [
      {
        title: t('1. Yük İlanını Yayınlayın', '1. Publish Your Load'),
        desc: t(
          'Alım ve teslimat adreslerini Google Places destekli arama ile seçin; tonaj, araç tipi (Kamyonet, Panelvan, Kamyon, Tır) ve ters ihale süresini belirleyin.',
          'Choose origin and destination addresses, cargo weight, vehicle class, and auction countdown duration.'
        ),
      },
      {
        title: t('2. Onaylı Nakliyeciler Yarışsın', '2. Verified Carriers Compete'),
        desc: t(
          'Yalnızca SRC, Psikoteknik ve K1/K2 belgeleri Admin tarafından onaylanmış ve araç tipi uygun taşıyıcılar canlı ters ihalede fiyatı aşağı çekerek teklif verir.',
          'Only admin-verified carriers whose vehicles match your load criteria submit competing lower bids.'
        ),
      },
      {
        title: t('3. Çift Aşamalı QR/PIN ile Güvenli Teslimat', '3. Dual-Stage QR/PIN Delivery'),
        desc: t(
          'Seçtiğiniz teklif ile dijital sözleşme oluşur. Yükleme (Pickup) ve Teslimat (Delivery) anları 6 haneli QR/PIN, GPS kontrolü ve teslimat fotoğrafı ile doğrulanır.',
          'Digital contract is issued automatically, and both Pickup and Delivery are verified with 6-digit QR/PIN codes, GPS checks, and POD photos.'
        ),
      },
    ];

    return (
      <div className="bg-background">
        <SeoHead
          title="Yük Deposu Nasıl Çalışır? Ters İhale ve Teslimat Süreci"
          description="Yük ilanı oluşturma, canlı ters ihale teklif toplama, dijital sözleşme ve çift aşamalı QR/PIN teslimat doğrulama adımlarını inceleyin."
          canonicalPath="/nasil-calisir"
          robots="index, follow"
          jsonLd={[
            buildFaqJsonLd(lang),
            buildBreadcrumbJsonLd([
              { name: 'Ana Sayfa', path: '/' },
              { name: 'Nasıl Çalışır?', path: '/nasil-calisir' },
            ]),
          ]}
        />
        <section className="gradient-hero text-brand-foreground py-14 md:py-20">
          <div className="container mx-auto px-4 max-w-4xl">
            <h1 className="text-3xl font-bold md:text-5xl">
              {t('Yük Deposu Nasıl Çalışır?', 'How Does Yük Deposu Work?')}
            </h1>
            <p className="mt-4 text-base text-white/90 md:text-lg">
              {t(
                'Yük sahipleri ve lisanslı taşıyıcılar için uçtan uca şeffaf, hızlı ve güvenli dijital yük borsası iş akışı.',
                'An end-to-end transparent, fast, and secure digital freight exchange workflow for shippers and licensed carriers.'
              )}
            </p>
          </div>
        </section>

        <section className="container mx-auto px-4 py-14">
          <div className="grid gap-6 md:grid-cols-3">
            {steps.map((step) => (
              <article
                key={step.title}
                className="rounded-2xl border border-border bg-card p-6 shadow-card"
              >
                <h2 className="text-lg font-semibold text-foreground">{step.title}</h2>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{step.desc}</p>
              </article>
            ))}
          </div>
          <div className="mt-10 flex flex-wrap gap-3">
            <Button size="lg" asChild>
              <Link to={user ? '/yeni-ilan' : '/auth'}>
                {t('İlk Yük İlanınızı Oluşturun', 'Create Your First Load')}
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link to="/ihale">{t('Ters İhale Merkezine Git', 'Open Reverse Auction Hub')}</Link>
            </Button>
          </div>
        </section>

        <SeoFaqSection />
      </div>
    );
  }

  if (mode === 'carrier-register') {
    return (
      <div className="bg-background">
        <SeoHead
          title="Nakliyeci ve Sürücü Kayıt | Boş Dönüş Yük İlanları - Yük Deposu"
          description="Kamyonet, panelvan, kamyon ve tır sahipleri için ücretsiz nakliyeci kaydı. SRC, Psikoteknik ve K1-K2 belgelerinizi onaylatın, güncel yük ilanlarına teklif verin."
          canonicalPath="/nakliyeci-kayit"
          robots="index, follow"
          jsonLd={[
            buildServiceJsonLd({
              name: 'Nakliyeci ve Filo Kayıt — Dijital Yük Borsası',
              url: `${SITE_ORIGIN}/nakliyeci-kayit`,
            }),
            buildBreadcrumbJsonLd([
              { name: 'Ana Sayfa', path: '/' },
              { name: 'Nakliyeci Kayıt', path: '/nakliyeci-kayit' },
            ]),
          ]}
        />
        <section className="gradient-hero text-brand-foreground py-14 md:py-20">
          <div className="container mx-auto px-4 max-w-4xl">
            <h1 className="text-3xl font-bold md:text-5xl">
              {t(
                'Nakliyeci ve Sürücü Kaydı — Boş Dönüşlere Son Verin',
                'Carrier & Driver Registration — Eliminate Empty Return Trips'
              )}
            </h1>
            <p className="mt-4 text-base text-white/90 md:text-lg">
              {t(
                'Kamyonet, panelvan, kamyon ve 13.60 tır filonuzla Türkiye genelindeki doğrulanmış yük ilanlarına anında teklif verin, %95 net hakediş güvencesiyle kazancınızı artırın.',
                'Bid instantly on verified loads across Turkey with your vans, trucks, and semis with 95% net settlement.'
              )}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button size="lg" variant="hero" asChild>
                <Link to="/auth">
                  {t('Ücretsiz Nakliyeci Hesabı Oluştur', 'Create Free Carrier Account')}
                </Link>
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="border-white/30 bg-[#010c1e]/55 text-white hover:bg-white/20"
                asChild
              >
                <Link to="/surucu-belgeleri">
                  {t('İstenen Sürücü Belgeleri', 'Required Driver Documents')}
                </Link>
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="border-white/30 bg-[#010c1e]/55 text-white hover:bg-white/20"
                asChild
              >
                <Link to="/ihale">{t('Açık Yük İhalelerini İncele', 'Browse Open Auctions')}</Link>
              </Button>
            </div>
          </div>
        </section>

        <section className="container mx-auto px-4 py-14">
          <div className="grid gap-6 md:grid-cols-3">
            <article className="rounded-2xl border border-border bg-card p-6 shadow-card">
              <FileCheck2 className="h-8 w-8 text-primary" aria-hidden="true" />
              <h2 className="mt-4 text-lg font-semibold">
                {t('Hızlı Evrak Onayı', 'Fast Document Approval')}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {t(
                  'SRC, Psikoteknik ve Ruhsat / K1-K2 belgelerinizi panelden yükleyin; onay sonrası tüm uygun yük ilanlarına anında teklif verin.',
                  'Upload your SRC, Psychotechnical, and K1/K2 documents directly from your dashboard to start bidding.'
                )}
              </p>
            </article>
            <article className="rounded-2xl border border-border bg-card p-6 shadow-card">
              <Truck className="h-8 w-8 text-primary" aria-hidden="true" />
              <h2 className="mt-4 text-lg font-semibold">
                {t('Araç Tipine Göre Akıllı Eşleştirme', 'Smart Vehicle Matching')}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {t(
                  'Yalnızca aracınızın tonaj ve kasa tipine uygun yükleri görüntüleyin; filo yöneticileri için çoklu araç ve şoför atama desteği.',
                  'See loads matched to your exact vehicle capacity with multi-driver dispatch tools for fleet owners.'
                )}
              </p>
            </article>
            <article className="rounded-2xl border border-border bg-card p-6 shadow-card">
              <ShieldCheck className="h-8 w-8 text-primary" aria-hidden="true" />
              <h2 className="mt-4 text-lg font-semibold">
                {t('Dijital Sözleşme ve Güvenceli Hakediş', 'Digital Contracts & Settlement')}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {t(
                  'Her sefer dijital taşıma sözleşmesi ve çift aşamalı QR/PIN teslimat kaydı ile korunur; teslimat sonrası mutabakat otomatik oluşur.',
                  'Every trip is backed by a digital transport contract and dual-stage QR/PIN delivery confirmation.'
                )}
              </p>
            </article>
          </div>
        </section>

        <SeoFaqSection />
      </div>
    );
  }

  if (mode === 'contact') {
    return (
      <div className="bg-background">
        <SeoHead
          title="İletişim ve 7/24 Lojistik Destek | Yük Deposu"
          description="Yük Deposu kurumsal lojistik destek, nakliyeci evrak doğrulama ve iş ortaklığı talepleriniz için bizimle iletişime geçin."
          canonicalPath="/iletisim"
          robots="index, follow"
          jsonLd={buildBreadcrumbJsonLd([
            { name: 'Ana Sayfa', path: '/' },
            { name: 'İletişim', path: '/iletisim' },
          ])}
        />
        <section className="gradient-hero text-brand-foreground py-14 md:py-20">
          <div className="container mx-auto px-4 max-w-4xl">
            <h1 className="text-3xl font-bold md:text-5xl">
              {t('İletişim ve 7/24 Lojistik Destek', 'Contact & 24/7 Logistics Support')}
            </h1>
            <p className="mt-4 text-base text-white/90 md:text-lg">
              {t(
                'Kurumsal nakliye çözümleri, filo entegrasyonu ve destek talepleriniz için ekibimize ulaşın.',
                'Reach out to our team for enterprise freight solutions, fleet onboarding, and support.'
              )}
            </p>
            <div className="mt-6 flex flex-wrap gap-6 text-sm text-white/90">
              <span className="inline-flex items-center gap-2">
                <Mail className="h-4 w-4 text-accent" aria-hidden="true" />
                destek@yukdeposu.com
              </span>
              <span className="inline-flex items-center gap-2">
                <MapPin className="h-4 w-4 text-accent" aria-hidden="true" />
                {t('Türkiye Geneli 81 İl', 'All 81 Provinces, Turkey')}
              </span>
            </div>
          </div>
        </section>

        <section className="container mx-auto px-4 py-14">
          <div className="gradient-hero rounded-3xl px-6 py-12 text-center text-brand-foreground md:px-12">
            <h2 className="text-2xl font-bold md:text-3xl">
              {t('Bize Mesaj Bırakın', 'Send Us a Message')}
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-white/85">
              {t(
                'İletişim bilgilerinizi bırakın; lojistik uzmanlarımız en kısa sürede sizi arasın.',
                'Leave your contact details and our logistics specialists will reach out promptly.'
              )}
            </p>
            <LeadForm />
          </div>
        </section>
      </div>
    );
  }

  // mode === 'about'
  return (
    <div className="bg-background">
      <SeoHead
        title="Hakkımızda | Türkiye Dijital Yük Borsası - Yük Deposu"
        description="Yük Deposu, Türkiye genelinde yük sahipleri ile SRC ve K1-K2 belgeli onaylı nakliyecileri güvenli ters ihale teknolojisiyle buluşturan dijital lojistik platformudur."
        canonicalPath="/hakkimizda"
        robots="index, follow"
        jsonLd={buildBreadcrumbJsonLd([
          { name: 'Ana Sayfa', path: '/' },
          { name: 'Hakkımızda', path: '/hakkimizda' },
        ])}
      />
      <section className="gradient-hero text-brand-foreground py-14 md:py-20">
        <div className="container mx-auto px-4 max-w-4xl">
          <h1 className="text-3xl font-bold md:text-5xl">
            {t('Yük Deposu Hakkında', 'About Yük Deposu')}
          </h1>
          <p className="mt-4 text-base text-white/90 md:text-lg">
            {t(
              'Türkiye lojistik sektörünü dijital ters ihale, doğrulanmış taşıyıcı ağı ve canlı teslimat güvenliği ile yeniden tanımlıyoruz.',
              'Redefining freight logistics in Turkey with digital reverse auctions, verified carrier networks, and live delivery security.'
            )}
          </p>
        </div>
      </section>

      <section className="container mx-auto max-w-4xl space-y-8 px-4 py-14">
        <article className="space-y-4">
          <h2 className="text-2xl font-bold">
            {t('Misyonumuz ve Dijital Lojistik Vizyonumuz', 'Our Mission & Vision')}
          </h2>
          <p className="text-base leading-relaxed text-muted-foreground">
            {t(
              'Yük Deposu (yukdeposu.com), şehirler arası nakliye, parça yük (parsiyel) ve komple araç taşımacılığında geleneksel telefon trafiğini ve fiyat belirsizliğini ortadan kaldırmak için geliştirilmiş yeni nesil bir dijital yük borsasıdır.',
              'Yük Deposu (yukdeposu.com) is a next-generation digital freight exchange built to eliminate fragmented phone negotiations and opaque freight pricing across Turkey.'
            )}
          </p>
          <p className="text-base leading-relaxed text-muted-foreground">
            {t(
              'Platformumuzda tüm taşıyıcı ve sürücüler SRC, Psikoteknik ve K1/K2 yetki belgeleri kontrol edilerek onaylanır. Canlı ters ihale mekanizması, Anti-Sniping kuralı ve çift aşamalı QR/PIN teslimat doğrulama sistemi sayesinde hem yük sahipleri hem de nakliyeciler için adil ve ölçülebilir bir operasyon standardı sunuyoruz.',
              'Every carrier is verified for SRC, Psychotechnical, and K1/K2 permits. Through live reverse auctions, anti-sniping protection, and dual-stage QR/PIN delivery verification, we guarantee a fair, auditable standard for shippers and carriers alike.'
            )}
          </p>
        </article>

        <div className="grid gap-5 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-card p-5 shadow-card">
            <Users className="h-6 w-6 text-primary" aria-hidden="true" />
            <h3 className="mt-3 font-semibold">3.200+ {t('Onaylı Taşıyıcı', 'Verified Carriers')}</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {t('81 ilde aktif kamyonet, kamyon ve tır ağı.', 'Active nationwide fleet across 81 provinces.')}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-5 shadow-card">
            <ShieldCheck className="h-6 w-6 text-primary" aria-hidden="true" />
            <h3 className="mt-3 font-semibold">{t('KVKK & U-ETDS Uyumlu', 'KVKK & U-ETDS Ready')}</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {t('Kurumsal veri güvenliği ve dijital sözleşme arşivi.', 'Enterprise data protection and digital contract archive.')}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-5 shadow-card">
            <Truck className="h-6 w-6 text-primary" aria-hidden="true" />
            <h3 className="mt-3 font-semibold">%99,4 {t('Zamanında Teslim', 'On-Time Rate')}</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {t('Canlı GPS takibi ve QR/PIN teslimat doğrulaması.', 'Live GPS tracking and QR/PIN proof of delivery.')}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
