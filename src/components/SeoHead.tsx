import React, { createContext, useContext, useEffect, useId, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  DEFAULT_OG_IMAGE,
  DEFAULT_SEO_DESCRIPTION,
  DEFAULT_SEO_TITLE,
  REGIONAL_CORRIDORS,
  SITE_NAME,
  SITE_ORIGIN,
} from '@/lib/seo-data';

export interface SeoConfig {
  title?: string;
  description?: string;
  canonicalPath?: string;
  robots?: string;
  ogType?: 'website' | 'article';
  ogImage?: string;
  ogImageAlt?: string;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
}

interface SeoContextValue {
  registerEntry: (id: string, config: SeoConfig) => void;
  unregisterEntry: (id: string) => void;
}

const SeoContext = createContext<SeoContextValue | null>(null);

function upsertMetaTag(
  selectorAttr: 'name' | 'property',
  attrValue: string,
  content: string,
) {
  let el = document.head.querySelector<HTMLMetaElement>(
    `meta[${selectorAttr}="${attrValue}"]`,
  );
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(selectorAttr, attrValue);
    document.head.appendChild(el);
  }
  if (el.getAttribute('content') !== content) {
    el.setAttribute('content', content);
  }
}

function upsertCanonicalLink(href: string) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  if (link.getAttribute('href') !== href) {
    link.setAttribute('href', href);
  }
}

function syncDynamicJsonLd(schemas: Array<Record<string, unknown>>) {
  const existing = document.head.querySelectorAll('script[data-yukdeposu-jsonld="dynamic"]');
  existing.forEach((node) => node.remove());

  for (const schema of schemas) {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-yukdeposu-jsonld', 'dynamic');
    script.textContent = JSON.stringify(schema);
    document.head.appendChild(script);
  }
}

function normalizeCanonicalUrl(canonicalPath?: string): string {
  const raw = canonicalPath ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  const cleanPath = raw.startsWith('/') ? raw : `/${raw}`;
  return `${SITE_ORIGIN}${cleanPath === '//' ? '/' : cleanPath}`;
}

/**
 * React 19-compatible SEO Provider (Helmet-equivalent root wrapper).
 * Aggregates page-level <SeoHead /> declarations and syncs document <head> tags cleanly.
 */
export const SeoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [entries, setEntries] = useState<Array<{ id: string; config: SeoConfig }>>([]);

  const ctx = useMemo<SeoContextValue>(
    () => ({
      registerEntry: (id, config) => {
        setEntries((prev) => {
          const idx = prev.findIndex((e) => e.id === id);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = { id, config };
            return next;
          }
          return [...prev, { id, config }];
        });
      },
      unregisterEntry: (id) => {
        setEntries((prev) => prev.filter((e) => e.id !== id));
      },
    }),
    [],
  );

  useEffect(() => {
    const merged: SeoConfig = {};
    const collectedSchemas: Array<Record<string, unknown>> = [];

    for (const entry of entries) {
      const c = entry.config;
      if (c.title) merged.title = c.title;
      if (c.description) merged.description = c.description;
      if (c.canonicalPath) merged.canonicalPath = c.canonicalPath;
      if (c.robots) merged.robots = c.robots;
      if (c.ogType) merged.ogType = c.ogType;
      if (c.ogImage) merged.ogImage = c.ogImage;
      if (c.ogImageAlt) merged.ogImageAlt = c.ogImageAlt;
      if (c.jsonLd) {
        if (Array.isArray(c.jsonLd)) {
          collectedSchemas.push(...c.jsonLd);
        } else {
          collectedSchemas.push(c.jsonLd);
        }
      }
    }

    const title = merged.title || DEFAULT_SEO_TITLE;
    const description = merged.description || DEFAULT_SEO_DESCRIPTION;
    const robots = merged.robots || 'index, follow';
    const canonicalUrl = normalizeCanonicalUrl(merged.canonicalPath);
    const ogType = merged.ogType || 'website';
    const ogImage = merged.ogImage || DEFAULT_OG_IMAGE;
    const ogImageAlt =
      merged.ogImageAlt ||
      'Yük Deposu Türkiye Dijital Yük Borsası ve Ters İhale Lojistik Platformu';

    document.title = title;
    upsertMetaTag('name', 'description', description);
    upsertMetaTag('name', 'robots', robots);
    upsertCanonicalLink(canonicalUrl);

    // OpenGraph & WhatsApp share cards
    upsertMetaTag('property', 'og:site_name', SITE_NAME);
    upsertMetaTag('property', 'og:type', ogType);
    upsertMetaTag('property', 'og:url', canonicalUrl);
    upsertMetaTag('property', 'og:title', title);
    upsertMetaTag('property', 'og:description', description);
    upsertMetaTag('property', 'og:image', ogImage);
    upsertMetaTag('property', 'og:image:alt', ogImageAlt);

    // Twitter / X cards
    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:title', title);
    upsertMetaTag('name', 'twitter:description', description);
    upsertMetaTag('name', 'twitter:image', ogImage);

    syncDynamicJsonLd(collectedSchemas);
  }, [entries]);

  return <SeoContext.Provider value={ctx}>{children}</SeoContext.Provider>;
};

export const SeoHead: React.FC<SeoConfig> = (props) => {
  const ctx = useContext(SeoContext);
  const id = useId();
  const serialized = JSON.stringify(props);

  useEffect(() => {
    if (!ctx) return;
    ctx.registerEntry(id, props);
    return () => {
      ctx.unregisterEntry(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, id, serialized]);

  return null;
};

const ROUTE_SEO_DEFAULTS: Record<string, SeoConfig> = {
  '/': {
    title: DEFAULT_SEO_TITLE,
    description: DEFAULT_SEO_DESCRIPTION,
    canonicalPath: '/',
    robots: 'index, follow',
  },
  '/ihale': {
    title: 'Canlı Ters İhale Merkezi ve Yük Borsası | Yük Deposu',
    description:
      'Yük Deposu canlı ters ihale merkezi. Onaylı kamyonet, kamyon ve tır nakliyecilerinden anlık rekabetçi teklif alın, navlun maliyetinizi düşürün.',
    canonicalPath: '/ihale',
    robots: 'index, follow',
  },
  '/auth': {
    title: 'Giriş Yap veya Ücretsiz Hesap Oluştur | Yük Deposu',
    description:
      'Yük sahibi, nakliyeci veya sürücü olarak Yük Deposu dijital yük borsasına giriş yapın; hemen yük ilanı açın veya onaylı yük ilanlarına teklif verin.',
    canonicalPath: '/auth',
    robots: 'index, follow',
  },
  '/hakkimizda': {
    title: 'Hakkımızda | Türkiye Dijital Yük Borsası - Yük Deposu',
    description:
      'Yük Deposu, Türkiye genelinde yük sahipleri ile SRC ve K1-K2 belgeli onaylı nakliyecileri güvenli ters ihale teknolojisiyle buluşturan dijital lojistik platformudur.',
    canonicalPath: '/hakkimizda',
    robots: 'index, follow',
  },
  '/nasil-calisir': {
    title: 'Yük Deposu Nasıl Çalışır? Ters İhale ve Teslimat Süreci',
    description:
      'Yük ilanı oluşturma, canlı ters ihale teklif toplama, dijital sözleşme ve çift aşamalı QR/PIN teslimat doğrulama adımlarını inceleyin.',
    canonicalPath: '/nasil-calisir',
    robots: 'index, follow',
  },
  '/iletisim': {
    title: 'İletişim ve 7/24 Lojistik Destek | Yük Deposu',
    description:
      'Yük Deposu kurumsal lojistik destek, nakliyeci evrak doğrulama ve iş ortaklığı talepleriniz için bizimle iletişime geçin.',
    canonicalPath: '/iletisim',
    robots: 'index, follow',
  },
  '/nakliyeci-kayit': {
    title: 'Nakliyeci ve Sürücü Kayıt | Boş Dönüş Yük İlanları - Yük Deposu',
    description:
      'Kamyonet, panelvan, kamyon ve tır sahipleri için ücretsiz nakliyeci kaydı. SRC, Psikoteknik ve K1-K2 belgelerinizi onaylatın, güncel yük ilanlarına teklif verin.',
    canonicalPath: '/nakliyeci-kayit',
    robots: 'index, follow',
  },
  '/surucu-belgeleri': {
    title: 'Sürücü Kaydı İstenen Belgeler | SRC, Psikoteknik, Ruhsat ve K1-K2 - Yük Deposu',
    description:
      'Yük Deposu sürücü ve nakliyeci kaydı için istenen zorunlu belgeler: Ehliyet, SRC 3/4, Psikoteknik raporu, Araç Ruhsatı, K1-K2 yetki belgesi, sigorta ve IBAN bilgileri.',
    canonicalPath: '/surucu-belgeleri',
    robots: 'index, follow',
  },
  '/panel': {
    title: 'Operasyon Paneli | Yük Deposu',
    description: 'Yük Deposu kullanıcı operasyon ve sevkiyat yönetim paneli.',
    canonicalPath: '/panel',
    robots: 'noindex, nofollow',
  },
  '/talepler': {
    title: 'Yük İlanları ve Talepler | Yük Deposu',
    description: 'Yük Deposu aktif yük talepleri, açık ters ihaleler ve sevkiyat takibi.',
    canonicalPath: '/talepler',
    robots: 'noindex, nofollow',
  },
  '/yeni-ilan': {
    title: 'Yeni Yük İlanı Oluştur | Yük Deposu',
    description: 'Yük Deposu üzerinden yeni şehirler arası veya şehir içi yük ilanı yayınlayın.',
    canonicalPath: '/yeni-ilan',
    robots: 'noindex, nofollow',
  },
  '/ilanlarim': {
    title: 'Yük İlanlarım | Yük Deposu',
    description: 'Oluşturduğunuz yük ilanlarını ve gelen taşıyıcı tekliflerini yönetin.',
    canonicalPath: '/ilanlarim',
    robots: 'noindex, nofollow',
  },
  '/gelen-teklifler': {
    title: 'Gelen Teklifler | Yük Deposu',
    description: 'Yük ilanlarınıza gelen en uygun nakliye tekliflerini karşılaştırın.',
    canonicalPath: '/gelen-teklifler',
    robots: 'noindex, nofollow',
  },
  '/tekliflerim': {
    title: 'Verdiğim Teklifler | Yük Deposu',
    description: 'Ters ihalelerde verdiğiniz teklifleri ve canlı sıralamanızı takip edin.',
    canonicalPath: '/tekliflerim',
    robots: 'noindex, nofollow',
  },
  '/sozlesmeler': {
    title: 'Dijital Taşıma Sözleşmeleri | Yük Deposu',
    description: 'Onaylanmış lojistik ve taşıma hizmet sözleşmelerinizi görüntüleyin.',
    canonicalPath: '/sozlesmeler',
    robots: 'noindex, nofollow',
  },
  '/tasiyici': {
    title: 'Filo ve Görev Yönetimi | Yük Deposu',
    description: 'Araç, sürücü ve aktif sefer atamalarınızı tek panelden yönetin.',
    canonicalPath: '/tasiyici',
    robots: 'noindex, nofollow',
  },
  '/filo/atama': {
    title: 'Filo Şoför ve Araç Atama | Yük Deposu',
    description: 'SRC/Psikoteknik ve araç kapasite uyumluluk doğrulamalı filo görev ataması.',
    canonicalPath: '/filo/atama',
    robots: 'noindex, nofollow',
  },
  '/konum': {
    title: 'Canlı Konum Paylaşımı | Yük Deposu',
    description: 'Aktif sevkiyatınız için canlı GPS konum paylaşımını yönetin.',
    canonicalPath: '/konum',
    robots: 'noindex, nofollow',
  },
  '/finans': {
    title: 'Finans Kartları, Yol Masrafları ve Kar/Zarar (P&L) Merkezi | Yük Deposu',
    description:
      'Lojistik şirketleri ve bireysel sürücüler için kurumsal finans kartları, araç/sürücü yol masrafları ve Kar/Zarar (P&L) muhasebe yönetimi.',
    canonicalPath: '/finans',
    robots: 'noindex, nofollow',
  },
};

export const RouteSeoManager: React.FC = () => {
  const { pathname } = useLocation();

  const config = useMemo<SeoConfig>(() => {
    if (pathname.startsWith('/admin')) {
      return {
        title: 'Yönetim Paneli | Yük Deposu',
        description: 'Yük Deposu kurumsal yönetim ve operasyon paneli.',
        canonicalPath: pathname,
        robots: 'noindex, nofollow',
      };
    }

    if (pathname.startsWith('/odeme/') || pathname.startsWith('/checkout/')) {
      return {
        title: 'Emanet (Escrow) Ödeme | Yük Deposu',
        description: 'Yük Deposu BDDK 6493 uyumlu güvenli emanet ödeme ve PIN aktivasyon ekranı.',
        canonicalPath: pathname,
        robots: 'noindex, nofollow',
      };
    }

    if (pathname.startsWith('/nakliye/')) {
      const slug = pathname.replace('/nakliye/', '').replace(/\/$/, '');
      const corridor = REGIONAL_CORRIDORS.find((c) => c.slug === slug);
      if (corridor) {
        return {
          title: corridor.metaTitleTr,
          description: corridor.metaDescriptionTr,
          canonicalPath: `/nakliye/${corridor.slug}`,
          robots: 'index, follow',
        };
      }
    }

    return (
      ROUTE_SEO_DEFAULTS[pathname] ?? {
        title: DEFAULT_SEO_TITLE,
        description: DEFAULT_SEO_DESCRIPTION,
        canonicalPath: pathname || '/',
        robots: 'index, follow',
      }
    );
  }, [pathname]);

  return <SeoHead {...config} />;
};
