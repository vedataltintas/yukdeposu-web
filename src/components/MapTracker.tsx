import { useState, useEffect, useCallback, useRef } from "react";
import { AlertCircle, RefreshCw, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/hooks/useLanguage";

interface MarkerInput {
  lat: number;
  lng: number;
  label?: string;
  color?: "blue" | "green" | "orange";
}

export function MapTracker({
  markers,
  center,
  className,
}: {
  markers: MarkerInput[];
  center?: [number, number];
  className?: string;
}) {
  const { t } = useLanguage();
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [retryKey, setRetryKey] = useState(0);
  const loadDoneRef = useRef(false);

  const [lat, lng] = center ?? (markers[0] ? [markers[0].lat, markers[0].lng] : [39.92, 32.85]);
  const delta = markers.length ? 0.18 : 4;
  const bbox = [lng - delta, lat - delta, lng + delta, lat + delta].join(",");
  const marker = markers[0] ? `&marker=${markers[0].lat},${markers[0].lng}` : "";
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik${marker}`;

  const handleRetry = useCallback(() => {
    setHasError(false);
    setIsLoading(true);
    setRetryKey((k) => k + 1);
  }, []);

  useEffect(() => {
    loadDoneRef.current = false;
    setIsLoading(true);
    setHasError(false);

    const timeout = setTimeout(() => {
      if (!loadDoneRef.current) {
        setHasError(true);
        setIsLoading(false);
      }
    }, 8000);

    return () => clearTimeout(timeout);
  }, [retryKey, src]);

  if (hasError) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-4 bg-muted/40 p-6 text-center ${className ?? "h-[400px] w-full rounded-lg border border-border"}`}
      >
        <div className="rounded-full bg-destructive/10 p-4">
          <AlertCircle className="h-8 w-8 text-destructive" />
        </div>
        <div className="space-y-1">
          <h3 className="text-lg font-semibold">
            {t("Harita yüklenemedi", "Map failed to load")}
          </h3>
          <p className="max-w-sm text-sm text-muted-foreground">
            {t(
              "Harita servisine şu an ulaşılamıyor. İnternet bağlantınızı kontrol edin veya daha sonra tekrar deneyin.",
              "The map service is currently unavailable. Please check your connection and try again."
            )}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleRetry}>
          <RefreshCw className="mr-2 h-4 w-4" />
          {t("Tekrar dene", "Retry")}
        </Button>
      </div>
    );
  }

  return (
    <div className={`relative ${className ?? "h-[400px] w-full rounded-lg border border-border"}`}>
      {isLoading && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-muted/30">
          <MapPin className="h-8 w-8 animate-bounce text-primary" />
          <span className="text-sm text-muted-foreground">
            {t("Harita yükleniyor…", "Loading map…")}
          </span>
        </div>
      )}
      <iframe
        key={retryKey}
        title={t("Canlı konum haritası", "Live location map")}
        src={src}
        className="h-full min-h-[320px] w-full rounded-lg"
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        onLoad={() => {
          loadDoneRef.current = true;
          setIsLoading(false);
        }}
        onError={() => {
          setIsLoading(false);
          setHasError(true);
        }}
      />
    </div>
  );
}
