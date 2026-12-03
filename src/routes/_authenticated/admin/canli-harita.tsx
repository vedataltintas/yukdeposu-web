import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, CircleMarker } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Radio, Truck, Phone, Package, Gavel, MapPin } from "lucide-react";
import { listCarrierLocations } from "@/lib/live-map.functions";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/admin/canli-harita")({
  head: () => ({ meta: [{ title: "Canlı Taşıyıcı Haritası — Admin" }] }),
  component: LiveMapPage,
});

const truckIcon = L.divIcon({
  html: `<div style="background:#1e293b;color:#fff;border-radius:9999px;padding:6px;box-shadow:0 2px 8px rgba(0,0,0,.3);border:2px solid #fff;display:flex;align-items:center;justify-content:center;"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg></div>`,
  className: "",
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});
const truckIconBusy = L.divIcon({
  html: `<div style="background:#f59e0b;color:#fff;border-radius:9999px;padding:6px;box-shadow:0 2px 8px rgba(0,0,0,.3);border:2px solid #fff;display:flex;align-items:center;justify-content:center;"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg></div>`,
  className: "",
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

type Tender = {
  id: string;
  title: string;
  pickup_address: string;
  delivery_address: string;
  offer_count: number;
};

function LiveMapPage() {
  const fn = useServerFn(listCarrierLocations);
  const q = useQuery({
    queryKey: ["admin-carrier-locations"],
    queryFn: () => fn(),
    refetchInterval: 10_000,
  });

  const [tenders, setTenders] = useState<Tender[]>([]);
  const [tenderFilterOn, setTenderFilterOn] = useState(false);

  const loadTenders = async () => {
    const { data: reqs } = await supabase
      .from("load_requests")
      .select("id,title,pickup_address,delivery_address")
      .eq("status", "open");
    const ids = (reqs ?? []).map((r) => r.id);
    if (!ids.length) { setTenders([]); return; }
    const { data: offs } = await supabase
      .from("offers")
      .select("request_id")
      .in("request_id", ids)
      .eq("status", "pending");
    const counts: Record<string, number> = {};
    (offs ?? []).forEach((o) => { counts[o.request_id] = (counts[o.request_id] ?? 0) + 1; });
    const list: Tender[] = (reqs ?? [])
      .map((r) => ({ ...r, offer_count: counts[r.id] ?? 0 }))
      .filter((r) => r.offer_count >= 2)
      .sort((a, b) => b.offer_count - a.offer_count);
    setTenders(list);
  };

  useEffect(() => {
    loadTenders();
    const ch = supabase
      .channel("admin-live-locations")
      .on("postgres_changes", { event: "*", schema: "public", table: "live_locations" }, () => q.refetch())
      .on("postgres_changes", { event: "*", schema: "public", table: "offers" }, () => loadTenders())
      .on("postgres_changes", { event: "*", schema: "public", table: "load_requests" }, () => loadTenders())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  const allLocations = q.data ?? [];
  const locations = tenderFilterOn ? allLocations.filter((l) => !!l.active_job) : allLocations;
  const center = useMemo<[number, number]>(() => {
    if (locations.length === 0) return [41.0, 32.0];
    const avgLat = locations.reduce((s, l) => s + l.latitude, 0) / locations.length;
    const avgLng = locations.reduce((s, l) => s + l.longitude, 0) / locations.length;
    return [avgLat, avgLng];
  }, [locations]);

  const busyCount = allLocations.filter((l) => !!l.active_job).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Radio className="h-6 w-6 text-primary animate-pulse" /> Canlı Taşıyıcı Haritası
          </h1>
          <p className="text-sm text-muted-foreground">
            Tüm taşıyıcıların güncel konumları – 10 saniyede bir yenilenir.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="gap-1">
            <Truck className="h-3 w-3" /> {allLocations.length} taşıyıcı
          </Badge>
          <Badge className="gap-1 bg-amber-500 text-white hover:bg-amber-500/90">
            <Package className="h-3 w-3" /> {busyCount} görevde
          </Badge>
          <Button
            size="sm"
            variant={tenderFilterOn ? "hero" : "outline"}
            onClick={() => setTenderFilterOn((v) => !v)}
            className="gap-1.5"
          >
            <Package className="h-4 w-4" /> Sadece görevdekiler
          </Button>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div style={{ height: "560px", width: "100%" }}>
          <MapContainer
            key={`${center[0]}-${center[1]}-${locations.length}`}
            center={center}
            zoom={locations.length > 1 ? 4 : 6}
            style={{ height: "100%", width: "100%" }}
            scrollWheelZoom
          >
            <TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {locations.map((l) => (
              <div key={l.carrier_id}>
                <CircleMarker
                  center={[l.latitude, l.longitude]}
                  radius={18}
                  pathOptions={{
                    color: l.active_job ? "#f59e0b" : "#22c55e",
                    fillColor: l.active_job ? "#f59e0b" : "#22c55e",
                    fillOpacity: 0.25,
                    weight: 1,
                  }}
                />
                <Marker position={[l.latitude, l.longitude]} icon={l.active_job ? truckIconBusy : truckIcon}>
                  <Popup minWidth={240}>
                    <div className="space-y-1.5">
                      <div className="font-semibold text-sm">{l.full_name}</div>
                      {l.company_name && (
                        <div className="text-xs text-muted-foreground">{l.company_name}</div>
                      )}
                      {l.phone && (
                        <div className="flex items-center gap-1 text-xs">
                          <Phone className="h-3 w-3" /> {l.phone}
                        </div>
                      )}
                      {l.address && (
                        <div className="flex items-start gap-1 text-xs text-muted-foreground">
                          <MapPin className="h-3 w-3 mt-0.5 shrink-0" /> {l.address}
                        </div>
                      )}
                      {l.vehicle && (
                        <div className="rounded border bg-muted/40 px-2 py-1 text-xs">
                          <div className="font-medium">🚛 {l.vehicle.plate ?? "—"}</div>
                          <div className="text-muted-foreground">
                            {l.vehicle.brand_model ?? "Marka/model yok"}
                            {l.vehicle.capacity_kg ? ` · ${l.vehicle.capacity_kg} kg` : ""}
                          </div>
                        </div>
                      )}
                      {l.active_job && (
                        <div className="rounded border border-amber-400/60 bg-amber-50 px-2 py-1 text-xs">
                          <div className="font-medium text-amber-800">
                            ⚡ Aktif görev: {l.active_job.title}
                          </div>
                          <div className="text-amber-700/80">
                            {l.active_job.pickup_address} → {l.active_job.delivery_address}
                          </div>
                        </div>
                      )}
                      <div className="text-[10px] text-muted-foreground">
                        Konum: {l.latitude.toFixed(4)}, {l.longitude.toFixed(4)}
                        {l.speed_kmh != null && ` · ${Math.round(l.speed_kmh)} km/sa`}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        Güncellenme: {new Date(l.updated_at).toLocaleString("tr-TR")}
                      </div>
                    </div>
                  </Popup>
                </Marker>
              </div>
            ))}
          </MapContainer>
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Gavel className="h-4 w-4 text-amber-500" /> İhale Aşamasındaki İlanlar
            <Badge variant="secondary">{tenders.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {tenders.map((t) => (
            <Link
              key={t.id}
              to="/pazarlik/$id"
              params={{ id: t.id }}
              className="rounded-lg border border-amber-400/40 bg-amber-50/40 p-3 transition hover:bg-amber-50"
            >
              <div className="flex items-center justify-between">
                <span className="font-medium">{t.title}</span>
                <Badge className="bg-amber-500 text-white">{t.offer_count} teklif</Badge>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {t.pickup_address} → {t.delivery_address}
              </div>
            </Link>
          ))}
          {tenders.length === 0 && (
            <div className="col-span-full text-center text-sm text-muted-foreground">
              Şu anda ihale aşamasında ilan yok.
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Taşıyıcı Listesi</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {allLocations.map((l) => (
            <div key={l.carrier_id} className="rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full animate-pulse ${l.active_job ? "bg-amber-500" : "bg-green-500"}`} />
                <span className="font-medium">{l.full_name}</span>
                {l.active_job && <Badge variant="outline" className="ml-auto text-[10px]">Görevde</Badge>}
              </div>
              {l.company_name && <div className="text-xs text-muted-foreground">{l.company_name}</div>}
              {l.vehicle?.plate && <div className="text-xs">🚛 {l.vehicle.plate}</div>}
              <div className="mt-1 text-xs text-muted-foreground">
                {l.latitude.toFixed(3)}, {l.longitude.toFixed(3)}
              </div>
            </div>
          ))}
          {allLocations.length === 0 && (
            <div className="col-span-full text-center text-sm text-muted-foreground">
              Şu anda çevrimiçi taşıyıcı yok.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
