import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Package,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import {
  DEMO_PERSONA_LIST,
  getDemoLandingRoute,
  type DemoPersona,
} from '@/lib/demo-session';

interface QuickDemoLoginSectionProps {
  variant?: 'auth' | 'landing';
}

const PERSONA_ICONS: Record<DemoPersona, typeof Package> = {
  shipper: Package,
  carrier: Truck,
  fleet: Building2,
};

const PERSONA_ACCENT_CLASSES: Record<DemoPersona, string> = {
  shipper: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
  carrier: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
  fleet: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
};

export function QuickDemoLoginSection({ variant = 'auth' }: QuickDemoLoginSectionProps) {
  const { enterDemoMode } = useAuth();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busyPersona, setBusyPersona] = useState<DemoPersona | null>(null);

  const handleEnterDemo = async (persona: DemoPersona) => {
    setBusyPersona(persona);
    try {
      await enterDemoMode(persona);
      qc.clear();
      const target = getDemoLandingRoute(persona);
      const item = DEMO_PERSONA_LIST.find((p) => p.persona === persona);
      toast.success(
        t(
          `${item?.badgeTr ?? 'Demo'} oturumu açıldı! Kayıt olmadan sistemi keşfedebilirsiniz.`,
          `${item?.badgeEn ?? 'Demo'} session started! Explore freely without registration.`
        )
      );
      navigate(target);
    } catch {
      toast.error(t('Demo oturumu başlatılamadı.', 'Failed to start demo session.'));
    } finally {
      setBusyPersona(null);
    }
  };

  if (variant === 'auth') {
    return (
      <section
        aria-label={t('Kayıtsız Hızlı Demo Giriş', 'Instant Guest Demo Login')}
        className="w-full max-w-md rounded-2xl border border-primary/25 bg-card p-5 shadow-card"
      >
        <div className="mb-3.5 space-y-1">
          <div className="flex items-center gap-2 text-sm font-bold text-foreground">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <FlaskConical className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>{t('Kayıtsız Hızlı Demo Giriş', 'Instant Guest Demo Login')}</span>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t(
              'E-posta, telefon veya şifre girmeden tek tıkla rolünüzü seçin ve canlı paneli anında deneyimleyin.',
              'Pick a role in one click with no email, phone, or password required and explore the live workspace immediately.'
            )}
          </p>
        </div>

        <div className="space-y-2.5">
          {DEMO_PERSONA_LIST.map((item) => {
            const Icon = PERSONA_ICONS[item.persona];
            const isBusy = busyPersona === item.persona;
            return (
              <button
                key={item.persona}
                type="button"
                disabled={busyPersona !== null}
                onClick={() => void handleEnterDemo(item.persona)}
                className="group flex w-full items-start gap-3 rounded-xl border border-border bg-background p-3 text-left transition-all hover:border-primary/50 hover:bg-primary/[0.03] disabled:opacity-60"
              >
                <div
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${PERSONA_ACCENT_CLASSES[item.persona]}`}
                >
                  {isBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground group-hover:text-primary sm:text-sm">
                      {lang === 'en' ? item.buttonTitleEn : item.buttonTitleTr}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                    {lang === 'en' ? item.descriptionEn : item.descriptionTr}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-border pt-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
            {t('Kayıt formu yok', 'No signup form')}
          </span>
          <span className="inline-flex items-center gap-1">
            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
            {t('SMS/E-posta onayı gerekmez', 'No SMS/Email needed')}
          </span>
          <span className="inline-flex items-center gap-1">
            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
            {t('Onaylı örnek profil', 'Pre-verified sample profile')}
          </span>
        </div>
      </section>
    );
  }

  return (
    <section
      id="demo-incele"
      aria-labelledby="demo-incele-heading"
      className="border-b border-border bg-gradient-to-b from-primary/[0.04] via-background to-background py-14"
    >
      <div className="container mx-auto px-4">
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 rounded-lg border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            {t('Hemen Başla / Demo İncele', 'Get Started / Explore Live Demo')}
          </div>
          <h2
            id="demo-incele-heading"
            className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
          >
            {t('Kayıtsız Hızlı Demo Giriş', 'One-Click Guest Demo Access')}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground sm:text-base">
            {t(
              'Hiçbir kayıt formu doldurmadan, e-posta veya telefon doğrulaması yapmadan tek tıkla 3 farklı rolde Yük Deposu deneyimini test edin.',
              'Experience Yük Deposu across 3 distinct logistics roles in one click — no registration form, email, or phone verification required.'
            )}
          </p>
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {DEMO_PERSONA_LIST.map((item) => {
            const Icon = PERSONA_ICONS[item.persona];
            const isBusy = busyPersona === item.persona;
            return (
              <div
                key={item.persona}
                className="flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-card transition-all hover:border-primary/45 hover:shadow-md"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-xl border ${PERSONA_ACCENT_CLASSES[item.persona]}`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                      {t('Tek Tıkla Giriş', '1-Click Entry')}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-foreground">
                    {lang === 'en' ? item.shortTitleEn : item.shortTitleTr}
                  </h3>
                  <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {lang === 'en' ? item.descriptionEn : item.descriptionTr}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-border/70">
                  <Button
                    type="button"
                    size="sm"
                    className="w-full justify-between font-semibold"
                    disabled={busyPersona !== null}
                    onClick={() => void handleEnterDemo(item.persona)}
                  >
                    <span className="truncate">
                      {isBusy
                        ? t('Demo Başlatılıyor...', 'Starting Demo...')
                        : lang === 'en'
                        ? item.buttonTitleEn
                        : item.buttonTitleTr}
                    </span>
                    {isBusy ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                    ) : (
                      <ArrowRight className="h-4 w-4 shrink-0" />
                    )}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
