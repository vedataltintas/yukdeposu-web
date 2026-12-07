import React, { useMemo } from 'react';
import { sanitizeContractHtml } from '@/lib/service-contract';

interface SafeContractHtmlViewProps {
  html: string;
  className?: string;
}

function renderDomNode(node: ChildNode, key: string): React.ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }
  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();
  const children = Array.from(el.childNodes).map((child, idx) =>
    renderDomNode(child, `${key}-${idx}`)
  );

  switch (tag) {
    case 'H1':
      return (
        <h1 key={key} className="text-lg font-bold tracking-tight text-foreground mb-3 pb-2 border-b border-border">
          {children}
        </h1>
      );
    case 'H2':
      return (
        <h2 key={key} className="text-sm font-bold text-foreground mt-5 mb-2">
          {children}
        </h2>
      );
    case 'H3':
    case 'H4':
      return (
        <h3 key={key} className="text-xs font-bold text-foreground mt-3 mb-1.5">
          {children}
        </h3>
      );
    case 'P':
      return (
        <p key={key} className="text-xs leading-relaxed text-foreground/90 mb-2">
          {children}
        </p>
      );
    case 'STRONG':
    case 'B':
      return (
        <strong key={key} className="font-semibold text-foreground">
          {children}
        </strong>
      );
    case 'EM':
    case 'I':
      return (
        <em key={key} className="italic text-muted-foreground">
          {children}
        </em>
      );
    case 'U':
      return (
        <u key={key} className="underline">
          {children}
        </u>
      );
    case 'UL':
      return (
        <ul key={key} className="list-disc pl-5 space-y-1 text-xs leading-relaxed text-foreground/90 mb-2.5">
          {children}
        </ul>
      );
    case 'OL':
      return (
        <ol key={key} className="list-decimal pl-5 space-y-1.5 text-xs leading-relaxed text-foreground/90 mb-2.5">
          {children}
        </ol>
      );
    case 'LI':
      return (
        <li key={key} className="pl-0.5">
          {children}
        </li>
      );
    case 'BR':
      return <br key={key} />;
    case 'HR':
      return <hr key={key} className="my-4 border-border" />;
    case 'DIV':
      return (
        <div key={key} className="text-xs leading-relaxed text-foreground/90 mb-1.5">
          {children}
        </div>
      );
    case 'SPAN':
      return <span key={key}>{children}</span>;
    default:
      return <React.Fragment key={key}>{children}</React.Fragment>;
  }
}

/**
 * Temizlenmiş sözleşme HTML içeriğini DOMParser aracılığıyla doğrudan güvenli React elemanlarına dönüştürür.
 * Ham HTML enjeksiyonu (dangerouslySetInnerHTML) kullanmadan zengin metin biçimlendirmesi sağlar.
 */
export function SafeContractHtmlView({ html, className }: SafeContractHtmlViewProps) {
  const rendered = useMemo(() => {
    const clean = sanitizeContractHtml(html);
    if (!clean) return null;
    if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
      return <pre className="whitespace-pre-wrap text-xs font-sans">{clean}</pre>;
    }
    const doc = new DOMParser().parseFromString(clean, 'text/html');
    return Array.from(doc.body.childNodes).map((node, idx) => renderDomNode(node, `root-${idx}`));
  }, [html]);

  return <div className={className}>{rendered}</div>;
}
