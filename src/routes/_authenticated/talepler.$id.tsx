import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { STATUS_LABEL, OFFER_STATUS_LABEL, vehicleLabel } from "@/lib/constants";
import { toast } from "sonner";
import { MapPin, ArrowRight, Weight, Ruler, Truck, MessageSquare, Check, X, Activity, Navigation } from "lucide-react";
import { MapTracker } from "@/components/MapTracker";

export const Route = createFileRoute("/_authenticated/talepler/$id")({
  head: () => ({ meta: [{ title: "İlan Detayı — ulax" }] }),
  component: LoadDetail,
});

type Load = {
  id: string; customer_id: string; assigned_carrier_id: string | null;
  title: string; description: string | null;
  weight_kg: number | null; width_cm: number | null; height_cm: number | null; length_cm: number | null;
  vehicle_type: string; pickup_address: string; delivery_address: string; status: string; created_at: string;
  pickup_lat: number | null; pickup_lng: number | null;
  delivery_lat: number | null; delivery_lng: number | null;
};

type NearbyCarrier = {
  carrier_id: string;
  full_name: string;
  latitude: number;
  longitude: number;
  distance_km: number;
  updated_at: string;
};

type Offer = {
  id: string; carrier_id: string; price: number; message: string | null; status: string; created_at: string;
};

function LoadDetail() {
  const { id } = Route.useParams();
  const { user, role } = useAuth();
  const [load, setLoad] = useState<Load | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [carrierNames, setCarrierNames] = useState<Record<string, string>>({});
  const [price, setPrice] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [nearby, setNearby] = useState<NearbyCarrier[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(false);

  const fetchAll = async () => {
    const { data: l } = await supabase.from("load_requests").select("*").eq("id", id).maybeSingle();
    setLoad(l as Load | null);
    const { data: o } = await supabase.from("offers").select("*").eq("request_id", id).order("created_at", { ascending: false });
    const offs = (o ?? []) as Offer[];
    setOffers(offs);
    if (offs.length) {
      const ids = Array.from(new Set(offs.map((x) => x.carrier_id)));
      const { data: profs } = await supabase.from("profiles").select("id,full_name").in("id", ids);
      const map: Record<string, string> = {};
      (profs ?? []).forEach((p) => { map[p.id] = p.full_name ?? "Taşıyıcı"; });
      setCarrierNames(map);
    }
  };

  useEffect(() => {
    fetchAll();
    const ch = supabase
      .channel(`load-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "offers", filter: `request_id=eq.${id}` }, () => fetchAll())
      .on("postgres_changes", { event: "*", schema: "public", table: "load_requests", filter: `id=eq.${id}` }, () => fetchAll())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id]);

  const isOwner = !!user && load?.customer_id === user.id;

  const fetchNearby = async () => {
    if (!isOwner || !load?.pickup_lat || !load?.pickup_lng) return;
    setNearbyLoading(true);
    const { data, error } = await (supabase.rpc as any)("nearby_carriers", {
      _request_id: id,
      _radius_km: 100,
    });
    setNearbyLoading(false);
    if (error) { toast.error("Yakındaki taşıyıcılar alınamadı"); return; }
    setNearby((data ?? []) as NearbyCarrier[]);
  };

  useEffect(() => {
    fetchNearby();
    if (!isOwner) return;
    const ch = supabase
      .channel(`nearby-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "live_locations" }, () => fetchNearby())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isOwner, load?.pickup_lat, load?.pickup_lng]);
  const myOffer = offers.find((o) => o.carrier_id === user?.id);
  const canOffer = role === "tasiyici" && !isOwner && load?.status === "open" && !myOffer;

  const submitOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const p = Number(price);
    if (!p || p <= 0) return toast.error("Geçerli bir fiyat girin");
    setBusy(true);
    const { error } = await supabase.from("offers").insert({
      request_id: id, carrier_id: user.id, price: p, message: message || null, status: "pending",
    });
    setBusy(false);
    if (error) toast.error(error.message);
    else { toast.success("Teklif gönderildi"); setPrice(""); setMessage(""); }
  };

  const updateOfferStatus = async (offerId: string, status: "accepted" | "rejected") => {
    const { error } = await supabase.from("offers").update({ status }).eq("id", offerId);
    if (error) toast.error(error.message);
    else toast.success(status === "accepted" ? "Teklif kabul edildi" : "Teklif reddedildi");
  };

  if (!load) return <div className="container mx-auto px-4 py-10 text-muted-foreground">Yükleniyor...</div>;

  return (
    <div className="container mx-auto max-w-4xl px-4 py-10 space-y-6">
      <Card className="shadow-card">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="mb-2 flex flex-wrap gap-2">
                <Badge variant="secondary">{vehicleLabel(load.vehicle_type)}</Badge>
                <Badge>{STATUS_LABEL[load.status]}</Badge>
              </div>
              <CardTitle className="text-2xl">{load.title}</CardTitle>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" asChild>
                <Link to="/is/$id" params={{ id: load.id }}>İş Sohbeti (Asistan)</Link>
              </Button>
              {(isOwner || role === "tasiyici") && load.status === "open" && (
                <Button variant="hero" asChild>
                  <Link to="/pazarlik/$id" params={{ id: load.id }}><Activity className="h-4 w-4" /> Anlık Pazarlık</Link>
                </Button>
              )}
              {load.assigned_carrier_id && (load.customer_id === user?.id || load.assigned_carrier_id === user?.id) && (
                <Button variant="outline" asChild>
                  <Link to="/takip/$id" params={{ id: load.id }}><Activity className="h-4 w-4" /> Canlı Takip</Link>
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {load.description && <p className="text-sm text-muted-foreground">{load.description}</p>}
          <div className="grid gap-3 rounded-lg bg-secondary p-4 text-sm sm:grid-cols-2">
            <div className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 text-primary" /><div><div className="font-medium">Çıkış</div><div className="text-muted-foreground">{load.pickup_address}</div></div></div>
            <div className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 text-success" /><div><div className="font-medium">Varış</div><div className="text-muted-foreground">{load.delivery_address}</div></div></div>
          </div>
          {(load.pickup_lat !== null && load.pickup_lng !== null) || (load.delivery_lat !== null && load.delivery_lng !== null) ? (
            <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
              {load.pickup_lat !== null && load.pickup_lng !== null && (
                <div className="flex items-center gap-1.5"><Navigation className="h-3.5 w-3.5 text-primary" /> Çıkış konumu: {load.pickup_lat.toFixed(5)}, {load.pickup_lng.toFixed(5)}</div>
              )}
              {load.delivery_lat !== null && load.delivery_lng !== null && (
                <div className="flex items-center gap-1.5"><Navigation className="h-3.5 w-3.5 text-success" /> Varış konumu: {load.delivery_lat.toFixed(5)}, {load.delivery_lng.toFixed(5)}</div>
              )}
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            {load.weight_kg && <Info icon={Weight} label="Ağırlık" value={`${load.weight_kg} kg`} />}
            {load.length_cm && <Info icon={Ruler} label="Uzunluk" value={`${load.length_cm} cm`} />}
            {load.width_cm && <Info icon={Ruler} label="Genişlik" value={`${load.width_cm} cm`} />}
            {load.height_cm && <Info icon={Ruler} label="Yükseklik" value={`${load.height_cm} cm`} />}
          </div>
        </CardContent>
      </Card>

      {isOwner && load.pickup_lat !== null && load.pickup_lng !== null && (
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Truck className="h-5 w-5 text-primary" />
              Yakındaki Taşıyıcılar (100 km)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <MapTracker
              center={[load.pickup_lat, load.pickup_lng]}
              markers={[
                { lat: load.pickup_lat, lng: load.pickup_lng, label: "Çıkış", color: "blue" },
                ...nearby.map((n) => ({ lat: n.latitude, lng: n.longitude, label: n.full_name, color: "green" as const })),
              ]}
            />
            {nearbyLoading ? (
              <div className="py-6 text-center text-sm text-muted-foreground">Aranıyor...</div>
            ) : nearby.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-muted/30 py-6 text-center text-sm text-muted-foreground">
                100 km yarıçap içinde aktif konumu paylaşan taşıyıcı bulunamadı.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {nearby.map((n) => (
                  <div key={n.carrier_id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Truck className="h-4 w-4 text-primary" />
                        <span className="font-medium truncate">{n.full_name}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {n.latitude.toFixed(4)}, {n.longitude.toFixed(4)} • güncellendi {new Date(n.updated_at).toLocaleTimeString("tr-TR")}
                      </div>
                    </div>
                    <Badge variant="secondary" className="shrink-0">{n.distance_km} km</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {canOffer && (
        <Card className="shadow-card">
          <CardHeader><CardTitle className="text-lg">Teklif Ver</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={submitOffer} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="price">Fiyat (TL) *</Label>
                <Input id="price" type="number" required min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="msg">Mesaj</Label>
                <Textarea id="msg" rows={2} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Müşteriye notunuz..." />
              </div>
              <Button type="submit" variant="hero" disabled={busy}>
                <MessageSquare className="h-4 w-4" /> Teklifi Gönder
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {myOffer && !isOwner && (
        <Card className="border-primary/30 shadow-card">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm text-muted-foreground">Kendi teklifin</div>
                <div className="text-2xl font-bold">{myOffer.price.toLocaleString("tr-TR")} ₺</div>
              </div>
              <Badge variant={myOffer.status === "accepted" ? "default" : myOffer.status === "rejected" ? "destructive" : "secondary"}>
                {OFFER_STATUS_LABEL[myOffer.status]}
              </Badge>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="shadow-card">
        <CardHeader><CardTitle className="text-lg">Teklifler ({offers.length})</CardTitle></CardHeader>
        <CardContent>
          {offers.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">Henüz teklif yok.</div>
          ) : (
            <div className="divide-y divide-border">
              {offers.map((o) => (
                <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Truck className="h-4 w-4 text-primary" />
                      <span className="font-medium">{carrierNames[o.carrier_id] || "Taşıyıcı"}</span>
                      <Badge variant={o.status === "accepted" ? "default" : o.status === "rejected" ? "destructive" : "secondary"}>
                        {OFFER_STATUS_LABEL[o.status]}
                      </Badge>
                    </div>
                    {o.message && <p className="mt-1 text-sm text-muted-foreground">{o.message}</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-xl font-bold">{o.price.toLocaleString("tr-TR")} ₺</div>
                    {isOwner && o.status === "pending" && load.status === "open" && (
                      <div className="flex gap-2">
                        <Button size="sm" variant="success" onClick={() => updateOfferStatus(o.id, "accepted")}><Check className="h-4 w-4" /> Kabul</Button>
                        <Button size="sm" variant="outline" onClick={() => updateOfferStatus(o.id, "rejected")}><X className="h-4 w-4" /> Red</Button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Info({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-card p-3">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="h-3.5 w-3.5" /> {label}</div>
      <div className="mt-0.5 font-semibold">{value}</div>
    </div>
  );
}
