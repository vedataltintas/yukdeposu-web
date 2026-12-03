import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { MapPin, Radio } from "lucide-react";

export const Route = createFileRoute("/_authenticated/konum")({
  head: () => ({ meta: [{ title: "Konum Paylaşımı — ulax" }] }),
  component: ShareLocation,
});

function ShareLocation() {
  const { user } = useAuth();
  const [sharing, setSharing] = useState(false);
  const [last, setLast] = useState<{ lat: number; lng: number; t: Date } | null>(null);
  const watchRef = useRef<number | null>(null);

  const upsert = async (lat: number, lng: number, speed?: number | null, heading?: number | null) => {
    if (!user) return;
    await supabase.from("live_locations").upsert({
      carrier_id: user.id, latitude: lat, longitude: lng,
      speed_kmh: speed != null ? speed * 3.6 : null, heading: heading ?? null,
      updated_at: new Date().toISOString(),
    });
    setLast({ lat, lng, t: new Date() });
  };

  const start = () => {
    if (!("geolocation" in navigator)) return toast.error("Tarayıcınız konum desteklemiyor");
    setSharing(true);
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => upsert(pos.coords.latitude, pos.coords.longitude, pos.coords.speed, pos.coords.heading),
      (err) => { toast.error(err.message); setSharing(false); },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
    toast.success("Konum paylaşımı başladı");
  };

  const stop = () => {
    if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current);
    watchRef.current = null;
    setSharing(false);
    toast.message("Konum paylaşımı durduruldu");
  };

  useEffect(() => () => { if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current); }, []);

  return (
    <div className="container mx-auto max-w-2xl px-4 py-10">
      <Card className="shadow-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Radio className="h-5 w-5 text-primary" /> Canlı Konum Paylaşımı</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Konumunuz yalnızca aktif işiniz olan müşteri tarafından görülebilir. Tarayıcı sekmesi açık kaldığı sürece güncellenir.
          </p>
          {sharing ? (
            <Button variant="destructive" onClick={stop}>Paylaşımı Durdur</Button>
          ) : (
            <Button variant="hero" onClick={start}><MapPin className="h-4 w-4" /> Paylaşımı Başlat</Button>
          )}
          {last && (
            <div className="rounded-lg bg-secondary p-4 text-sm">
              <div className="font-medium">Son konum</div>
              <div className="text-muted-foreground">
                {last.lat.toFixed(5)}, {last.lng.toFixed(5)} — {last.t.toLocaleTimeString("tr-TR")}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
