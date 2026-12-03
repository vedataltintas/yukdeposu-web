import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MapTracker } from "@/components/MapTracker";
import { STATUS_LABEL, vehicleLabel } from "@/lib/constants";
import { Package, PlusCircle, Truck, MapPin, FileBox, ArrowRight, Radio, Gauge, Clock, PauseCircle, PlayCircle, Filter, ArrowUpDown } from "lucide-react";
import { AssistantWidget } from "@/components/AssistantWidget";

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

function formatEta(hours: number) {
  if (!isFinite(hours) || hours <= 0) return "—";
  const totalMin = Math.round(hours * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} dk`;
  return `${h} sa ${m} dk`;
}

export const Route = createFileRoute("/_authenticated/panel")({
  head: () => ({ meta: [{ title: "Panel — ulax" }] }),
  component: Panel,
});

type LoadRow = {
  id: string;
  title: string;
  status: string;
  vehicle_type: string;
  pickup_address: string;
  delivery_address: string;
  delivery_lat: number | null;
  delivery_lng: number | null;
  assigned_carrier_id: string | null;
  created_at: string;
};

type LiveLoc = { lat: number; lng: number; updated_at: string; speed: number | null };

type VehicleState = {
  loc: LiveLoc | null;
  isFresh: boolean;
  moving: boolean;
  distKm: number | null;
  etaHours: number | null;
};

function computeVehicleState(load: LoadRow, loc: LiveLoc | null): VehicleState {
  if (!loc) return { loc: null, isFresh: false, moving: false, distKm: null, etaHours: null };
  const ageSec = (Date.now() - new Date(loc.updated_at).getTime()) / 1000;
  const isFresh = ageSec < 120;
  const speed = loc.speed ?? 0;
  const moving = isFresh && speed > 5;
  const hasDest = load.delivery_lat != null && load.delivery_lng != null;
  const distKm = hasDest
    ? haversineKm(
        { lat: loc.lat, lng: loc.lng },
        { lat: Number(load.delivery_lat), lng: Number(load.delivery_lng) }
      )
    : null;
  const cruiseSpeed = moving ? Math.max(speed, 5) : 50;
  const etaHours = distKm != null && cruiseSpeed > 0 ? distKm / cruiseSpeed : null;
  return { loc, isFresh, moving, distKm, etaHours };
}

function Panel() {
  const { user, role, fullName } = useAuth();
  const [stats, setStats] = useState({ ilan: 0, teklif: 0, aktif: 0 });
  const [activeLoads, setActiveLoads] = useState<LoadRow[]>([]);
  const [myLoads, setMyLoads] = useState<LoadRow[]>([]);
  const [tab, setTab] = useState<string>("ilanlar");
  const [selectedLoad, setSelectedLoad] = useState<LoadRow | null>(null);
  const [carrierNames, setCarrierNames] = useState<Record<string, string>>({});
  const [vehicleStates, setVehicleStates] = useState<Record<string, VehicleState>>({});
  const [filterStatus, setFilterStatus] = useState<"all" | "moving" | "stopped">("all");
  const [sortBy, setSortBy] = useState<"eta-asc" | "eta-desc" | "updated-desc">("eta-asc");
  const [etaThresholdMin, setEtaThresholdMin] = useState<number>(30);
  const notifiedRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    if (!user) return;
    (async () => {
      if (role === "musteri") {
        const { data: all } = await supabase
          .from("load_requests")
          .select("*")
          .eq("customer_id", user.id)
          .order("created_at", { ascending: false });
        const list = (all ?? []) as LoadRow[];
        const aktifIlanlar = list.filter((l) => ["open", "assigned", "in_transit"].includes(l.status));
        const aktifTasima = list.filter((l) => ["assigned", "in_transit"].includes(l.status));
        setMyLoads(aktifIlanlar);
        setActiveLoads(aktifTasima);
        setStats({ ilan: list.length, teklif: 0, aktif: aktifTasima.length });

        const carrierIds = Array.from(new Set(aktifTasima.map((l) => l.assigned_carrier_id).filter(Boolean) as string[]));
        if (carrierIds.length) {
          const { data: profs } = await supabase.from("profiles").select("id, full_name").in("id", carrierIds);
          const map: Record<string, string> = {};
          (profs ?? []).forEach((p: any) => { map[p.id] = p.full_name ?? "Taşıyıcı"; });
          setCarrierNames(map);
        }
      } else if (role === "tasiyici") {
        const { count: teklif } = await supabase.from("offers").select("id", { count: "exact", head: true }).eq("carrier_id", user.id);
        const { data: aktifList } = await supabase
          .from("load_requests")
          .select("*")
          .eq("assigned_carrier_id", user.id)
          .in("status", ["assigned", "in_transit"])
          .order("created_at", { ascending: false });
        const list = (aktifList ?? []) as LoadRow[];
        setActiveLoads(list);
        setStats({ ilan: 0, teklif: teklif ?? 0, aktif: list.length });
      }
    })();
  }, [user, role]);

  // Fetch and subscribe live locations for all active vehicles
  useEffect(() => {
    if (activeLoads.length === 0) {
      setVehicleStates({});
      return;
    }
    const carrierMap: Record<string, string> = {};
    activeLoads.forEach((l) => {
      if (l.assigned_carrier_id) carrierMap[l.assigned_carrier_id] = l.id;
    });
    const carrierIds = Object.keys(carrierMap);

    (async () => {
      const { data } = await supabase
        .from("live_locations")
        .select("carrier_id,latitude,longitude,updated_at,speed_kmh")
        .in("carrier_id", carrierIds);
      const states: Record<string, VehicleState> = {};
      activeLoads.forEach((l) => {
        const row = data?.find((r: any) => r.carrier_id === l.assigned_carrier_id);
        const loc = row
          ? { lat: Number(row.latitude), lng: Number(row.longitude), updated_at: row.updated_at, speed: row.speed_kmh != null ? Number(row.speed_kmh) : null }
          : null;
        states[l.id] = computeVehicleState(l, loc);
      });
      setVehicleStates(states);
    })();

    const channels = carrierIds.map((carrierId) =>
      supabase
        .channel(`panel-loc-${carrierId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "live_locations", filter: `carrier_id=eq.${carrierId}` },
          (payload: any) => {
            const r = payload.new;
            const load = activeLoads.find((l) => l.assigned_carrier_id === carrierId);
            if (!load) return;
            const loc = r
              ? { lat: Number(r.latitude), lng: Number(r.longitude), updated_at: r.updated_at, speed: r.speed_kmh != null ? Number(r.speed_kmh) : null }
              : null;
            setVehicleStates((prev) => ({ ...prev, [load.id]: computeVehicleState(load, loc) }));
          }
        )
        .subscribe()
    );

    return () => {
      channels.forEach((ch) => supabase.removeChannel(ch));
    };
  }, [activeLoads]);

  const displayLoads = useMemo(() => {
    const filtered = activeLoads.filter((l) => {
      if (filterStatus === "all") return true;
      const vs = vehicleStates[l.id];
      if (!vs?.loc) return false;
      if (filterStatus === "moving") return vs.moving;
      return !vs.moving;
    });
    return [...filtered].sort((a, b) => {
      const va = vehicleStates[a.id];
      const vb = vehicleStates[b.id];
      if (sortBy === "updated-desc") {
        const ta = va?.loc?.updated_at ? new Date(va.loc.updated_at).getTime() : 0;
        const tb = vb?.loc?.updated_at ? new Date(vb.loc.updated_at).getTime() : 0;
        return tb - ta;
      }
      const ea = va?.etaHours ?? Infinity;
      const eb = vb?.etaHours ?? Infinity;
      if (sortBy === "eta-asc") return ea - eb;
      if (sortBy === "eta-desc") return eb - ea;
      return 0;
    });
  }, [activeLoads, vehicleStates, filterStatus, sortBy]);

  // ETA threshold notification
  useEffect(() => {
    if (etaThresholdMin <= 0) return;
    const thresholdH = etaThresholdMin / 60;
    const now = Date.now();
    activeLoads.forEach((l) => {
      const vs = vehicleStates[l.id];
      if (!vs?.loc || vs.etaHours == null) return;
      const lastNotified = notifiedRef.current.get(l.id) ?? 0;
      if (vs.etaHours <= thresholdH) {
        // Only re-notify after 10 min cooldown per vehicle
        if (now - lastNotified < 10 * 60 * 1000) return;
        notifiedRef.current.set(l.id, now);
        const etaMin = Math.max(1, Math.round(vs.etaHours * 60));
        const carrier = l.assigned_carrier_id ? carrierNames[l.assigned_carrier_id] : null;
        toast.success(`${l.title} yaklaşıyor`, {
          description: `Tahmini varış ${etaMin} dk${carrier ? ` · ${carrier}` : ""}`,
          action: {
            label: "Görüntüle",
            onClick: () => {
              setTab("tasima");
              setSelectedLoad(l);
            },
          },
        });
      } else if (vs.etaHours > thresholdH * 1.5) {
        // Reset notification when ETA goes well above threshold
        notifiedRef.current.delete(l.id);
      }
    });
  }, [vehicleStates, activeLoads, etaThresholdMin, carrierNames]);

  const selectedState = selectedLoad ? vehicleStates[selectedLoad.id] : null;

  return (
    <div className="container mx-auto px-4 py-10">
      <div className="mb-8">
        <h1 className="text-3xl font-bold">Hoş geldiniz, {fullName || user?.email} 👋</h1>
        <p className="mt-1 text-muted-foreground">
          {role === "musteri" ? "Müşteri panelindesiniz" : role === "tasiyici" ? "Taşıyıcı panelindesiniz" : "Panel"}
        </p>
      </div>

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        {role === "musteri" && (
          <>
            <StatCard icon={FileBox} label="Toplam İlanım" value={stats.ilan} onClick={() => setTab("ilanlar")} />
            <StatCard icon={Truck} label="Aktif Taşıma" value={stats.aktif} onClick={() => setTab("tasima")} highlight={tab === "tasima"} />
            <StatCard icon={Package} label="Hızlı İşlem" action={<Button variant="hero" size="sm" asChild><Link to="/yeni-ilan"><PlusCircle className="h-4 w-4" /> Yük Oluştur</Link></Button>} />
          </>
        )}
        {role === "tasiyici" && (
          <>
            <StatCard icon={FileBox} label="Verdiğim Teklifler" value={stats.teklif} />
            <StatCard icon={Truck} label="Aktif İşim" value={stats.aktif} onClick={() => setTab("tasima")} highlight={tab === "tasima"} />
            <StatCard icon={MapPin} label="Hızlı İşlem" action={<Button variant="hero" size="sm" asChild><Link to="/talepler"><Package className="h-4 w-4" /> Talepleri Gör</Link></Button>} />
          </>
        )}
      </div>

      {(role === "musteri" || role === "tasiyici") && (
        <div className="mb-6">
          <AssistantWidget role={role} />
        </div>
      )}

      <Tabs value={tab} onValueChange={(v) => { setTab(v); if (v !== "tasima") setSelectedLoad(null); }}>
        <TabsList>
          {role === "musteri" && <TabsTrigger value="ilanlar">Aktif İlanlarım</TabsTrigger>}
          <TabsTrigger value="tasima">Aktif Taşıma</TabsTrigger>
        </TabsList>

        {role === "musteri" && (
          <TabsContent value="ilanlar" className="mt-4">
            {myLoads.length === 0 ? (
              <Card className="shadow-card">
                <CardContent className="py-12 text-center text-muted-foreground">
                  <Package className="mx-auto h-10 w-10" />
                  <p className="mt-3">Aktif ilanınız bulunmuyor.</p>
                  <Button variant="hero" size="sm" className="mt-4" asChild>
                    <Link to="/yeni-ilan"><PlusCircle className="h-4 w-4" /> Yeni İlan Oluştur</Link>
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-3">
                {myLoads.map((l) => (
                  <Card key={l.id} className="shadow-card transition-shadow hover:shadow-brand">
                    <CardContent className="p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex-1">
                          <div className="mb-1 flex flex-wrap gap-2">
                            <Badge variant="secondary">{vehicleLabel(l.vehicle_type)}</Badge>
                            <Badge>{STATUS_LABEL[l.status] ?? l.status}</Badge>
                          </div>
                          <h3 className="font-semibold">{l.title}</h3>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                            <MapPin className="h-4 w-4 text-primary" /> {l.pickup_address}
                            <ArrowRight className="h-4 w-4" />
                            <MapPin className="h-4 w-4 text-success" /> {l.delivery_address}
                          </div>
                        </div>
                        <Button variant="outline" size="sm" asChild>
                          <Link to="/talepler/$id" params={{ id: l.id }}>Yönet</Link>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        )}

        <TabsContent value="tasima" className="mt-4">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <Filter className="h-4 w-4 text-muted-foreground" />
                  <Select value={filterStatus} onValueChange={(v) => setFilterStatus(v as typeof filterStatus)}>
                    <SelectTrigger className="w-[140px]">
                      <SelectValue placeholder="Durum" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Tümü</SelectItem>
                      <SelectItem value="moving">Yolda</SelectItem>
                      <SelectItem value="stopped">Duruyor</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2">
                  <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
                  <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
                    <SelectTrigger className="w-[180px]">
                      <SelectValue placeholder="Sırala" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="eta-asc">ETA: En yakın</SelectItem>
                      <SelectItem value="eta-desc">ETA: En uzak</SelectItem>
                      <SelectItem value="updated-desc">Son güncelleme</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  <Select value={String(etaThresholdMin)} onValueChange={(v) => setEtaThresholdMin(Number(v))}>
                    <SelectTrigger className="w-[180px]">
                      <SelectValue placeholder="ETA uyarı eşiği" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">Uyarı kapalı</SelectItem>
                      <SelectItem value="10">ETA ≤ 10 dk</SelectItem>
                      <SelectItem value="15">ETA ≤ 15 dk</SelectItem>
                      <SelectItem value="30">ETA ≤ 30 dk</SelectItem>
                      <SelectItem value="60">ETA ≤ 1 sa</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {displayLoads.length === 0 ? (
                <Card className="shadow-card">
                  <CardContent className="py-12 text-center text-muted-foreground">
                    <Truck className="mx-auto h-10 w-10" />
                    <p className="mt-3">
                      {activeLoads.length === 0 ? "Aktif taşıma bulunmuyor." : "Seçilen filtreye uygun taşıma bulunmuyor."}
                    </p>
                  </CardContent>
                </Card>
              ) : (
                displayLoads.map((l) => {
                  const isSelected = selectedLoad?.id === l.id;
                  const vs = vehicleStates[l.id];
                  const hasLoc = !!vs?.loc;
                  const statusText = !hasLoc ? "Konum yok" : vs.moving ? "Yolda" : "Duruyor";
                  const statusClass = !hasLoc
                    ? "bg-muted text-muted-foreground"
                    : vs.moving
                      ? "bg-success/15 text-success border-success/30"
                      : "bg-warning/15 text-warning border-warning/30";
                  return (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => setSelectedLoad(l)}
                      className={`w-full text-left rounded-lg border bg-card p-4 shadow-card transition-all hover:shadow-brand ${isSelected ? "border-primary ring-2 ring-primary/40" : "border-border"}`}
                    >
                      <div className="flex items-start gap-3">
                        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${isSelected ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"}`}>
                          <Truck className="h-5 w-5" />
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <h3 className="font-semibold">{l.title}</h3>
                            <Badge variant="secondary">{STATUS_LABEL[l.status] ?? l.status}</Badge>
                          </div>
                          <p className="mt-1 text-sm text-muted-foreground">
                            {vehicleLabel(l.vehicle_type)}
                            {role === "musteri" && l.assigned_carrier_id && (
                              <> · Taşıyıcı: {carrierNames[l.assigned_carrier_id] ?? "—"}</>
                            )}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                            <MapPin className="h-3 w-3 text-primary" /> {l.pickup_address}
                            <ArrowRight className="h-3 w-3" />
                            <MapPin className="h-3 w-3 text-success" /> {l.delivery_address}
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <Badge className={statusClass}>{statusText}</Badge>
                            {vs?.etaHours != null && (
                              <Badge variant="outline" className="gap-1">
                                <Clock className="h-3 w-3" />
                                {formatEta(vs.etaHours)}
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <Card className="shadow-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Radio className={`h-4 w-4 ${selectedState?.loc ? "text-success animate-pulse" : "text-muted-foreground"}`} />
                  {selectedLoad ? selectedLoad.title : "Canlı Konum"}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {!selectedLoad ? (
                  <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                    Haritada görmek için listeden bir taşıma seçin.
                  </div>
                ) : selectedState?.loc ? (
                  (() => {
                    const { loc, moving, isFresh, distKm, etaHours } = selectedState;
                    const speed = loc.speed ?? 0;
                    const etaArrival = etaHours != null
                      ? new Date(Date.now() + etaHours * 3600 * 1000).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })
                      : null;
                    return (
                      <>
                        <div className="mb-3 grid gap-2 sm:grid-cols-3">
                          <div className={`flex items-center gap-2 rounded-lg border p-3 ${moving ? "border-success/40 bg-success/10" : "border-warning/40 bg-warning/10"}`}>
                            {moving ? <PlayCircle className="h-5 w-5 text-success" /> : <PauseCircle className="h-5 w-5 text-warning" />}
                            <div>
                              <div className="text-xs text-muted-foreground">Durum</div>
                              <div className="font-semibold">{!isFresh ? "Bağlantı yok" : moving ? "Yolda" : "Duruyor"}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 rounded-lg border border-border p-3">
                            <Gauge className="h-5 w-5 text-primary" />
                            <div>
                              <div className="text-xs text-muted-foreground">Hız</div>
                              <div className="font-semibold">{speed > 0 ? `${Math.round(speed)} km/sa` : "—"}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 rounded-lg border border-border p-3">
                            <Clock className="h-5 w-5 text-primary" />
                            <div>
                              <div className="text-xs text-muted-foreground">Tahmini Varış</div>
                              <div className="font-semibold">
                                {distKm == null
                                  ? "Hedef bilinmiyor"
                                  : `${formatEta(etaHours!)}${etaArrival ? ` · ${etaArrival}` : ""}`}
                              </div>
                              {distKm != null && (
                                <div className="text-[11px] text-muted-foreground">{distKm.toFixed(1)} km kaldı</div>
                              )}
                            </div>
                          </div>
                        </div>
                        <MapTracker
                          markers={[{ lat: loc.lat, lng: loc.lng, label: "🚚 Araç" }]}
                          className="h-[380px] w-full rounded-lg border border-border"
                        />
                        <p className="mt-2 text-xs text-muted-foreground">
                          Son güncelleme: {new Date(loc.updated_at).toLocaleString("tr-TR")}
                        </p>
                      </>
                    );
                  })()
                ) : (
                  <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                    Taşıyıcı henüz canlı konum paylaşımına başlamadı.
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  action,
  onClick,
  highlight,
}: {
  icon: React.ElementType;
  label: string;
  value?: number;
  action?: React.ReactNode;
  onClick?: () => void;
  highlight?: boolean;
}) {
  const clickable = !!onClick;
  return (
    <Card
      onClick={onClick}
      className={`shadow-card transition-all ${clickable ? "cursor-pointer hover:shadow-brand" : ""} ${highlight ? "border-primary ring-2 ring-primary/40" : ""}`}
    >
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
        <Icon className="h-5 w-5 text-primary" />
      </CardHeader>
      <CardContent>
        {value !== undefined ? <div className="text-3xl font-bold">{value}</div> : action}
      </CardContent>
    </Card>
  );
}
