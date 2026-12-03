import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { VEHICLE_TYPES, STATUS_LABEL, vehicleLabel } from "@/lib/constants";
import { Package, MapPin, Weight, ArrowRight, Calendar, Gavel } from "lucide-react";

export const Route = createFileRoute("/_authenticated/talepler")({
  head: () => ({ meta: [{ title: "Talepler — ulax" }] }),
  component: Requests,
});

type Load = {
  id: string;
  title: string;
  description: string | null;
  weight_kg: number | null;
  vehicle_type: string;
  pickup_address: string;
  delivery_address: string;
  pickup_lat: number | null;
  pickup_lng: number | null;
  delivery_lat: number | null;
  delivery_lng: number | null;
  status: string;
  created_at: string;
};

function Requests() {
  const [loads, setLoads] = useState<Load[]>([]);
  const [offersCount, setOffersCount] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [vt, setVt] = useState<string>("all");
  const [tenderOnly, setTenderOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchLoads = async () => {
    const { data } = await supabase
      .from("load_requests")
      .select("id,title,description,weight_kg,vehicle_type,pickup_address,delivery_address,pickup_lat,pickup_lng,delivery_lat,delivery_lng,status,created_at")
      .eq("status", "open")
      .order("created_at", { ascending: false });
    const rows = (data ?? []) as Load[];
    setLoads(rows);
    if (rows.length) {
      const ids = rows.map((r) => r.id);
      const { data: offs } = await supabase
        .from("offers")
        .select("request_id,status")
        .in("request_id", ids)
        .eq("status", "pending");
      const counts: Record<string, number> = {};
      (offs ?? []).forEach((o) => {
        counts[o.request_id] = (counts[o.request_id] ?? 0) + 1;
      });
      setOffersCount(counts);
    } else {
      setOffersCount({});
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchLoads();
    const ch = supabase
      .channel("loads-list")
      .on("postgres_changes", { event: "*", schema: "public", table: "load_requests" }, () => fetchLoads())
      .on("postgres_changes", { event: "*", schema: "public", table: "offers" }, () => fetchLoads())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  const tenderCount = useMemo(
    () => loads.filter((l) => (offersCount[l.id] ?? 0) >= 2).length,
    [loads, offersCount],
  );

  const filtered = loads.filter((l) => {
    if (vt !== "all" && l.vehicle_type !== vt) return false;
    if (tenderOnly && (offersCount[l.id] ?? 0) < 2) return false;
    if (search && !`${l.title} ${l.pickup_address} ${l.delivery_address}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="container mx-auto px-4 py-10">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Açık Talepler</h1>
          <p className="mt-1 text-sm text-muted-foreground">{filtered.length} ilan listeleniyor</p>
        </div>
        <Button
          variant={tenderOnly ? "hero" : "outline"}
          size="sm"
          onClick={() => setTenderOnly((v) => !v)}
          className="gap-1.5"
        >
          <Gavel className="h-4 w-4" /> İhale Aşamasında
          <Badge variant="secondary" className="ml-1">{tenderCount}</Badge>
        </Button>
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-[1fr_220px]">
        <Input placeholder="Şehir veya başlık ara..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select value={vt} onValueChange={setVt}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm araç tipleri</SelectItem>
            {VEHICLE_TYPES.map((v) => <SelectItem key={v.value} value={v.value}>{v.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {loading ? (
        <div className="py-20 text-center text-muted-foreground">Yükleniyor...</div>
      ) : filtered.length === 0 ? (
        <Card className="shadow-card">
          <CardContent className="py-16 text-center">
            <Package className="mx-auto h-12 w-12 text-muted-foreground" />
            <p className="mt-4 text-muted-foreground">
              {tenderOnly ? "Şu anda ihale aşamasında ilan yok." : "Henüz açık ilan bulunmuyor."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {filtered.map((l) => {
            const offers = offersCount[l.id] ?? 0;
            const isTender = offers >= 2;
            return (
              <Card key={l.id} className={`shadow-card transition-shadow hover:shadow-brand ${isTender ? "ring-2 ring-amber-400/60" : ""}`}>
                <CardContent className="p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-semibold">{l.title}</h3>
                        <Badge variant="secondary">{vehicleLabel(l.vehicle_type)}</Badge>
                        <Badge>{STATUS_LABEL[l.status]}</Badge>
                        {isTender && (
                          <Badge className="bg-amber-500 text-white hover:bg-amber-500/90">
                            <Gavel className="mr-1 h-3 w-3" /> İhale · {offers} teklif
                          </Badge>
                        )}
                        {!isTender && offers > 0 && (
                          <Badge variant="outline">{offers} teklif</Badge>
                        )}
                      </div>
                      {l.description && <p className="mb-3 text-sm text-muted-foreground line-clamp-2">{l.description}</p>}
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                        <span className="flex items-center gap-1.5 text-muted-foreground"><MapPin className="h-4 w-4 text-primary" /> {l.pickup_address}</span>
                        <ArrowRight className="h-4 w-4 text-muted-foreground" />
                        <span className="flex items-center gap-1.5 text-muted-foreground"><MapPin className="h-4 w-4 text-success" /> {l.delivery_address}</span>
                        {l.weight_kg && <span className="flex items-center gap-1.5 text-muted-foreground"><Weight className="h-4 w-4" /> {l.weight_kg} kg</span>}
                        <span className="flex items-center gap-1.5 text-muted-foreground"><Calendar className="h-4 w-4" /> {new Date(l.created_at).toLocaleDateString("tr-TR")}</span>
                      </div>
                    </div>
                    <Button variant={isTender ? "hero" : "default"} asChild>
                      <Link to="/talepler/$id" params={{ id: l.id }}>
                        {isTender ? "İhaleye Katıl" : "Detay & Teklif"}
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
