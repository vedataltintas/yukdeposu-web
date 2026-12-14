import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { FlaskConical, LogOut, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { useCurrency } from '@/hooks/useCurrency';
import { DEMO_PERSONAS } from '@/lib/demo-session';

export function DemoModeBanner() {
  const { isDemo, demoPersona, demoBalanceTry, exitDemoMode } = useAuth();
  const { lang, t } = useLanguage();
  const { formatWhole } = useCurrency();
  const navigate = useNavigate();
  const qc = useQueryClient();

  if (!isDemo || !demoPersona) return null;

  const descriptor = DEMO_PERSONAS[demoPersona];
  const formattedBalance =
    typeof demoBalanceTry === 'number' ? formatWhole(demoBalanceTry) : null;

  const handleCreateRealAccount = async () => {
    await exitDemoMode();
    qc.clear();
    navigate('/auth?mode=register');
  };

  const handleExitDemo = async () => {
    await exitDemoMode();
    qc.clear();
    toast.info(t('Demo oturumu sonlandırıldı.', 'Demo session ended.'));
    navigate('/');
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="z-50 w-full border-b border-amber-300/80 bg-amber-50/95 text-amber-950 backdrop-blur-sm dark:border-amber-800/80 dark:bg-amber-950/95 dark:text-amber-100"
    >
      <div className="container mx-auto flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-900 dark:bg-amber-400/20 dark:text-amber-200">
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            {lang === 'en' ? descriptor.badgeEn : descriptor.badgeTr}
          </span>
          <p className="leading-snug font-medium">
            {t(
              'Şu an Kayıtsız Demo Modunda geziniyorsunuz. Gerçek ilan yayınlamak veya ödeme işlemi yapmak için ücretsiz hesap oluşturabilirsiniz.',
              'You are currently browsing in Guest Demo Mode. Create a free account to publish live loads or make real payments.'
            )}
            {formattedBalance && (
              <span className="ml-2 hidden whitespace-nowrap text-[11px] font-semibold text-amber-800/90 dark:text-amber-300 xl:inline">
                · {t('Örnek Bakiye', 'Sample Balance')}: {formattedBalance}
              </span>
            )}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Button
            type="button"
            size="sm"
            onClick={handleCreateRealAccount}
            className="h-7 bg-amber-600 px-2.5 text-[11px] font-semibold text-white hover:bg-amber-700"
          >
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            {t('Gerçek Hesap Oluştur', 'Create Real Account')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleExitDemo}
            className="h-7 border-amber-400/80 bg-white/70 px-2.5 text-[11px] font-semibold text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-900/40 dark:text-amber-100 dark:hover:bg-amber-900"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            {t('Demo Çıkış', 'Exit Demo')}
          </Button>
        </div>
      </div>
    </div>
  );
}
