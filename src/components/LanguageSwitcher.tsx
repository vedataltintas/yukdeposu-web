import { Globe } from 'lucide-react';
import { useLanguage } from '@/hooks/useLanguage';

interface LanguageSwitcherProps {
  compact?: boolean;
  className?: string;
}

export function LanguageSwitcher({ compact = false, className = '' }: LanguageSwitcherProps) {
  const { lang, setLang, t } = useLanguage();

  return (
    <div
      role="group"
      aria-label={t('Dil seçimi', 'Language selector')}
      className={`inline-flex items-center rounded-lg border border-border bg-muted/65 p-0.5 text-xs shrink-0 ${className}`}
    >
      {!compact && (
        <Globe
          aria-hidden="true"
          className="ml-1.5 mr-1 h-3.5 w-3.5 text-muted-foreground hidden sm:block"
        />
      )}
      <button
        type="button"
        aria-pressed={lang === 'tr'}
        onClick={() => setLang('tr')}
        className={`rounded-md px-2 py-1 font-semibold whitespace-nowrap transition-all ${
          lang === 'tr'
            ? 'bg-card text-foreground shadow-xs'
            : 'text-muted-foreground hover:text-foreground'
        }`}
      >
        TR
      </button>
      <span aria-hidden="true" className="px-0.5 text-[10px] text-border select-none">
        |
      </span>
      <button
        type="button"
        aria-pressed={lang === 'en'}
        onClick={() => setLang('en')}
        className={`rounded-md px-2 py-1 font-semibold whitespace-nowrap transition-all ${
          lang === 'en'
            ? 'bg-card text-foreground shadow-xs'
            : 'text-muted-foreground hover:text-foreground'
        }`}
      >
        EN
      </button>
    </div>
  );
}
