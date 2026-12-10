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
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Clock, Loader2, MapPin, Navigation, Route as RouteIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/hooks/useLanguage';

export interface ResolvedDeliveryLocation {
  lat: number;
  lng: number;
  formattedAddress?: string;
  provider?: 'google' | 'nominatim';
}

export interface ComputedRouteSummary {
  distanceMeters: number;
  durationSeconds: number | null;
  encodedPolyline: string | null;
  path?: Array<{ lat: number; lng: number }> | null;
  provider: 'google' | 'osrm' | 'estimate';
}

interface DeliveryGoogleMapProps {
  address: string;
  pickupAddress?: string;
  pickupLocation?: ResolvedDeliveryLocation | null;
  deliveryLocation?: ResolvedDeliveryLocation | null;
  initialLat?: number | null;
  initialLng?: number | null;
  interactive?: boolean;
  heightClass?: string;
  title?: string;
  onLocationChange?: (location: ResolvedDeliveryLocation | null) => void;
  onPickupLocationChange?: (location: ResolvedDeliveryLocation | null) => void;
  onRouteComputed?: (route: ComputedRouteSummary | null) => void;
  onAddressSelect?: (formattedAddress: string) => void;
}

const DEFAULT_TR_CENTER = { lat: 39.92077, lng: 32.85411 }; // Ankara, Türkiye

let cachedRuntimeApiKey: string | null = null;
let inflightKeyRequest: Promise<string> | null = null;

// Cache only COMPLETED route results so cancelled/strict-mode effects never stall
const completedRouteCache = new Map<string, ComputedRouteSummary>();

function normalizeApiKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null') return '';
  return trimmed;
}

async function resolveMapsApiKey(): Promise<string> {
  const buildKey = normalizeApiKey(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);
  if (buildKey) return buildKey;
  if (cachedRuntimeApiKey) return cachedRuntimeApiKey;
  if (inflightKeyRequest) return inflightKeyRequest;

  inflightKeyRequest = (async () => {
    try {
      const res = await fetch('/api/public/maps-config', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { apiKey?: string };
        const resolved = normalizeApiKey(data.apiKey);
        if (resolved) {
          cachedRuntimeApiKey = resolved;
        }
        return resolved;
      }
    } catch {
      // Fallback to empty string when offline without poisoning the cache
    } finally {
      inflightKeyRequest = null;
    }
    return '';
  })();

  return inflightKeyRequest;
}

/**
 * Decodes a Google Encoded Polyline string into lat/lng coordinates.
 */
function decodeEncodedPolyline(encoded: string): Array<{ lat: number; lng: number }> {
  const points: Array<{ lat: number; lng: number }> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const deltaLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += deltaLat;

    result = 0;
    shift = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const deltaLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += deltaLng;

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

function parseDurationSeconds(duration?: string | null): number | null {
  if (!duration) return null;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(duration.trim());
  if (!match) return null;
  const secs = Number(match[1]);
  return Number.isFinite(secs) ? Math.round(secs) : null;
}

function formatDistanceKm(meters: number, lang: 'tr' | 'en'): string {
  const km = meters / 1000;
  return `${km.toLocaleString(lang === 'en' ? 'en-US' : 'tr-TR', {
    minimumFractionDigits: km < 10 ? 1 : 0,
    maximumFractionDigits: 1,
  })} km`;
}

function formatDurationHuman(seconds: number | null, lang: 'tr' | 'en'): string | null {
  if (seconds === null || seconds <= 0) return null;
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) {
    return lang === 'en' ? `${mins} min` : `${mins} dk`;
  }
  if (mins === 0) {
    return lang === 'en' ? `${hours} hr` : `${hours} sa`;
  }
  return lang === 'en' ? `${hours}h ${mins}m` : `${hours} sa ${mins} dk`;
}

function computeHaversineEstimate(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number }
): ComputedRouteSummary {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(destination.lat - origin.lat);
  const dLng = toRad(destination.lng - origin.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(origin.lat)) * Math.cos(toRad(destination.lat)) * Math.sin(dLng / 2) ** 2;
  const straightMeters = 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const roadMeters = Math.round(straightMeters * 1.25);
  const estSeconds = Math.max(60, Math.round((roadMeters / 1000 / 70) * 3600));
  return {
    distanceMeters: roadMeters,
    durationSeconds: estSeconds,
    encodedPolyline: null,
    path: [origin, destination],
    provider: 'estimate',
  };
}

async function fetchOsrmDirectFallback(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  signal: AbortSignal
): Promise<ComputedRouteSummary | null> {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  signal.addEventListener('abort', onParentAbort, { once: true });
  const timer = window.setTimeout(() => controller.abort(), 3500);

  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: Array<[number, number]> };
      }>;
    };
    const first = data.routes?.[0];
    if (typeof first?.distance !== 'number' || !Number.isFinite(first.distance)) return null;
    const coords = Array.isArray(first.geometry?.coordinates)
      ? first.geometry.coordinates
          .filter(
            (pt): pt is [number, number] =>
              Array.isArray(pt) &&
              pt.length >= 2 &&
              typeof pt[0] === 'number' &&
              typeof pt[1] === 'number'
          )
          .map(([lng, lat]) => ({ lat, lng }))
      : [];
    const durationSecs =
      typeof first.duration === 'number' && Number.isFinite(first.duration)
        ? Math.max(60, Math.round(first.duration))
        : Math.max(60, Math.round((first.distance / 1000 / 70) * 3600));
    return {
      distanceMeters: Math.round(first.distance),
      durationSeconds: durationSecs,
      encodedPolyline: null,
      path: coords.length >= 2 ? coords : [origin, destination],
      provider: 'osrm',
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener('abort', onParentAbort);
  }
}

function getRoutePathPoints(
  routeSummary: ComputedRouteSummary | null,
  pickupCoords: { lat: number; lng: number } | null,
  deliveryCoords: { lat: number; lng: number } | null
): Array<{ lat: number; lng: number }> {
  if (routeSummary?.encodedPolyline) {
    const decoded = decodeEncodedPolyline(routeSummary.encodedPolyline);
    if (decoded.length >= 2) return decoded;
  }
  if (routeSummary?.path && routeSummary.path.length >= 2) {
    return routeSummary.path;
  }
  if (pickupCoords && deliveryCoords) {
    return [pickupCoords, deliveryCoords];
  }
  return [];
}

function RouteSummaryBanner({
  routeSummary,
  computingRoute,
  pickupLabel,
  deliveryLabel,
}: {
  routeSummary: ComputedRouteSummary | null;
  computingRoute: boolean;
  pickupLabel?: string;
  deliveryLabel?: string;
}) {
  const { lang, t } = useLanguage();
  if (!routeSummary && !computingRoute) return null;

  const durationLabel = routeSummary
    ? formatDurationHuman(routeSummary.durationSeconds, lang)
    : null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/80 dark:border-blue-800/60 dark:bg-blue-950/30 px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <span className="inline-flex items-center gap-1.5 font-semibold text-blue-900 dark:text-blue-100">
          {computingRoute ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
          ) : (
            <RouteIcon className="h-3.5 w-3.5 text-blue-600" />
          )}
          {computingRoute
            ? t('Rota ve mesafe hesaplanıyor...', 'Calculating driving route & distance...')
            : routeSummary?.provider === 'estimate'
              ? t('Tahmini Karayolu Mesafesi:', 'Estimated Road Distance:')
              : t('Karayolu Rotası:', 'Driving Route:')}
        </span>

        {routeSummary && !computingRoute && (
          <>
            <span className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2 py-0.5 font-bold text-white tabular-nums">
              {formatDistanceKm(routeSummary.distanceMeters, lang)}
            </span>
            {durationLabel && (
              <span className="inline-flex items-center gap-1 font-medium text-blue-900 dark:text-blue-200 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-blue-600" />
                {durationLabel}
              </span>
            )}
          </>
        )}
      </div>

      {(pickupLabel || deliveryLabel) && (
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-blue-900/80 dark:text-blue-200/80">
          {pickupLabel && (
            <span className="inline-flex items-center gap-1 max-w-[180px] truncate">
              <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">
                A
              </span>
              <span className="truncate">{pickupLabel}</span>
            </span>
          )}
          {deliveryLabel && (
            <span className="inline-flex items-center gap-1 max-w-[180px] truncate">
              <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white">
                B
              </span>
              <span className="truncate">{deliveryLabel}</span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Shared resilient route hook:
 * 1. Calls /api/public/route (Google Routes API with 3s timeout -> OSRM driving route -> Haversine × 1.25).
 * 2. Hard client-side timeout (7.5s) + direct OSRM fallback + instant Haversine × 1.25 guarantee.
 * 3. Depends strictly on primitive lat/lng numbers and caches only COMPLETED results so React
 *    StrictMode or re-renders can NEVER leave "Rota ve mesafe hesaplanıyor..." stuck.
 */
function useComputedRoute(
  pickupCoords: { lat: number; lng: number } | null,
  deliveryCoords: { lat: number; lng: number } | null,
  onRouteComputed?: (route: ComputedRouteSummary | null) => void
) {
  const [routeSummary, setRouteSummary] = useState<ComputedRouteSummary | null>(null);
  const [computingRoute, setComputingRoute] = useState(false);

  const onRouteComputedRef = useRef(onRouteComputed);
  onRouteComputedRef.current = onRouteComputed;

  const pLat = pickupCoords?.lat ?? null;
  const pLng = pickupCoords?.lng ?? null;
  const dLat = deliveryCoords?.lat ?? null;
  const dLng = deliveryCoords?.lng ?? null;

  useEffect(() => {
    if (pLat === null || pLng === null || dLat === null || dLng === null) {
      setRouteSummary(null);
      setComputingRoute(false);
      onRouteComputedRef.current?.(null);
      return;
    }

    const origin = { lat: pLat, lng: pLng };
    const destination = { lat: dLat, lng: dLng };
    const routeKey = `${pLat.toFixed(5)},${pLng.toFixed(5)}->${dLat.toFixed(5)},${dLng.toFixed(5)}`;

    const cached = completedRouteCache.get(routeKey);
    if (cached) {
      setRouteSummary(cached);
      setComputingRoute(false);
      onRouteComputedRef.current?.(cached);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const serverTimeoutId = window.setTimeout(() => controller.abort(), 7500);

    setComputingRoute(true);

    void (async () => {
      let resolved: ComputedRouteSummary | null = null;

      try {
        const res = await fetch('/api/public/route', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ origin, destination }),
        });

        if (res.ok) {
          const data = (await res.json()) as {
            distanceMeters?: number;
            duration?: string | null;
            encodedPolyline?: string | null;
            path?: Array<{ lat: number; lng: number }> | null;
            provider?: 'google' | 'osrm' | 'estimate';
          };

          if (typeof data.distanceMeters === 'number' && Number.isFinite(data.distanceMeters)) {
            resolved = {
              distanceMeters: data.distanceMeters,
              durationSeconds: parseDurationSeconds(data.duration),
              encodedPolyline: data.encodedPolyline ?? null,
              path: Array.isArray(data.path) ? data.path : null,
              provider:
                data.provider === 'google'
                  ? 'google'
                  : data.provider === 'osrm'
                    ? 'osrm'
                    : 'estimate',
            };
          }
        }
      } catch {
        // Server proxy timed out or failed — proceed to direct browser OSRM fallback
      } finally {
        window.clearTimeout(serverTimeoutId);
      }

      if (cancelled) return;

      // Direct client OSRM fallback if server proxy did not return a route
      if (!resolved) {
        const fallbackController = new AbortController();
        resolved = await fetchOsrmDirectFallback(origin, destination, fallbackController.signal);
      }

      if (cancelled) return;

      // Final guaranteed instant fallback: Haversine × 1.25
      if (!resolved) {
        resolved = computeHaversineEstimate(origin, destination);
      }

      completedRouteCache.set(routeKey, resolved);
      setRouteSummary(resolved);
      setComputingRoute(false);
      onRouteComputedRef.current?.(resolved);
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(serverTimeoutId);
      controller.abort();
      setComputingRoute(false);
    };
  }, [pLat, pLng, dLat, dLng]);

  return { routeSummary, computingRoute };
}

/**
 * Interactive Leaflet + OpenStreetMap route map with A (Pickup) & B (Delivery) pins,
 * OSRM real highway blue polyline, and automatic fitBounds camera framing.
 */
function OsmRouteMap({
  pickupCoords,
  deliveryCoords,
  pickupLabel,
  deliveryLabel,
  routeSummary,
  interactive,
  heightClass,
  onMapClickPin,
}: {
  pickupCoords: { lat: number; lng: number } | null;
  deliveryCoords: { lat: number; lng: number } | null;
  pickupLabel?: string;
  deliveryLabel?: string;
  routeSummary: ComputedRouteSummary | null;
  interactive?: boolean;
  heightClass?: string;
  onMapClickPin?: (coords: { lat: number; lng: number }) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);
  const onMapClickRef = useRef(onMapClickPin);
  onMapClickRef.current = onMapClickPin;

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [DEFAULT_TR_CENTER.lat, DEFAULT_TR_CENTER.lng],
      zoom: 6,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    overlayLayerRef.current = group;

    const handleClick = (ev: L.LeafletMouseEvent) => {
      if (interactive && onMapClickRef.current) {
        onMapClickRef.current({ lat: ev.latlng.lat, lng: ev.latlng.lng });
      }
    };
    map.on('click', handleClick);

    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(resizeTimer);
      map.off('click', handleClick);
      map.remove();
      mapRef.current = null;
      overlayLayerRef.current = null;
    };
  }, [interactive]);

  // Render A/B pins, blue route polyline, and auto fitBounds
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const makePinIcon = (letter: 'A' | 'B', bg: string, border: string) =>
      L.divIcon({
        className: 'yd-osm-pin',
        html: `<div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9999px;background:${bg};border:2.5px solid ${border};color:#fff;font-weight:700;font-size:13px;box-shadow:0 3px 10px rgba(0,0,0,0.32);">${letter}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });

    const boundsPoints: L.LatLngExpression[] = [];

    // Draw driving route polyline
    const pathPoints = getRoutePathPoints(routeSummary, pickupCoords, deliveryCoords);
    if (pathPoints.length >= 2) {
      const latLngs: L.LatLngExpression[] = pathPoints.map((p) => [p.lat, p.lng]);
      const isEstimate = !routeSummary || routeSummary.provider === 'estimate';
      L.polyline(latLngs, {
        color: '#2563eb',
        weight: 5,
        opacity: 0.92,
        dashArray: isEstimate ? '8 8' : undefined,
      }).addTo(group);
      for (const ll of latLngs) {
        boundsPoints.push(ll);
      }
    }

    if (pickupCoords) {
      const m = L.marker([pickupCoords.lat, pickupCoords.lng], {
        icon: makePinIcon('A', '#16a34a', '#14532d'),
      }).addTo(group);
      if (pickupLabel) {
        m.bindTooltip(`A · ${pickupLabel}`, { direction: 'top', offset: [0, -14] });
      }
      boundsPoints.push([pickupCoords.lat, pickupCoords.lng]);
    }

    if (deliveryCoords) {
      const m = L.marker([deliveryCoords.lat, deliveryCoords.lng], {
        icon: makePinIcon('B', '#dc2626', '#7f1d1d'),
      }).addTo(group);
      if (deliveryLabel) {
        m.bindTooltip(`B · ${deliveryLabel}`, { direction: 'top', offset: [0, -14] });
      }
      boundsPoints.push([deliveryCoords.lat, deliveryCoords.lng]);
    }

    map.invalidateSize();

    if (pickupCoords && deliveryCoords && boundsPoints.length >= 2) {
      const bounds = L.latLngBounds(boundsPoints);
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 15, animate: true });
    } else if (deliveryCoords) {
      map.setView([deliveryCoords.lat, deliveryCoords.lng], 14, { animate: true });
    } else if (pickupCoords) {
      map.setView([pickupCoords.lat, pickupCoords.lng], 14, { animate: true });
    }
  }, [pickupCoords, deliveryCoords, pickupLabel, deliveryLabel, routeSummary]);

  return (
    <div
      ref={containerRef}
      className={`${heightClass ?? 'h-[320px]'} w-full rounded-lg border border-border overflow-hidden z-0`}
    />
  );
}

/**
 * Resilient OpenStreetMap + Leaflet + OSRM fallback map.
 * Used automatically whenever Google Maps JS is unavailable, when Nominatim coordinates are active,
 * or when OSRM highway routing is active (keeps non-Google data off Google Map tiles per ToS).
 */
function NominatimFallbackMap({
  address,
  pickupAddress,
  pickupLocation,
  deliveryLocation,
  initialLat,
  initialLng,
  interactive,
  heightClass,
  title,
  onLocationChange,
  onPickupLocationChange,
  onRouteComputed,
}: DeliveryGoogleMapProps) {
  const { lang, t } = useLanguage();

  const hasInitialCoords =
    typeof initialLat === 'number' &&
    typeof initialLng === 'number' &&
    Number.isFinite(initialLat) &&
    Number.isFinite(initialLng);

  const [deliveryCoords, setDeliveryCoords] = useState<{ lat: number; lng: number } | null>(
    deliveryLocation
      ? { lat: deliveryLocation.lat, lng: deliveryLocation.lng }
      : hasInitialCoords
        ? { lat: initialLat, lng: initialLng }
        : null
  );
  const [pickupCoords, setPickupCoords] = useState<{ lat: number; lng: number } | null>(
    pickupLocation ? { lat: pickupLocation.lat, lng: pickupLocation.lng } : null
  );
  const [resolvedAddress, setResolvedAddress] = useState<string>(address);
  const [resolvedPickup, setResolvedPickup] = useState<string>(pickupAddress ?? '');
  const [searching, setSearching] = useState(false);

  const lastDeliveryQueryRef = useRef<string>('');
  const lastPickupQueryRef = useRef<string>('');

  useEffect(() => {
    if (deliveryLocation) {
      setDeliveryCoords((prev) =>
        prev && prev.lat === deliveryLocation.lat && prev.lng === deliveryLocation.lng
          ? prev
          : { lat: deliveryLocation.lat, lng: deliveryLocation.lng }
      );
      if (deliveryLocation.formattedAddress) setResolvedAddress(deliveryLocation.formattedAddress);
      lastDeliveryQueryRef.current = `${lang}:${address.trim()}`;
    } else if (hasInitialCoords) {
      setDeliveryCoords((prev) =>
        prev && prev.lat === initialLat && prev.lng === initialLng
          ? prev
          : { lat: initialLat, lng: initialLng }
      );
      setResolvedAddress(address);
    }
  }, [deliveryLocation, hasInitialCoords, initialLat, initialLng, address, lang]);

  useEffect(() => {
    if (pickupLocation) {
      setPickupCoords((prev) =>
        prev && prev.lat === pickupLocation.lat && prev.lng === pickupLocation.lng
          ? prev
          : { lat: pickupLocation.lat, lng: pickupLocation.lng }
      );
      if (pickupLocation.formattedAddress) setResolvedPickup(pickupLocation.formattedAddress);
      lastPickupQueryRef.current = `${lang}:${(pickupAddress ?? '').trim()}`;
    }
  }, [pickupLocation, pickupAddress, lang]);

  const geocodeText = useCallback(
    async (rawQuery: string, target: 'pickup' | 'delivery', force = false) => {
      const trimmed = rawQuery.trim();
      const cacheKey = `${lang}:${trimmed}`;
      if (trimmed.length < 3) return;
      const ref = target === 'pickup' ? lastPickupQueryRef : lastDeliveryQueryRef;
      if (!force && cacheKey === ref.current) return;

      ref.current = cacheKey;
      setSearching(true);
      try {
        const params = new URLSearchParams({ address: trimmed, lang });
        const res = await fetch(`/api/public/geocode?${params.toString()}`);
        if (res.ok) {
          const data = (await res.json()) as {
            lat?: number;
            lng?: number;
            formattedAddress?: string;
            provider?: 'google' | 'nominatim';
          };
          if (typeof data.lat === 'number' && typeof data.lng === 'number') {
            const next = { lat: data.lat, lng: data.lng };
            const fmt = data.formattedAddress || trimmed;
            if (target === 'pickup') {
              setPickupCoords(next);
              setResolvedPickup(fmt);
              onPickupLocationChange?.({
                lat: next.lat,
                lng: next.lng,
                formattedAddress: fmt,
                provider: data.provider ?? 'nominatim',
              });
            } else {
              setDeliveryCoords(next);
              setResolvedAddress(fmt);
              onLocationChange?.({
                lat: next.lat,
                lng: next.lng,
                formattedAddress: fmt,
                provider: data.provider ?? 'nominatim',
              });
            }
          }
        }
      } catch {
        // Keep current state silently
      } finally {
        setSearching(false);
      }
    },
    [lang, onLocationChange, onPickupLocationChange]
  );

  useEffect(() => {
    const trimmed = address.trim();
    if (trimmed.length < 3 || deliveryLocation) return;
    if (!interactive && hasInitialCoords) return;

    const timer = window.setTimeout(() => {
      void geocodeText(trimmed, 'delivery');
    }, interactive ? 700 : 120);
    return () => window.clearTimeout(timer);
  }, [address, deliveryLocation, geocodeText, hasInitialCoords, interactive]);

  useEffect(() => {
    const trimmed = (pickupAddress ?? '').trim();
    if (trimmed.length < 3 || pickupLocation) return;
    const timer = window.setTimeout(() => {
      void geocodeText(trimmed, 'pickup');
    }, interactive ? 700 : 180);
    return () => window.clearTimeout(timer);
  }, [pickupAddress, pickupLocation, geocodeText, interactive]);

  const { routeSummary, computingRoute } = useComputedRoute(
    pickupCoords,
    deliveryCoords,
    onRouteComputed
  );

  const handleOsmPinClick = useCallback(
    (next: { lat: number; lng: number }) => {
      setDeliveryCoords(next);
      setResolvedAddress(address.trim() || `${next.lat.toFixed(5)}, ${next.lng.toFixed(5)}`);
      onLocationChange?.({
        lat: next.lat,
        lng: next.lng,
        formattedAddress: address.trim() || undefined,
        provider: 'nominatim',
      });
    },
    [address, onLocationChange]
  );

  const googleDirectionsLink =
    pickupCoords && deliveryCoords
      ? `https://www.google.com/maps/dir/?api=1&origin=${pickupCoords.lat},${pickupCoords.lng}&destination=${deliveryCoords.lat},${deliveryCoords.lng}&travelmode=driving`
      : deliveryCoords
        ? `https://www.google.com/maps/search/?api=1&query=${deliveryCoords.lat},${deliveryCoords.lng}`
        : address.trim()
          ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.trim())}`
          : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 text-muted-foreground min-w-0">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="truncate font-medium text-foreground">
            {pickupCoords && deliveryCoords
              ? `${resolvedPickup || pickupAddress} → ${resolvedAddress || address}`
              : deliveryCoords
                ? resolvedAddress || address
                : pickupCoords
                  ? resolvedPickup || pickupAddress
                  : t(
                      'Alım ve teslimat adresi seçildiğinde haritada rota ve mesafe otomatik hesaplanır.',
                      'Route and distance are calculated automatically once pickup and delivery addresses are selected.'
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
          {interactive && (address.trim().length >= 3 || (pickupAddress ?? '').trim().length >= 3) && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-xs"
              disabled={searching}
              onClick={() => {
                if (pickupAddress && pickupAddress.trim().length >= 3) {
                  void geocodeText(pickupAddress, 'pickup', true);
                }
                if (address.trim().length >= 3) {
                  void geocodeText(address, 'delivery', true);
                }
              }}
            >
              <Navigation className="h-3 w-3" />
              {t('Haritada Göster', 'Locate on Map')}
            </Button>
          )}
          {googleDirectionsLink && (
            <a
              href={googleDirectionsLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted transition-colors"
            >
              <Navigation className="h-3 w-3" />
              {t('Haritada Aç', 'Open Map')}
            </a>
          )}
        </div>
      </div>

      <RouteSummaryBanner
        routeSummary={routeSummary}
        computingRoute={computingRoute}
        pickupLabel={resolvedPickup || pickupAddress}
        deliveryLabel={title || resolvedAddress || address}
      />

      <OsmRouteMap
        pickupCoords={pickupCoords}
        deliveryCoords={deliveryCoords}
        pickupLabel={resolvedPickup || pickupAddress}
        deliveryLabel={title || resolvedAddress || address}
        routeSummary={routeSummary}
        interactive={interactive}
        heightClass={heightClass}
        onMapClickPin={handleOsmPinClick}
      />
    </div>
  );
}

function DeliveryMapCanvas({
  address,
  pickupAddress,
  pickupLocation,
  deliveryLocation,
  initialLat,
  initialLng,
  interactive,
  heightClass,
  title,
  onLocationChange,
  onPickupLocationChange,
  onRouteComputed,
  onRequestFallback,
}: DeliveryGoogleMapProps & { onRequestFallback: () => void }) {
  const { lang, t } = useLanguage();
  const map = useMap();
  const coreLib = useMapsLibrary('core');
  const mapsLib = useMapsLibrary('maps');
  const placesLib = useMapsLibrary('places');
  const [deliveryMarkerRef, deliveryMarker] = useAdvancedMarkerRef();
  const [pickupMarkerRef, pickupMarker] = useAdvancedMarkerRef();

  const hasInitialCoords =
    typeof initialLat === 'number' &&
    typeof initialLng === 'number' &&
    Number.isFinite(initialLat) &&
    Number.isFinite(initialLng);

  const [deliveryCoords, setDeliveryCoords] = useState<{ lat: number; lng: number } | null>(
    deliveryLocation
      ? { lat: deliveryLocation.lat, lng: deliveryLocation.lng }
      : hasInitialCoords
        ? { lat: initialLat, lng: initialLng }
        : null
  );
  const [pickupCoords, setPickupCoords] = useState<{ lat: number; lng: number } | null>(
    pickupLocation ? { lat: pickupLocation.lat, lng: pickupLocation.lng } : null
  );
  const [resolvedDeliveryAddress, setResolvedDeliveryAddress] = useState<string>(address);
  const [resolvedPickupAddress, setResolvedPickupAddress] = useState<string>(pickupAddress ?? '');
  const [deliveryInfoOpen, setDeliveryInfoOpen] = useState<boolean>(true);
  const [pickupInfoOpen, setPickupInfoOpen] = useState<boolean>(false);
  const [searching, setSearching] = useState(false);

  const lastDeliveryQueryRef = useRef<string>('');
  const lastPickupQueryRef = useRef<string>('');
  const failedQueriesRef = useRef<Set<string>>(new Set());
  const manuallyPinnedRef = useRef<boolean>(false);
  const polylineRef = useRef<{ setMap: (m: unknown) => void } | null>(null);

  // Sync externally selected delivery coordinates (from AddressAutocompleteInput)
  useEffect(() => {
    if (deliveryLocation) {
      setDeliveryCoords((prev) =>
        prev && prev.lat === deliveryLocation.lat && prev.lng === deliveryLocation.lng
          ? prev
          : { lat: deliveryLocation.lat, lng: deliveryLocation.lng }
      );
      if (deliveryLocation.formattedAddress) {
        setResolvedDeliveryAddress(deliveryLocation.formattedAddress);
      }
      lastDeliveryQueryRef.current = `${lang}:${address.trim()}`;
      setDeliveryInfoOpen(true);
      if (deliveryLocation.provider === 'nominatim') {
        onRequestFallback();
      }
    } else if (hasInitialCoords) {
      setDeliveryCoords((prev) =>
        prev && prev.lat === initialLat && prev.lng === initialLng
          ? prev
          : { lat: initialLat, lng: initialLng }
      );
      setResolvedDeliveryAddress(address);
      setDeliveryInfoOpen(true);
    }
  }, [deliveryLocation, hasInitialCoords, initialLat, initialLng, address, lang, onRequestFallback]);

  // Sync externally selected pickup coordinates (from AddressAutocompleteInput)
  useEffect(() => {
    if (pickupLocation) {
      setPickupCoords((prev) =>
        prev && prev.lat === pickupLocation.lat && prev.lng === pickupLocation.lng
          ? prev
          : { lat: pickupLocation.lat, lng: pickupLocation.lng }
      );
      if (pickupLocation.formattedAddress) {
        setResolvedPickupAddress(pickupLocation.formattedAddress);
      }
      lastPickupQueryRef.current = `${lang}:${(pickupAddress ?? '').trim()}`;
      if (pickupLocation.provider === 'nominatim') {
        onRequestFallback();
      }
    }
  }, [pickupLocation, pickupAddress, lang, onRequestFallback]);

  useEffect(() => {
    lastDeliveryQueryRef.current = '';
    lastPickupQueryRef.current = '';
    failedQueriesRef.current.clear();
  }, [lang]);

  const geocodeTarget = useCallback(
    async (rawQuery: string, target: 'pickup' | 'delivery', force = false) => {
      const trimmed = rawQuery.trim();
      const cacheKey = `${target}:${lang}:${trimmed}`;
      if (trimmed.length < 3) return;
      const lastRef = target === 'pickup' ? lastPickupQueryRef : lastDeliveryQueryRef;
      if (!force && (cacheKey === lastRef.current || failedQueriesRef.current.has(cacheKey))) {
        return;
      }

      lastRef.current = cacheKey;
      setSearching(true);

      try {
        const params = new URLSearchParams({ address: trimmed, lang });
        const res = await fetch(`/api/public/geocode?${params.toString()}`);

        if (res.ok) {
          const data = (await res.json()) as {
            lat?: number;
            lng?: number;
            formattedAddress?: string;
            provider?: 'google' | 'nominatim';
          };
          if (typeof data.lat === 'number' && typeof data.lng === 'number') {
            const next = { lat: data.lat, lng: data.lng };
            const fmt = data.formattedAddress || trimmed;
            failedQueriesRef.current.delete(cacheKey);
            if (target === 'pickup') {
              setPickupCoords(next);
              setResolvedPickupAddress(fmt);
              onPickupLocationChange?.({
                lat: next.lat,
                lng: next.lng,
                formattedAddress: fmt,
                provider: data.provider ?? 'google',
              });
            } else {
              manuallyPinnedRef.current = false;
              setDeliveryCoords(next);
              setResolvedDeliveryAddress(fmt);
              setDeliveryInfoOpen(true);
              onLocationChange?.({
                lat: next.lat,
                lng: next.lng,
                formattedAddress: fmt,
                provider: data.provider ?? 'google',
              });
            }
            if (data.provider === 'nominatim') {
              onRequestFallback();
            }
            return;
          }
        }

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
              failedQueriesRef.current.delete(cacheKey);
              if (target === 'pickup') {
                setPickupCoords(next);
                setResolvedPickupAddress(fmt);
                onPickupLocationChange?.({
                  lat: next.lat,
                  lng: next.lng,
                  formattedAddress: fmt,
                  provider: 'google',
                });
              } else {
                manuallyPinnedRef.current = false;
                setDeliveryCoords(next);
                setResolvedDeliveryAddress(fmt);
                setDeliveryInfoOpen(true);
                onLocationChange?.({
                  lat: next.lat,
                  lng: next.lng,
                  formattedAddress: fmt,
                  provider: 'google',
                });
              }
              return;
            }
          } catch {
            // Silently ignore SDK failure
          }
        }

        failedQueriesRef.current.add(cacheKey);
      } catch {
        failedQueriesRef.current.add(cacheKey);
      } finally {
        setSearching(false);
      }
    },
    [lang, onLocationChange, onPickupLocationChange, onRequestFallback, placesLib]
  );

  // Debounced geocoding if user types delivery address manually without picking from dropdown
  useEffect(() => {
    const trimmed = address.trim();
    if (trimmed.length < 3) {
      if (interactive && !manuallyPinnedRef.current && !deliveryLocation) {
        setDeliveryCoords(null);
        setResolvedDeliveryAddress('');
        onLocationChange?.(null);
      }
      return;
    }
    if (deliveryLocation) return;
    if (!interactive && hasInitialCoords) return;

    const timer = window.setTimeout(() => {
      void geocodeTarget(trimmed, 'delivery');
    }, interactive ? 850 : 120);
    return () => window.clearTimeout(timer);
  }, [address, deliveryLocation, geocodeTarget, hasInitialCoords, interactive, onLocationChange]);

  // Debounced geocoding if user types pickup address manually without picking from dropdown
  useEffect(() => {
    const trimmed = (pickupAddress ?? '').trim();
    if (trimmed.length < 3) {
      if (interactive && !pickupLocation) {
        setPickupCoords(null);
        setResolvedPickupAddress('');
      }
      return;
    }
    if (pickupLocation) return;

    const timer = window.setTimeout(() => {
      void geocodeTarget(trimmed, 'pickup');
    }, interactive ? 850 : 200);
    return () => window.clearTimeout(timer);
  }, [pickupAddress, pickupLocation, geocodeTarget, interactive]);

  // Compute driving route (Google Routes 3s timeout -> OSRM -> Haversine × 1.25)
  const { routeSummary, computingRoute } = useComputedRoute(
    pickupCoords,
    deliveryCoords,
    onRouteComputed
  );

  // If OSRM third-party route geometry was returned because Google Routes timed out/failed,
  // render on OpenStreetMap/Leaflet so we never overlay third-party routing geometry on Google tiles.
  useEffect(() => {
    if (routeSummary?.provider === 'osrm') {
      onRequestFallback();
    }
  }, [routeSummary?.provider, onRequestFallback]);

  // Draw blue driving route polyline on Google Maps & auto fitBounds to show both A and B
  useEffect(() => {
    if (polylineRef.current) {
      polylineRef.current.setMap(null);
      polylineRef.current = null;
    }
    if (!map) return;

    const pathPoints =
      routeSummary?.provider === 'osrm'
        ? []
        : getRoutePathPoints(routeSummary, pickupCoords, deliveryCoords);

    if (mapsLib && pathPoints.length >= 2) {
      const PolylineCtor = (
        mapsLib as unknown as {
          Polyline?: new (opts: Record<string, unknown>) => { setMap: (m: unknown) => void };
        }
      ).Polyline;

      if (PolylineCtor) {
        const line = new PolylineCtor({
          path: pathPoints,
          geodesic: true,
          strokeColor: '#2563eb',
          strokeOpacity: 0.92,
          strokeWeight: 5,
          map,
        });
        polylineRef.current = line;
      }
    }

    // Frame camera automatically via fitBounds whenever both A and B exist
    if (pickupCoords && deliveryCoords) {
      const LatLngBoundsCtor =
        coreLib?.LatLngBounds ??
        (
          window as unknown as {
            google?: {
              maps?: {
                LatLngBounds?: new () => { extend: (pt: { lat: number; lng: number }) => void };
              };
            };
          }
        ).google?.maps?.LatLngBounds;

      if (LatLngBoundsCtor) {
        const bounds = new LatLngBoundsCtor();
        for (const pt of pathPoints) {
          bounds.extend(pt);
        }
        bounds.extend(pickupCoords);
        bounds.extend(deliveryCoords);
        map.fitBounds(bounds as never, { top: 56, right: 56, bottom: 56, left: 56 });
      }
    } else if (deliveryCoords || pickupCoords) {
      const target = deliveryCoords ?? pickupCoords!;
      map.panTo(target);
      const currentZoom = map.getZoom() ?? 6;
      if (currentZoom < 12) {
        map.setZoom(14);
      }
    }

    return () => {
      if (polylineRef.current) {
        polylineRef.current.setMap(null);
        polylineRef.current = null;
      }
    };
  }, [map, coreLib, mapsLib, pickupCoords, deliveryCoords, routeSummary]);

  const handleMapClick = (ev: MapMouseEvent) => {
    if (!interactive || !ev.detail.latLng) return;
    const next = { lat: ev.detail.latLng.lat, lng: ev.detail.latLng.lng };
    manuallyPinnedRef.current = true;
    setDeliveryCoords(next);
    setResolvedDeliveryAddress(address.trim() || `${next.lat.toFixed(5)}, ${next.lng.toFixed(5)}`);
    setDeliveryInfoOpen(true);
    onLocationChange?.({
      lat: next.lat,
      lng: next.lng,
      formattedAddress: address.trim() || undefined,
      provider: 'google',
    });
  };

  const googleDirectionsLink =
    pickupCoords && deliveryCoords
      ? `https://www.google.com/maps/dir/?api=1&origin=${pickupCoords.lat},${pickupCoords.lng}&destination=${deliveryCoords.lat},${deliveryCoords.lng}&travelmode=driving`
      : deliveryCoords
        ? `https://www.google.com/maps/search/?api=1&query=${deliveryCoords.lat},${deliveryCoords.lng}`
        : address.trim()
          ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.trim())}`
          : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 text-muted-foreground min-w-0">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="truncate font-medium text-foreground">
            {pickupCoords && deliveryCoords
              ? `${resolvedPickupAddress || pickupAddress} → ${resolvedDeliveryAddress || address}`
              : deliveryCoords
                ? resolvedDeliveryAddress || address
                : pickupCoords
                  ? resolvedPickupAddress || pickupAddress
                  : t(
                      'Alım ve teslimat adresi seçildiğinde haritada başlangıç/varış pini ve karayolu rotası çizilir.',
                      'Select pickup and delivery addresses to pin both points and draw the driving route.'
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
          {interactive && (address.trim().length >= 3 || (pickupAddress ?? '').trim().length >= 3) && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-xs"
              disabled={searching}
              onClick={() => {
                if (pickupAddress && pickupAddress.trim().length >= 3) {
                  void geocodeTarget(pickupAddress, 'pickup', true);
                }
                if (address.trim().length >= 3) {
                  void geocodeTarget(address, 'delivery', true);
                }
              }}
            >
              <Navigation className="h-3 w-3" />
              {t('Haritada Göster', 'Locate on Map')}
            </Button>
          )}
          {!interactive && googleDirectionsLink && (
            <a
              href={googleDirectionsLink}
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

      <RouteSummaryBanner
        routeSummary={routeSummary}
        computingRoute={computingRoute}
        pickupLabel={resolvedPickupAddress || pickupAddress}
        deliveryLabel={resolvedDeliveryAddress || address}
      />

      <div
        className={`relative overflow-hidden rounded-lg border border-border bg-muted/30 ${
          heightClass ?? 'h-[300px]'
        } w-full`}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={deliveryCoords ?? pickupCoords ?? DEFAULT_TR_CENTER}
          defaultZoom={deliveryCoords || pickupCoords ? 13 : 6}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={false}
          fullscreenControl={true}
          onClick={handleMapClick}
          className="h-full w-full"
        >
          {pickupCoords && (
            <>
              <AdvancedMarker
                ref={pickupMarkerRef}
                position={pickupCoords}
                title={resolvedPickupAddress || pickupAddress || t('Alım Adresi', 'Pickup Address')}
                onClick={() => setPickupInfoOpen((prev) => !prev)}
              >
                <Pin
                  background="#16a34a"
                  borderColor="#166534"
                  glyphColor="#ffffff"
                  glyph="A"
                  scale={1.15}
                />
              </AdvancedMarker>
              {pickupInfoOpen && pickupMarker && (
                <InfoWindow
                  anchor={pickupMarker}
                  maxWidth={250}
                  onCloseClick={() => setPickupInfoOpen(false)}
                >
                  <div className="space-y-0.5 text-xs text-slate-900">
                    <div className="font-semibold text-emerald-700">
                      {t('Alım Noktası (Başlangıç)', 'Pickup Point (Origin)')}
                    </div>
                    <div className="text-slate-600">{resolvedPickupAddress || pickupAddress}</div>
                  </div>
                </InfoWindow>
              )}
            </>
          )}

          {deliveryCoords && (
            <>
              <AdvancedMarker
                ref={deliveryMarkerRef}
                position={deliveryCoords}
                title={title || resolvedDeliveryAddress || address}
                onClick={() => setDeliveryInfoOpen((prev) => !prev)}
              >
                <Pin
                  background="#dc2626"
                  borderColor="#991b1b"
                  glyphColor="#ffffff"
                  glyph="B"
                  scale={1.15}
                />
              </AdvancedMarker>
              {deliveryInfoOpen && deliveryMarker && (
                <InfoWindow
                  anchor={deliveryMarker}
                  maxWidth={250}
                  onCloseClick={() => setDeliveryInfoOpen(false)}
                >
                  <div className="space-y-0.5 text-xs text-slate-900">
                    <div className="font-semibold text-red-700">
                      {title || t('Teslimat Noktası (Varış)', 'Delivery Point (Destination)')}
                    </div>
                    <div className="text-slate-600">{resolvedDeliveryAddress || address}</div>
                  </div>
                </InfoWindow>
              )}
            </>
          )}
        </GoogleMap>
      </div>

      {interactive && (
        <p className="text-[11px] text-muted-foreground">
          {deliveryCoords
            ? t(
                `Teslimat noktası işaretlendi (${deliveryCoords.lat.toFixed(5)}, ${deliveryCoords.lng.toFixed(5)}). Hassas ayar için haritada başka bir noktaya tıklayabilirsiniz.`,
                `Delivery pin set (${deliveryCoords.lat.toFixed(5)}, ${deliveryCoords.lng.toFixed(5)}). Click anywhere on the map to fine-tune.`
              )
            : t(
                'Alım ve teslimat adreslerini listeden seçin veya harita üzerine tıklayarak teslimat noktasını işaretleyin.',
                'Select pickup and delivery addresses from the dropdown or click on the map to pin the drop-off point.'
              )}
        </p>
      )}
    </div>
  );
}

export function DeliveryGoogleMap(props: DeliveryGoogleMapProps) {
  const { lang, t } = useLanguage();
  const [apiKey, setApiKey] = useState<string>(() =>
    normalizeApiKey(import.meta.env.VITE_GOOGLE_MAPS_API_KEY)
  );
  const [loadingKey, setLoadingKey] = useState<boolean>(!apiKey);
  const [useFallbackMap, setUseFallbackMap] = useState<boolean>(() =>
    Boolean((window as Window & { __gmpFallbackReason?: string }).__gmpFallbackReason)
  );

  useEffect(() => {
    const onFallbackNeeded = () => setUseFallbackMap(true);
    window.addEventListener('gmp-fallback-needed', onFallbackNeeded);
    return () => window.removeEventListener('gmp-fallback-needed', onFallbackNeeded);
  }, []);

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

  const handleRequestFallback = useCallback(() => {
    setUseFallbackMap(true);
  }, []);

  if (loadingKey) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg border border-border bg-muted/20 text-xs text-muted-foreground ${
          props.heightClass ?? 'h-[300px]'
        } w-full`}
      >
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        {t('Harita yükleniyor...', 'Loading map...')}
      </div>
    );
  }

  if (!apiKey || useFallbackMap) {
    return <NominatimFallbackMap {...props} />;
  }

  return (
    <APIProvider
      apiKey={apiKey}
      language={lang}
      region="TR"
      libraries={['core', 'marker', 'places', 'maps']}
    >
      <DeliveryMapCanvas {...props} onRequestFallback={handleRequestFallback} />
    </APIProvider>
  );
}
