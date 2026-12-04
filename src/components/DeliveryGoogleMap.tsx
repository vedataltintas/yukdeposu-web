import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import type { MapMouseEvent } from '@vis.gl/react-google-maps';
import { Loader2, MapPin, Navigation } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/hooks/useLanguage';

export interface ResolvedDeliveryLocation {
  lat: number;
  lng: number;
  formattedAddress?: string;
}

interface DeliveryGoogleMapProps {
  address: string;
  initialLat?: number | null;
  initialLng?: number | null;
  interactive?: boolean;
  heightClass?: string;
  title?: string;
  onLocationChange?: (location: ResolvedDeliveryLocation | null) => void;
}

const DEFAULT_TR_CENTER = { lat: 39.92077, lng: 32.85411 }; // Ankara, Türkiye

let cachedRuntimeApiKey: string | null = null;

async function resolveMapsApiKey(): Promise<string> {
  const buildKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim();
  if (buildKey) return buildKey;
  if (cachedRuntimeApiKey !== null) return cachedRuntimeApiKey;

  try {
    const res = await fetch('/api/public/maps-config', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { apiKey?: string };
      cachedRuntimeApiKey = data.apiKey?.trim() ?? '';
      return cachedRuntimeApiKey;
    }
  } catch {
    // Fallback to empty string when offline
  }
  cachedRuntimeApiKey = '';
  return '';
}

function DeliveryMapCanvas({
  address,
  initialLat,
  initialLng,
  interactive,
  heightClass,
  title,
  onLocationChange,
}: DeliveryGoogleMapProps) {
  const { lang, t } = useLanguage();
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const [markerRef, marker] = useAdvancedMarkerRef();

  const hasInitialCoords =
    typeof initialLat === 'number' &&
    typeof initialLng === 'number' &&
    Number.isFinite(initialLat) &&
    Number.isFinite(initialLng);

  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    hasInitialCoords ? { lat: initialLat, lng: initialLng } : null
  );
  const [resolvedAddress, setResolvedAddress] = useState<string>(address);
  const [infoOpen, setInfoOpen] = useState<boolean>(true);
  const [searching, setSearching] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Latch last queried address & failed queries to prevent duplicate request loops
  const lastQueriedRef = useRef<string>('');
  const failedQueryRef = useRef<string>('');
  const manuallyPinnedRef = useRef<boolean>(false);

  useEffect(() => {
    if (hasInitialCoords) {
      setCoords({ lat: initialLat, lng: initialLng });
      setResolvedAddress(address);
      setStatusError(null);
      setInfoOpen(true);
    }
  }, [hasInitialCoords, initialLat, initialLng, address]);

  const geocodeAddress = useCallback(
    async (rawQuery: string, force = false) => {
      const trimmed = rawQuery.trim();
      if (trimmed.length < 3) {
        setStatusError(null);
        return;
      }
      if (!force && (trimmed === lastQueriedRef.current || trimmed === failedQueryRef.current)) {
        return;
      }

      lastQueriedRef.current = trimmed;
      setSearching(true);
      setStatusError(null);

      try {
        // 1. Server-side CORS-safe proxy (Geocoding API v4 + Places API New)
        const params = new URLSearchParams({ address: trimmed, lang });
        const res = await fetch(`/api/public/geocode?${params.toString()}`);

        if (res.status === 429) {
          failedQueryRef.current = trimmed;
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setStatusError(
            t(
              'Günlük Google Maps kotasına ulaşıldı.',
              'Daily Google Maps quota reached.'
            )
          );
          return;
        }

        if (res.ok) {
          const data = (await res.json()) as {
            lat?: number;
            lng?: number;
            formattedAddress?: string;
            quotaExceeded?: boolean;
          };
          if (data.quotaExceeded) {
            failedQueryRef.current = trimmed;
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            return;
          }
          if (typeof data.lat === 'number' && typeof data.lng === 'number') {
            const next = { lat: data.lat, lng: data.lng };
            manuallyPinnedRef.current = false;
            failedQueryRef.current = '';
            setCoords(next);
            setResolvedAddress(data.formattedAddress || trimmed);
            setInfoOpen(true);
            onLocationChange?.({
              lat: next.lat,
              lng: next.lng,
              formattedAddress: data.formattedAddress || trimmed,
            });
            return;
          }
        }

        // 2. Fallback: Official Maps JS SDK Places API (New) Place.searchByText
        if (placesLib?.Place?.searchByText) {
          try {
            const { places } = await placesLib.Place.searchByText({
              textQuery: trimmed,
              fields: ['location', 'formattedAddress', 'displayName'],
              region: 'TR',
              language: lang,
              maxResultCount: 1,
            });
            const place = places?.[0];
            if (place?.location) {
              const next = {
                lat: place.location.lat(),
                lng: place.location.lng(),
              };
              const fmt = place.formattedAddress || place.displayName || trimmed;
              manuallyPinnedRef.current = false;
              failedQueryRef.current = '';
              setCoords(next);
              setResolvedAddress(fmt);
              setInfoOpen(true);
              onLocationChange?.({ lat: next.lat, lng: next.lng, formattedAddress: fmt });
              return;
            }
          } catch (sdkErr) {
            const msg = sdkErr instanceof Error ? sdkErr.message : String(sdkErr);
            if (
              msg.includes('RESOURCE_EXHAUSTED') ||
              msg.includes('OVER_QUERY_LIMIT') ||
              msg.includes('429')
            ) {
              failedQueryRef.current = trimmed;
              window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
              setStatusError(
                t(
                  'Günlük Google Maps kotasına ulaşıldı.',
                  'Daily Google Maps quota reached.'
                )
              );
              return;
            }
          }
        }

        failedQueryRef.current = trimmed;
        setStatusError(
          t(
            'Girilen teslimat adresi haritada bulunamadı. Adresi detaylandırın veya haritadan konum seçin.',
            'Delivery address not found on map. Try a more specific address or click on the map.'
          )
        );
      } catch {
        failedQueryRef.current = trimmed;
        setStatusError(
          t(
            'Harita konum sorgulaması sırasında bağlantı hatası oluştu.',
            'Could not resolve delivery address.'
          )
        );
      } finally {
        setSearching(false);
      }
    },
    [lang, onLocationChange, placesLib, t]
  );

  // Debounced geocoding when address changes (or immediate in view mode if no stored coordinates)
  useEffect(() => {
    const trimmed = address.trim();
    if (trimmed.length < 3) {
      if (interactive && !manuallyPinnedRef.current) {
        setCoords(null);
        setResolvedAddress('');
        onLocationChange?.(null);
      }
      return;
    }

    // In view mode, if we already have saved lat/lng coordinates, don't spend an extra geocode call
    if (!interactive && hasInitialCoords) {
      return;
    }

    const delay = interactive ? 650 : 120;
    const timer = window.setTimeout(() => {
      void geocodeAddress(trimmed);
    }, delay);

    return () => window.clearTimeout(timer);
  }, [address, geocodeAddress, hasInitialCoords, interactive, onLocationChange]);

  // Smoothly pan and zoom map when coordinates change
  useEffect(() => {
    if (!map || !coords) return;
    map.panTo(coords);
    const currentZoom = map.getZoom() ?? 6;
    if (currentZoom < 13) {
      map.setZoom(14);
    }
  }, [map, coords]);

  const handleMapClick = (ev: MapMouseEvent) => {
    if (!interactive || !ev.detail.latLng) return;
    const next = { lat: ev.detail.latLng.lat, lng: ev.detail.latLng.lng };
    manuallyPinnedRef.current = true;
    setCoords(next);
    setResolvedAddress(address.trim() || `${next.lat.toFixed(5)}, ${next.lng.toFixed(5)}`);
    setStatusError(null);
    setInfoOpen(true);
    onLocationChange?.({
      lat: next.lat,
      lng: next.lng,
      formattedAddress: address.trim() || undefined,
    });
  };

  const googleMapsLink = coords
    ? `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`
    : address.trim()
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.trim())}`
    : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 text-muted-foreground min-w-0">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="truncate font-medium text-foreground">
            {coords
              ? resolvedAddress || address
              : address.trim().length >= 3
              ? address
              : t(
                  'Teslimat adresi girildiğinde haritada otomatik işaretlenir.',
                  'Delivery address will be pinned automatically once entered.'
                )}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {searching && (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {t('Konum aranıyor...', 'Locating...')}
            </span>
          )}
          {interactive && address.trim().length >= 3 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-xs"
              disabled={searching}
              onClick={() => void geocodeAddress(address, true)}
            >
              <Navigation className="h-3 w-3" />
              {t('Haritada Göster', 'Locate on Map')}
            </Button>
          )}
          {!interactive && googleMapsLink && (
            <a
              href={googleMapsLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted transition-colors"
            >
              <Navigation className="h-3 w-3" />
              {t("Google Haritalar'da Aç", 'Open in Google Maps')}
            </a>
          )}
        </div>
      </div>

      <div
        className={`relative overflow-hidden rounded-lg border border-border bg-muted/30 ${
          heightClass ?? 'h-[280px]'
        } w-full`}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={coords ?? DEFAULT_TR_CENTER}
          defaultZoom={coords ? 14 : 6}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={false}
          fullscreenControl={true}
          onClick={handleMapClick}
          className="h-full w-full"
        >
          {coords && (
            <>
              <AdvancedMarker
                ref={markerRef}
                position={coords}
                title={title || resolvedAddress || address}
                onClick={() => setInfoOpen((prev) => !prev)}
              >
                <Pin
                  background="#dc2626"
                  borderColor="#991b1b"
                  glyphColor="#ffffff"
                  scale={1.15}
                />
              </AdvancedMarker>
              {infoOpen && marker && (
                <InfoWindow
                  anchor={marker}
                  maxWidth={260}
                  onCloseClick={() => setInfoOpen(false)}
                >
                  <div className="space-y-0.5 text-xs text-slate-900">
                    <div className="font-semibold">
                      {title || t('Teslimat Adresi', 'Delivery Address')}
                    </div>
                    <div className="text-slate-600">{resolvedAddress || address}</div>
                  </div>
                </InfoWindow>
              )}
            </>
          )}
        </GoogleMap>
      </div>

      {statusError && (
        <p className="text-xs text-amber-700 dark:text-amber-400">{statusError}</p>
      )}
      {interactive && (
        <p className="text-[11px] text-muted-foreground">
          {coords
            ? t(
                `Teslimat noktası işaretlendi (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}). Hassas ayar için haritada başka bir noktaya tıklayabilirsiniz.`,
                `Delivery pin set (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}). Click anywhere on the map to fine-tune.`
              )
            : t(
                'Teslimat adresini yazın veya harita üzerine tıklayarak teslimat noktasını işaretleyin.',
                'Enter a delivery address or click directly on the map to pin the drop-off point.'
              )}
        </p>
      )}
    </div>
  );
}

export function DeliveryGoogleMap(props: DeliveryGoogleMapProps) {
  const { lang, t } = useLanguage();
  const [apiKey, setApiKey] = useState<string>(
    () => (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? ''
  );
  const [loadingKey, setLoadingKey] = useState<boolean>(!apiKey);

  useEffect(() => {
    if (apiKey) return;
    let active = true;
    void resolveMapsApiKey().then((resolved) => {
      if (!active) return;
      setApiKey(resolved);
      setLoadingKey(false);
    });
    return () => {
      active = false;
    };
  }, [apiKey]);

  if (loadingKey) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg border border-border bg-muted/20 text-xs text-muted-foreground ${
          props.heightClass ?? 'h-[280px]'
        } w-full`}
      >
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        {t('Google Harita yükleniyor...', 'Loading Google Maps...')}
      </div>
    );
  }

  if (!apiKey) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/20 p-4 text-center text-xs text-muted-foreground ${
          props.heightClass ?? 'h-[220px]'
        } w-full`}
      >
        <MapPin className="h-5 w-5 text-muted-foreground/70" />
        <p>
          {t(
            'Google Maps API anahtarı bulunamadı. Lütfen VITE_GOOGLE_MAPS_API_KEY gizli değişkenini yapılandırın.',
            'Google Maps API key not configured. Please set VITE_GOOGLE_MAPS_API_KEY.'
          )}
        </p>
      </div>
    );
  }

  return (
    <APIProvider
      apiKey={apiKey}
      language={lang}
      region="TR"
      libraries={['marker', 'places']}
    >
      <DeliveryMapCanvas {...props} />
    </APIProvider>
  );
}
