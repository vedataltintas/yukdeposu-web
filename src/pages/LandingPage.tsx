import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Truck,
  Package,
  MapPin,
  ShieldCheck,
  MessageSquare,
  Bus,
  Caravan,
  TramFront,
  Ship,
  Plane,
  CheckCircle2,
  Users,
  Building2,
  Award,
  FlaskConical,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LeadForm } from '@/components/LeadForm';
import { QuickDemoLoginSection } from '@/components/QuickDemoLoginSection';
import { SeoHead } from '@/components/SeoHead';
import { RegionalCorridorsSection } from '@/components/RegionalCorridorsSection';
import { SeoFaqSection } from '@/components/SeoFaqSection';
import {
  DEFAULT_SEO_DESCRIPTION,
  DEFAULT_SEO_TITLE,
  buildFaqJsonLd,
  buildOrganizationAndWebSiteJsonLd,
  buildServiceJsonLd,
} from '@/lib/seo-data';
import { statusLabel, vehicleLabel } from '@/lib/constants';
import { isDriverRole } from '@/lib/identifiers';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { apiFetch } from '@/lib/api';

interface PublicLoad {
  id: string;
  title: string;
  vehicleType: string;
  pickupAddress: string;
  deliveryAddress: string;
  weightKg: number | null;
  status: string;
}

export function LandingPage() {
  const { user, role } = useAuth();
  const { lang, t } = useLanguage();
  const { data: openLoads = [] } = useQuery({
    queryKey: ['public-loads'],
    queryFn: () => apiFetch<PublicLoad[]>('/api/public/loads'),
  });

  const VEHICLES = [
    { icon: Bus, label: t('Minibüs', 'Minibus') },
    { icon: Truck, label: t('Kamyonet', 'Pickup Van') },
    { icon: Caravan, label: t('Kamyon', 'Truck') },
    { icon: Truck, label: t('Tır', 'Semi-Truck') },
    { icon: TramFront, label: t('Tren', 'Rail') },
    { icon: Ship, label: t('Gemi', 'Sea Freight') },
    { icon: Plane, label: t('Uçak', 'Air Cargo') },
  ];

  const STATS = [
    { value: '12.500+', label: t('Taşınan Yük', 'Loads Delivered'), icon: Package },
    { value: '3.200+', label: t('Aktif Taşıyıcı', 'Active Carriers'), icon: Truck },
    { value: '8.700+', label: t('Kayıtlı Müşteri', 'Registered Shippers'), icon: Users },
    { value: '%99,4', label: t('Zamanında Teslim', 'On-Time Delivery'), icon: Award },
  ];

  return (
    <>
      <SeoHead
        title={DEFAULT_SEO_TITLE}
        description={DEFAULT_SEO_DESCRIPTION}
        canonicalPath="/"
        robots="index, follow"
        jsonLd={[
          buildOrganizationAndWebSiteJsonLd(),
          buildServiceJsonLd(),
          buildFaqJsonLd(lang),
        ]}
      />
      <section className="gradient-hero relative overflow-hidden bg-[#010c1e] text-brand-foreground">
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0"
        >
          <img
            src="/assets/aistudio/global-lojistik_e5fd7101.png"
            alt="Yük Deposu Türkiye dijital yük borsası — karayolu, denizyolu, demiryolu ve havayolu lojistik ağı"
            fetchPriority="high"
            decoding="async"
            className="h-full w-full object-cover object-center opacity-95"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#010c1e]/35 via-[#010c1e]/30 to-[#010c1e]/65" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_55%_at_50%_48%,rgba(1,12,30,0.32)_0%,transparent_100%)]" />
        </div>

        <div className="container relative z-10 mx-auto px-4 pt-[42px] pb-20 md:pt-[74px] md:pb-28">
          <div className="mx-auto max-w-4xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-[#010c1e]/60 px-3.5 py-1 text-xs font-medium text-white shadow-sm backdrop-blur-xs">
              <ShieldCheck className="h-4 w-4 text-accent shrink-0" />{' '}
              {t('Lisanslı ve sigortalı taşıyıcı ağı', 'Licensed & insured carrier network')}
            </span>
            <h1 className="mt-[58px] text-4xl font-bold leading-tight md:text-6xl [text-shadow:0_2px_20px_rgba(1,12,30,0.95),0_1px_6px_rgba(1,12,30,0.9)]">
              {lang === 'en' ? (
                <>
                  Secure Global <span className="text-accent">Logistics</span> Infrastructure
                </>
              ) : (
                <>
                  Güvenli Küresel <span className="text-accent">Lojistik</span> Altyapı
                </>
              )}
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg text-white/95 md:text-xl [text-shadow:0_2px_16px_rgba(1,12,30,0.95),0_1px_4px_rgba(1,12,30,0.9)]">
              {t(
                'YÜK DEPOSU; karadan denize, demiryolundan havayoluna kadar tüm taşıma modlarında yük sahiplerini doğrulanmış taşıyıcılarla güvenle buluşturur.',
                'YÜK DEPOSU safely connects shippers with verified carriers across road, rail, sea, and air freight.'
              )}
            </p>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" variant="hero" asChild>
                <Link to="/auth">
                  {t('Google ile Giriş / Kayıt', 'Sign In / Register with Google')}
                </Link>
              </Button>
              {!user && (
                <Button
                  size="lg"
                  type="button"
                  variant="outline"
                  className="border-amber-300/60 bg-amber-500/20 text-white hover:bg-amber-500/35"
                  onClick={() => {
                    document
                      .getElementById('demo-incele')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                >
                  <FlaskConical className="h-4 w-4" aria-hidden="true" />
                  {t('Kayıtsız Demo İncele', 'Try Instant Demo')}
                </Button>
              )}
              <Button
                size="lg"
                variant="outline"
                className="border-white/30 bg-[#010c1e]/55 text-white hover:bg-white/20"
                asChild
              >
                <Link to="/ihale">
                  {t('Ters İhale Merkezi', 'Reverse Auction Hub')}
                </Link>
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="border-white/30 bg-[#010c1e]/55 text-white hover:bg-white/20"
                asChild
              >
                <Link to="/talepler">
                  {t('Açık İlanları İncele', 'Browse Open Loads')}
                </Link>
              </Button>
            </div>

            <div className="mx-auto mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-white/85 [text-shadow:0_1px_8px_rgba(1,12,30,0.95)]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-accent" /> {t('KVKK uyumlu', 'GDPR & KVKK compliant')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-accent" /> {t('U-ETDS entegrasyonu', 'U-ETDS integration')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-accent" /> {t('7/24 destek', '24/7 support')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-accent" /> {t('Sigortalı taşıma', 'Insured transit')}
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-border bg-background">
        <div className="container mx-auto grid grid-cols-2 gap-6 px-4 py-12 md:grid-cols-4">
          {STATS.map((s) => (
            <div key={s.label} className="text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <s.icon className="h-6 w-6" />
              </div>
              <div className="text-2xl font-bold tabular-nums md:text-3xl">{s.value}</div>
              <div className="mt-1 text-xs uppercase tracking-wide text-muted-foreground md:text-sm">
                {s.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      <QuickDemoLoginSection variant="landing" />

      {openLoads.length > 0 && (
        <section className="container mx-auto px-4 py-14">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">
                {t('Güncel Açık Yük İlanları', 'Latest Open Load Requests')}
              </h2>
              <p className="text-sm text-muted-foreground">
                {t(
                  'Teklif vermek için giriş yaparak ilan detaylarına ulaşabilirsiniz.',
                  'Sign in to view full details and place bids on open loads.'
                )}
              </p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link to="/talepler">{t('Tümünü Gör', 'View All')}</Link>
            </Button>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {openLoads.slice(0, 6).map((item) => {
              const isOpen = item.status === 'open';
              return (
                <article
                  key={item.id}
                  className="flex flex-col justify-between rounded-xl border border-border bg-card p-5 shadow-card space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        {vehicleLabel(item.vehicleType, lang)}
                        {item.weightKg ? ` · ${item.weightKg} kg` : ''}
                      </span>
                      <span
                        className={`font-medium ${
                          isOpen ? 'text-primary' : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {statusLabel(item.status, lang)}
                      </span>
                    </div>
                    <h3 className="font-semibold text-foreground">{item.title}</h3>
                    <p className="text-xs text-muted-foreground">
                      {item.pickupAddress} → {item.deliveryAddress}
                    </p>
                  </div>
                  {role !== 'musteri' && !isDriverRole(role) && (
                    <div className="pt-1">
                      {isOpen ? (
                        <Button size="sm" className="w-full" asChild>
                          <Link to={user ? '/talepler' : '/auth'}>
                            {t('Teklif Ver', 'Place Bid')}
                          </Link>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled
                          className="w-full opacity-60"
                        >
                          {t('Teklif Ver', 'Place Bid')}
                        </Button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      <section className="bg-secondary py-20">
        <div className="container mx-auto px-4">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              {t('Taşıma Modları', 'Transport Modes')}
            </span>
            <h2 className="mt-2 text-3xl font-bold md:text-4xl">
              {t(
                'Her yük için doğru araç, her mesafe için doğru mod',
                'The right vehicle for every load, the right mode for every route'
              )}
            </h2>
            <p className="mt-4 text-muted-foreground">
              {t(
                'Minibüsten tırlara, şehir içi dağıtımlardan uluslararası sevkiyatlara kadar tüm lojistik ihtiyaçlarınız için tek platform.',
                'From minibuses to semi-trucks, local distribution to international freight—one platform for every logistics operation.'
              )}
            </p>
          </div>

          <div className="mt-12 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-7">
            {VEHICLES.map((v) => (
              <div
                key={v.label}
                className="group flex flex-col items-center gap-2 rounded-xl border border-border bg-card p-4 shadow-card transition-all hover:-translate-y-1 hover:border-primary hover:shadow-brand"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                  <v.icon className="h-7 w-7" />
                </div>
                <span className="text-xs font-medium text-foreground">{v.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container mx-auto px-4 py-20">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-xs font-semibold uppercase tracking-wider text-primary">
            {t('Neden YÜK DEPOSU', 'Why YÜK DEPOSU')}
          </span>
          <h2 className="mt-2 text-3xl font-bold md:text-4xl">
            {t(
              'Kurumsal standartlarda lojistik yönetimi',
              'Enterprise-grade logistics operations'
            )}
          </h2>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {[
            {
              icon: Package,
              title: t('Kolay Yük İlanı', 'Effortless Load Posting'),
              desc: t(
                'Yük bilgilerinizi girin, araç tipini seçin ve ilanınızı saniyeler içinde yayınlayın.',
                'Enter load details, select vehicle type, and publish your shipment request in seconds.'
              ),
            },
            {
              icon: MessageSquare,
              title: t('Rekabetçi Teklifler', 'Competitive Bidding'),
              desc: t(
                'Doğrulanmış birden fazla taşıyıcıdan teklif alın, şeffaf biçimde karşılaştırın.',
                'Receive quotes from verified carriers, rank bids transparently, and negotiate directly.'
              ),
            },
            {
              icon: MapPin,
              title: t('Canlı Takip', 'Live Tracking'),
              desc: t(
                'Yükünüzün konumunu harita üzerinden gerçek zamanlı takip edin.',
                'Monitor your shipment location on the interactive map in real time.'
              ),
            },
          ].map((f) => (
            <article
              key={f.title}
              className="rounded-xl border border-border bg-card p-6 shadow-card transition-shadow hover:shadow-brand"
            >
              <div className="gradient-brand mb-4 flex h-12 w-12 items-center justify-center rounded-lg shadow-brand">
                <f.icon className="h-6 w-6 text-brand-foreground" aria-hidden="true" />
              </div>
              <h3 className="text-lg font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{f.desc}</p>
            </article>
          ))}
        </div>
      </section>

      <RegionalCorridorsSection />

      <SeoFaqSection />

      <section className="container mx-auto px-4 py-20">
        <div className="gradient-hero relative overflow-hidden rounded-3xl px-6 py-16 text-center text-brand-foreground md:px-12">
          <Building2 className="mx-auto h-12 w-12 text-accent" />
          <h2 className="mt-4 text-3xl font-bold md:text-4xl">
            {t('Bize ulaşın, size dönelim', 'Contact us, we will get right back')}
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-white/85">
            {t(
              'Bilgilerinizi bırakın; YÜK DEPOSU ekibi lojistik ihtiyaçlarınız için en uygun çözümü sunmak üzere sizinle iletişime geçsin.',
              'Leave your contact information and the YÜK DEPOSU team will reach out with tailored logistics solutions.'
            )}
          </p>
          <LeadForm />
        </div>
      </section>
    </>
  );
}
