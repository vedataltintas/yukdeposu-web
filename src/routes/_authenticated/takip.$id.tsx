import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MapTracker } from "@/components/MapTracker";
import { MapPin } from "lucide-react";

export const Route = createFileRoute("/_authenticated/takip/$id")({
  head: () => ({ meta: [{ title: "Canlı Takip — ulax" }] }),
  component: Tracking,
});

function Tracking() {
  const { id } = Route.useParams();
  const [load, setLoad] = useState<any | null>(null);
  const [loc, setLoc] = useState<{ lat: number; lng: number; updated_at: string } | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("load_requests").select("*").eq("id", id).maybeSingle();
      setLoad(data);
      if (data?.assigned_carrier_id) {
        const { data: ll } = await supabase.from("live_locations").select("latitude,longitude,updated_at").eq("carrier_id", data.assigned_carrier_id).maybeSingle();
        if (ll) setLoc({ lat: Number(ll.latitude), lng: Number(ll.longitude), updated_at: ll.updated_at });
      }
    })();
  }, [id]);

  useEffect(() => {
    if (!load?.assigned_carrier_id) return;
    const ch = supabase
      .channel(`loc-${load.assigned_carrier_id}`)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "live_locations", filter: `carrier_id=eq.${load.assigned_carrier_id}` },
        (payload: any) => {
          const r = payload.new;
          if (r) setLoc({ lat: Number(r.latitude), lng: Number(r.longitude), updated_at: r.updated_at });
        })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [load?.assigned_carrier_id]);

  if (!load) return <div className="container mx-auto px-4 py-10 text-muted-foreground">Yükleniyor...</div>;

  const markers = [];
  if (loc) markers.push({ lat: loc.lat, lng: loc.lng, label: "🚚 Araç" });

  return (
    <div className="container mx-auto max-w-5xl px-4 py-10 space-y-4">
      <Card className="shadow-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">{load.title}</CardTitle>
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span className="flex items-center gap-1"><MapPin className="h-4 w-4 text-primary" /> {load.pickup_address}</span>
            <span>→</span>
            <span className="flex items-center gap-1"><MapPin className="h-4 w-4 text-success" /> {load.delivery_address}</span>
            <Badge>{load.status}</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {loc ? (
            <>
              <MapTracker markers={markers} className="h-[480px] w-full rounded-lg border border-border" />
              <p className="mt-3 text-xs text-muted-foreground">Son güncelleme: {new Date(loc.updated_at).toLocaleString("tr-TR")}</p>
            </>
          ) : (
            <div className="rounded-lg border border-dashed border-border p-10 text-center text-muted-foreground">
              Taşıyıcı henüz konum paylaşımına başlamadı.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
