import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, MapPin, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/hooks/useLanguage';
import type { ResolvedDeliveryLocation } from '@/components/DeliveryGoogleMap';

interface AutocompleteSuggestion {
  id: string;
  placeId?: string;
  mainText: string;
  secondaryText: string;
  fullText: string;
  provider: 'google' | 'nominatim';
  lat?: number;
  lng?: number;
}

interface AddressAutocompleteInputProps {
  id: string;
  value: string;
  onChange: (nextValue: string) => void;
  onSelectLocation: (loc: ResolvedDeliveryLocation) => void;
  placeholder?: string;
  required?: boolean;
  pinVariant?: 'pickup' | 'delivery';
  isPinned?: boolean;
}

export function AddressAutocompleteInput({
  id,
  value,
  onChange,
  onSelectLocation,
  placeholder,
  required,
  pinVariant = 'delivery',
  isPinned = false,
}: AddressAutocompleteInputProps) {
  const { lang, t } = useLanguage();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const suppressFetchRef = useRef(false);

  const [suggestions, setSuggestions] = useState<AutocompleteSuggestion[]>([]);
  const [provider, setProvider] = useState<'google' | 'nominatim' | 'none'>('none');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // 300ms debounced autocomplete fetch (Google Places API New -> Nominatim Türkiye fallback)
  useEffect(() => {
    const trimmed = value.trim();
    if (trimmed.length < 3) {
      setSuggestions([]);
      setOpen(false);
      setLoading(false);
      return;
    }

    if (suppressFetchRef.current) {
      suppressFetchRef.current = false;
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ q: trimmed, lang });
        const res = await fetch(`/api/public/autocomplete?${params.toString()}`);
        if (cancelled) return;
        if (res.ok) {
          const data = (await res.json()) as {
            provider?: 'google' | 'nominatim' | 'none';
            suggestions?: Array<{
              id: string;
              placeId?: string;
              mainText?: string;
              secondaryText?: string;
              fullText: string;
              lat?: number;
              lng?: number;
            }>;
          };
          const resolvedProvider =
            data.provider === 'google'
              ? 'google'
              : data.provider === 'nominatim'
                ? 'nominatim'
                : 'none';
          const items: AutocompleteSuggestion[] = (data.suggestions ?? [])
            .filter((s) => Boolean(s.fullText))
            .slice(0, 6)
            .map((s) => ({
              id: s.id,
              placeId: s.placeId,
              mainText: s.mainText || s.fullText,
              secondaryText: s.secondaryText || '',
              fullText: s.fullText,
              provider: resolvedProvider === 'google' ? 'google' : 'nominatim',
              lat: typeof s.lat === 'number' ? s.lat : undefined,
              lng: typeof s.lng === 'number' ? s.lng : undefined,
            }));

          setProvider(resolvedProvider);
          setSuggestions(items);
          setActiveIndex(-1);
          setOpen(items.length > 0);
        } else {
          setSuggestions([]);
          setOpen(false);
        }
      } catch {
        if (!cancelled) {
          setSuggestions([]);
          setOpen(false);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value, lang]);

  const handleSelect = async (item: AutocompleteSuggestion) => {
    suppressFetchRef.current = true;
    setOpen(false);
    setSuggestions([]);
    onChange(item.fullText);

    // Direct coordinates available (OpenStreetMap Nominatim Türkiye)
    if (typeof item.lat === 'number' && typeof item.lng === 'number') {
      onSelectLocation({
        lat: item.lat,
        lng: item.lng,
        formattedAddress: item.fullText,
        provider: item.provider,
      });
      return;
    }

    // Resolve coordinates for Google Places suggestion via server proxy (CORS-safe)
    setResolving(true);
    try {
      if (item.placeId) {
        const params = new URLSearchParams({ placeId: item.placeId, lang });
        const detailRes = await fetch(`/api/public/place-details?${params.toString()}`);
        if (detailRes.ok) {
          const detail = (await detailRes.json()) as {
            lat?: number;
            lng?: number;
            formattedAddress?: string;
            provider?: 'google' | 'nominatim';
          };
          if (typeof detail.lat === 'number' && typeof detail.lng === 'number') {
            const fmt = detail.formattedAddress || item.fullText;
            suppressFetchRef.current = true;
            onChange(fmt);
            onSelectLocation({
              lat: detail.lat,
              lng: detail.lng,
              formattedAddress: fmt,
              provider: detail.provider ?? 'google',
            });
            return;
          }
        }
      }

      // Fallback geocode by fullText (Google Geocoding v4 -> Nominatim Türkiye)
      const gParams = new URLSearchParams({ address: item.fullText, lang });
      const gRes = await fetch(`/api/public/geocode?${gParams.toString()}`);
      if (gRes.ok) {
        const gData = (await gRes.json()) as {
          lat?: number;
          lng?: number;
          formattedAddress?: string;
          provider?: 'google' | 'nominatim';
        };
        if (typeof gData.lat === 'number' && typeof gData.lng === 'number') {
          onSelectLocation({
            lat: gData.lat,
            lng: gData.lng,
            formattedAddress: gData.formattedAddress || item.fullText,
            provider: gData.provider ?? 'google',
          });
        }
      }
    } catch {
      // Keep user's selected text without throwing
    } finally {
      setResolving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && suggestions[activeIndex]) {
      e.preventDefault();
      void handleSelect(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const pinColorClass =
    pinVariant === 'pickup' ? 'text-emerald-600' : 'text-red-600';

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <MapPin
          className={`pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 ${pinColorClass}`}
        />
        <Input
          id={id}
          required={required}
          value={value}
          autoComplete="off"
          onFocus={() => {
            if (suggestions.length > 0) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="pl-8 pr-8"
        />
        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {loading || resolving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
          ) : isPinned ? (
            <CheckCircle2
              className={`h-3.5 w-3.5 ${pinVariant === 'pickup' ? 'text-emerald-600' : 'text-primary'}`}
              aria-label={t('Haritada işaretlendi', 'Pinned on map')}
            />
          ) : value.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setSuggestions([]);
                setOpen(false);
              }}
              className="text-muted-foreground hover:text-foreground"
              aria-label={t('Temizle', 'Clear')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {open && suggestions.length > 0 && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full z-40 mt-1 max-h-72 overflow-y-auto rounded-lg border border-border bg-card shadow-lg divide-y divide-border/60"
        >
          <div className="sticky top-0 z-10 flex items-center justify-between bg-muted/85 backdrop-blur-xs px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
            <span>
              {provider === 'google'
                ? t('Adres Önerileri (Google Places)', 'Address Suggestions (Google Places)')
                : t('Adres Önerileri (Türkiye)', 'Address Suggestions (Turkey)')}
            </span>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                setOpen(false);
              }}
              className="text-[11px] text-primary hover:underline"
            >
              {t('Kapat', 'Close')}
            </button>
          </div>
          {suggestions.map((item, index) => {
            const isActive = index === activeIndex;
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={isActive}
                onMouseDown={(e) => {
                  // Prevent input blur before selection fires
                  e.preventDefault();
                  void handleSelect(item);
                }}
                onMouseEnter={() => setActiveIndex(index)}
                className={`w-full px-3 py-2.5 text-left text-xs transition-colors flex items-start gap-2.5 ${
                  isActive ? 'bg-primary/10' : 'hover:bg-muted/70'
                }`}
              >
                <MapPin className={`h-3.5 w-3.5 mt-0.5 shrink-0 ${pinColorClass}`} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-foreground truncate">
                    {item.mainText}
                  </span>
                  {item.secondaryText && (
                    <span className="block text-[11px] text-muted-foreground truncate">
                      {item.secondaryText}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
