import { Link } from 'react-router-dom';
import { ArrowRight, MapPinned, Truck, Route } from 'lucide-react';
import { REGIONAL_CORRIDORS } from '@/lib/seo-data';
import { useLanguage } from '@/hooks/useLanguage';
import { Button } from '@/components/ui/button';

export function RegionalCorridorsSection() {
  const { t } = useLanguage();

  return (
    <section
      aria-labelledby="regional-corridors-heading"
      className="border-t border-border bg-background py-16 md:py-20"
    >
      <div className="container mx-auto px-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
              <MapPinned className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Türkiye Lojistik Ağı', 'Turkey Logistics Corridors')}
            </span>
            <h2
              id="regional-corridors-heading"
              className="mt-2 text-3xl font-bold tracking-tight md:text-4xl"
            >
              {t(
                'Popüler Nakliye Hatları ve Araç Hizmetleri',
                'Popular Freight Corridors & Fleet Services'
              )}
            </h2>
            <p className="mt-3 text-sm text-muted-foreground md:text-base">
              {t(
                'İstanbul, Ankara, İzmir, Bursa ve Antalya başta olmak üzere 81 ilde komple tır, kamyonet ve parsiyel yük taşımacılığı için onaylı taşıyıcılardan canlı teklif alın.',
                'Get instant reverse-auction bids from verified carriers across Istanbul, Ankara, Izmir, Bursa, Antalya, and all 81 provinces.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to="/ihale">{t('Canlı Ters İhaleler', 'Live Reverse Auctions')}</Link>
            </Button>
            <Button size="sm" asChild>
              <Link to="/nakliyeci-kayit">{t('Nakliyeci Kayıt', 'Carrier Registration')}</Link>
            </Button>
          </div>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {REGIONAL_CORRIDORS.map((corridor) => (
            <article
              key={corridor.slug}
              className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-card transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-brand"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 font-medium text-primary">
                    {corridor.serviceCategory === 'vehicle' ? (
                      <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Route className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {corridor.distanceKm}
                  </span>
                  <span>{corridor.estimatedTransit}</span>
                </div>

                <h3 className="mt-3 text-lg font-semibold text-foreground group-hover:text-primary transition-colors">
                  <Link to={`/nakliye/${corridor.slug}`} className="focus-visible:outline-none">
                    {corridor.shortLabel}
                  </Link>
                </h3>

                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {corridor.heroSubtitleTr}
                </p>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {corridor.recommendedVehicles.slice(0, 3).map((vehicle) => (
                    <span
                      key={vehicle}
                      className="rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground"
                    >
                      {vehicle}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-border">
                <Link
                  to={`/nakliye/${corridor.slug}`}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                >
                  {t('Hat detayları ve teklif al', 'Route details & get quote')}
                  <ArrowRight
                    aria-hidden="true"
                    className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                  />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
