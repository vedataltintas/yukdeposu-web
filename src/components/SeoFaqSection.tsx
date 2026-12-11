import { useState } from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';
import { SEO_FAQ_ITEMS } from '@/lib/seo-data';
import { useLanguage } from '@/hooks/useLanguage';

interface SeoFaqSectionProps {
  className?: string;
}

export function SeoFaqSection({ className = '' }: SeoFaqSectionProps) {
  const { lang, t } = useLanguage();
  const [openId, setOpenId] = useState<string>(SEO_FAQ_ITEMS[0]?.id ?? '');

  return (
    <section
      aria-labelledby="seo-faq-heading"
      className={`border-t border-border bg-secondary/40 py-16 md:py-20 ${className}`}
    >
      <div className="container mx-auto px-4">
        <div className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            {t('Sıkça Sorulan Sorular', 'Frequently Asked Questions')}
          </span>
          <h2 id="seo-faq-heading" className="mt-2 text-3xl font-bold tracking-tight md:text-4xl">
            {t('Yük Deposu Hakkında Merak Edilenler', 'Everything About Yük Deposu')}
          </h2>
          <p className="mt-3 text-sm text-muted-foreground md:text-base">
            {t(
              'Dijital yük borsası, ters ihale kuralları, nakliyeci belge doğrulama ve QR/PIN teslimat güvenliği süreçlerimiz.',
              'Learn how our digital freight exchange, reverse auction rules, carrier document verification, and QR/PIN delivery security work.'
            )}
          </p>
        </div>

        <div className="mx-auto mt-10 max-w-3xl divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-card">
          {SEO_FAQ_ITEMS.map((item) => {
            const isOpen = openId === item.id;
            const question = lang === 'en' ? item.questionEn : item.questionTr;
            const answer = lang === 'en' ? item.answerEn : item.answerTr;
            const panelId = `faq-panel-${item.id}`;
            const buttonId = `faq-button-${item.id}`;

            return (
              <article key={item.id} className="bg-card">
                <h3 className="m-0">
                  <button
                    id={buttonId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenId(isOpen ? '' : item.id)}
                    className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left text-base font-semibold text-foreground transition-colors hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>{question}</span>
                    <ChevronDown
                      aria-hidden="true"
                      className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-primary' : ''
                      }`}
                    />
                  </button>
                </h3>
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  hidden={!isOpen}
                  className="px-6 pb-5 text-sm leading-relaxed text-muted-foreground"
                >
                  {answer}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
