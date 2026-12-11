import { Link } from 'react-router-dom';
import { ShieldCheck, Mail, MapPin } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { REGIONAL_CORRIDORS } from '@/lib/seo-data';
import { useLanguage } from '@/hooks/useLanguage';

export function SiteFooter() {
  const { t } = useLanguage();
  const corridorRoutes = REGIONAL_CORRIDORS.filter((c) => c.serviceCategory === 'corridor');
  const vehicleRoutes = REGIONAL_CORRIDORS.filter((c) => c.serviceCategory === 'vehicle');

  return (
    <footer className="border-t border-border bg-card text-foreground pb-20 md:pb-10">
      <div className="container mx-auto px-4 pt-12 pb-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          {/* Brand Summary */}
          <div className="space-y-4">
            <Link to="/" className="inline-flex items-center" aria-label="Yük Deposu Ana Sayfa">
              <Logo />
            </Link>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {t(
                "Türkiye'nin dijital yük borsası ve ters ihale lojistik platformu. Onaylı kamyonet, kamyon ve tır nakliyecilerinden güvenli ve şeffaf teklif alın.",
                "Turkey's digital freight exchange and reverse auction logistics platform. Get transparent bids from verified carriers."
              )}
            </p>
            <div className="space-y-1.5 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                <a href="mailto:destek@yukdeposu.com" className="hover:text-foreground">
                  destek@yukdeposu.com
                </a>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                <span>{t('Türkiye Geneli 81 İl Hizmet Ağı', 'Nationwide 81 Provinces — Turkey')}</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                <span>{t('KVKK & U-ETDS Uyumlu Dijital Altyapı', 'KVKK & U-ETDS Compliant')}</span>
              </div>
            </div>
          </div>

          {/* Regional Freight Corridors */}
          <nav aria-label={t('Popüler Nakliye Hatları', 'Popular Freight Corridors')}>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-foreground">
              {t('Popüler Nakliye Hatları', 'Popular Freight Corridors')}
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
              {corridorRoutes.map((corridor) => (
                <li key={corridor.slug}>
                  <Link
                    to={`/nakliye/${corridor.slug}`}
                    className="transition-colors hover:text-primary"
                  >
                    {corridor.shortLabel}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Services & Fleet */}
          <nav aria-label={t('Lojistik Hizmetleri', 'Logistics Services')}>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-foreground">
              {t('Lojistik Hizmetleri', 'Logistics Services')}
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
              {vehicleRoutes.map((item) => (
                <li key={item.slug}>
                  <Link
                    to={`/nakliye/${item.slug}`}
                    className="transition-colors hover:text-primary"
                  >
                    {item.shortLabel}
                  </Link>
                </li>
              ))}
              <li>
                <Link to="/ihale" className="transition-colors hover:text-primary">
                  {t('Canlı Ters İhale Merkezi', 'Live Reverse Auction Hub')}
                </Link>
              </li>
              <li>
                <Link to="/nakliyeci-kayit" className="transition-colors hover:text-primary">
                  {t('Nakliyeci ve Sürücü Kayıt', 'Carrier & Driver Registration')}
                </Link>
              </li>
              <li>
                <Link to="/surucu-belgeleri" className="transition-colors hover:text-primary">
                  {t('Sürücü Kaydı — İstenen Belgeler', 'Driver Registration — Required Docs')}
                </Link>
              </li>
            </ul>
          </nav>

          {/* Corporate */}
          <nav aria-label={t('Kurumsal Bağlantılar', 'Corporate Links')}>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-foreground">
              {t('Kurumsal', 'Corporate')}
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
              <li>
                <Link to="/nasil-calisir" className="transition-colors hover:text-primary">
                  {t('Nasıl Çalışır?', 'How It Works')}
                </Link>
              </li>
              <li>
                <Link to="/hakkimizda" className="transition-colors hover:text-primary">
                  {t('Hakkımızda', 'About Us')}
                </Link>
              </li>
              <li>
                <Link to="/iletisim" className="transition-colors hover:text-primary">
                  {t('İletişim ve Destek', 'Contact & Support')}
                </Link>
              </li>
              <li>
                <Link to="/auth" className="transition-colors hover:text-primary">
                  {t('Giriş Yap / Kayıt Ol', 'Sign In / Register')}
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row">
          <p>
            © {new Date().getFullYear()} Yük Deposu (yukdeposu.com).{' '}
            {t('Tüm hakları saklıdır.', 'All rights reserved.')}
          </p>
          <p>
            {t(
              'Şehirler arası nakliye, parça yük ve ters ihale dijital yük borsası.',
              'Intercity freight, partial loads, and reverse auction digital freight exchange.'
            )}
          </p>
        </div>
      </div>
    </footer>
  );
}
