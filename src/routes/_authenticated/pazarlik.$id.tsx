import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { OFFER_STATUS_LABEL, STATUS_LABEL, vehicleLabel } from "@/lib/constants";
import { toast } from "sonner";
import { Activity, ArrowLeft, Check, X, TrendingDown, Trophy, MessageSquare, Truck, Radio } from "lucide-react";

export const Route = createFileRoute("/_authenticated/pazarlik/$id")({
  head: () => ({ meta: [{ title: "Anlık Pazarlık — ulax" }] }),
  component: Negotiation,
});

type Load = {
  id: string; customer_id: string; assigned_carrier_id: string | null;
  title: string; status: string; pickup_address: string; delivery_address: string;
  vehicle_type: string;
};

type Offer = {
  id: string; carrier_id: string; price: number; message: string | null;
  status: string; created_at: string; updated_at: string;
};

function Negotiation() {
  const { id } = Route.useParams();
  const { user, role } = useAuth();
  const [load, setLoad] = useState<Load | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [newPrice, setNewPrice] = useState("");
  const [newMessage, setNewMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const location = useLocation();

  const fetchAll = async () => {
    const { data: l } = await supabase.from("load_requests").select("*").eq("id", id).maybeSingle();
    setLoad(l as Load | null);
    const { data: o } = await supabase
      .from("offers")
      .select("*")
      .eq("request_id", id)
      .order("price", { ascending: true });
    const offs = (o ?? []) as Offer[];
    setOffers(offs);
    if (offs.length) {
      const ids = Array.from(new Set(offs.map((x) => x.carrier_id)));
      const { data: profs } = await supabase.from("profiles").select("id,full_name").in("id", ids);
      const map: Record<string, string> = {};
      (profs ?? []).forEach((p) => { map[p.id] = p.full_name ?? "Taşıyıcı"; });
      setNames(map);
    }
  };

  useEffect(() => {
    fetchAll();
    const ch = supabase
      .channel(`negotiation-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "offers", filter: `request_id=eq.${id}` }, (payload) => {
        setFlash(payload.eventType);
        setTimeout(() => setFlash(null), 1200);
        fetchAll();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "load_requests", filter: `id=eq.${id}` }, () => fetchAll())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    const hash = location.hash.replace(/^#/, "");
    if (hash.startsWith("offer-")) {
      const offerId = hash.slice("offer-".length);
      setHighlightId(offerId);
      const clearHighlight = setTimeout(() => setHighlightId(null), 2500);
      const scrollToOffer = () => {
        const el = document.getElementById(`offer-${offerId}`);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
      };
      scrollToOffer();
      const retry = setTimeout(scrollToOffer, 150);
      return () => { clearTimeout(clearHighlight); clearTimeout(retry); };
    }
  }, [location.hash, offers]);

  const isOwner = !!user && load?.customer_id === user.id;
  const isCarrier = role === "tasiyici" && !isOwner;
  const myOffer = useMemo(() => offers.find((o) => o.carrier_id === user?.id) ?? null, [offers, user?.id]);
  const myRank = useMemo(() => {
    if (!myOffer) return null;
    const sorted = [...offers].sort((a, b) => a.price - b.price);
    return sorted.findIndex((o) => o.id === myOffer.id) + 1;
  }, [offers, myOffer]);

  const best = offers[0] ?? null;
  const stats = useMemo(() => {
    if (!offers.length) return null;
    const prices = offers.map((o) => o.price);
    const avg = prices.reduce((a, b) => a + b, 0) / prices.length;
    return { min: Math.min(...prices), max: Math.max(...prices), avg };
  }, [offers]);

  const submitOrUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const p = Number(newPrice);
    if (!p || p <= 0) return toast.error("Geçerli bir fiyat girin");
    if (load?.status !== "open") return toast.error("Bu ilan teklife kapalı");
    setBusy(true);
    if (myOffer) {
      const { error } = await supabase
        .from("offers")
        .update({ price: p, message: newMessage || myOffer.message, status: "pending" })
        .eq("id", myOffer.id);
      setBusy(false);
      if (error) return toast.error(error.message);
      toast.success("Teklifin güncellendi");
    } else {
      const { error } = await supabase.from("offers").insert({
        request_id: id, carrier_id: user.id, price: p, message: newMessage || null, status: "pending",
      });
      setBusy(false);
      if (error) return toast.error(error.message);
      toast.success("Teklifin gönderildi");
    }
    setNewPrice("");
    setNewMessage("");
  };

  const withdraw = async () => {
    if (!myOffer) return;
    const { error } = await supabase.from("offers").update({ status: "withdrawn" }).eq("id", myOffer.id);
    if (error) toast.error(error.message); else toast.success("Teklif geri çekildi");
  };

  const updateOfferStatus = async (offerId: string, status: "accepted" | "rejected") => {
    const { error } = await supabase.from("offers").update({ status }).eq("id", offerId);
    if (error) toast.error(error.message);
    else toast.success(status === "accepted" ? "Teklif kabul edildi" : "Teklif reddedildi");
  };

  if (!load) return <div className="container mx-auto px-4 py-10 text-muted-foreground">Yükleniyor...</div>;

  const sortedActive = offers.filter((o) => o.status !== "withdrawn");
  const closed = load.status !== "open";

  return (
    <div className="container mx-auto max-w-5xl px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/talepler/$id" params={{ id }}><ArrowLeft className="h-4 w-4" /> İlana Dön</Link>
        </Button>
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="gap-1">
            <Radio className={`h-3 w-3 ${flash ? "text-success animate-pulse" : "text-primary"}`} />
            Canlı
          </Badge>
          <Badge>{STATUS_LABEL[load.status]}</Badge>
        </div>
      </div>

      <Card className="shadow-card">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="mb-1 flex flex-wrap gap-2">
                <Badge variant="secondary">{vehicleLabel(load.vehicle_type)}</Badge>
              </div>
              <CardTitle className="text-2xl">{load.title}</CardTitle>
              <div className="mt-1 text-sm text-muted-foreground">{load.pickup_address} → {load.delivery_address}</div>
            </div>
            {stats && (
              <div className="grid grid-cols-3 gap-3 text-center">
                <Stat label="En düşük" value={`${stats.min.toLocaleString("tr-TR")} ₺`} highlight />
                <Stat label="Ortalama" value={`${Math.round(stats.avg).toLocaleString("tr-TR")} ₺`} />
                <Stat label="En yüksek" value={`${stats.max.toLocaleString("tr-TR")} ₺`} />
              </div>
            )}
          </div>
        </CardHeader>
      </Card>

      <StatusTimeline status={load.status} offerCount={sortedActive.length} acceptedAt={offers.find((o) => o.status === "accepted")?.updated_at ?? null} />



      {isCarrier && (
        <Card className={`shadow-card border-2 ${myRank === 1 ? "border-success/60" : "border-primary/30"}`}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Trophy className={`h-5 w-5 ${myRank === 1 ? "text-success" : "text-primary"}`} />
              Senin Durumun
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {myOffer ? (
              <div className="grid gap-4 sm:grid-cols-3">
                <Stat label="Teklifin" value={`${myOffer.price.toLocaleString("tr-TR")} ₺`} highlight />
                <Stat
                  label="Sıralama"
                  value={myRank ? `${myRank}. / ${sortedActive.length}` : "—"}
                  hint={myRank === 1 ? "🏆 En iyi teklif" : best ? `En düşükten ${(myOffer.price - best.price).toLocaleString("tr-TR")} ₺ fazla` : ""}
                />
                <Stat label="Durum" value={OFFER_STATUS_LABEL[myOffer.status]} />
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-border bg-muted/30 p-4 text-center text-sm text-muted-foreground">
                Henüz teklif vermedin. Aşağıdan ilk teklifini gönder.
              </div>
            )}

            {!closed && (myOffer?.status !== "accepted") && (
              <form onSubmit={submitOrUpdate} className="space-y-3 border-t border-border pt-4">
                <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                  <div className="space-y-1.5">
                    <Label htmlFor="new-price">{myOffer ? "Yeni fiyat (TL)" : "Fiyat (TL)"}</Label>
                    <Input id="new-price" type="number" min="0" step="0.01" required
                      placeholder={best ? `En düşük: ${best.price}` : "Örn: 5000"}
                      value={newPrice} onChange={(e) => setNewPrice(e.target.value)} />
                  </div>
                  <div className="flex items-end gap-2">
                    <Button type="submit" variant="hero" disabled={busy}>
                      <TrendingDown className="h-4 w-4" />
                      {myOffer ? "Fiyatı Güncelle" : "Teklif Ver"}
                    </Button>
                    {myOffer && myOffer.status === "pending" && (
                      <Button type="button" variant="outline" onClick={withdraw}>Geri Çek</Button>
                    )}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="new-msg">Mesaj (opsiyonel)</Label>
                  <Textarea id="new-msg" rows={2} maxLength={500}
                    value={newMessage} onChange={(e) => setNewMessage(e.target.value)}
                    placeholder="Müşteriye notunuz..." />
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      )}

      <Card className="shadow-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Activity className="h-5 w-5 text-primary" />
            Anlık Teklif Sıralaması ({sortedActive.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {sortedActive.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">Henüz aktif teklif yok. Yeni teklifler buraya anlık olarak düşecek.</div>
          ) : (
            <div className="divide-y divide-border">
              {sortedActive.map((o, idx) => {
                const mine = o.carrier_id === user?.id;
                return (
                  <div key={o.id} id={`offer-${o.id}`} className={`flex flex-wrap items-center justify-between gap-3 py-3 transition-colors ${mine ? "bg-primary/5 rounded-md px-2 -mx-2" : ""} ${highlightId === o.id ? "ring-2 ring-primary rounded-md bg-primary/10" : ""}`}>
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${idx === 0 ? "bg-success text-success-foreground" : "bg-secondary text-secondary-foreground"}`}>
                        {idx + 1}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Truck className="h-4 w-4 text-primary" />
                          <span className="font-medium truncate">
                            {isOwner || mine ? (names[o.carrier_id] || "Taşıyıcı") : `Taşıyıcı #${idx + 1}`}
                          </span>
                          {mine && <Badge variant="outline">Sen</Badge>}
                          <Badge variant={o.status === "accepted" ? "default" : o.status === "rejected" ? "destructive" : "secondary"}>
                            {OFFER_STATUS_LABEL[o.status]}
                          </Badge>
                        </div>
                        {o.message && (isOwner || mine) && (
                          <p className="mt-1 text-sm text-muted-foreground line-clamp-2">{o.message}</p>
                        )}
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          Güncellendi: {new Date(o.updated_at).toLocaleString("tr-TR")}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className="text-xl font-bold">{o.price.toLocaleString("tr-TR")} ₺</div>
                        {idx > 0 && best && (
                          <div className="text-xs text-muted-foreground">+{(o.price - best.price).toLocaleString("tr-TR")} ₺</div>
                        )}
                      </div>
                      {isOwner && o.status === "pending" && !closed && (
                        <div className="flex gap-2">
                          <Button size="sm" variant="success" onClick={() => updateOfferStatus(o.id, "accepted")}><Check className="h-4 w-4" /> Kabul</Button>
                          <Button size="sm" variant="outline" onClick={() => updateOfferStatus(o.id, "rejected")}><X className="h-4 w-4" /> Red</Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {!isOwner && !isCarrier && (
        <Card className="shadow-card">
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            <MessageSquare className="mx-auto mb-2 h-8 w-8" />
            Bu pazarlığa katılmak için ilan sahibi veya taşıyıcı olmalısın.
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value, hint, highlight }: { label: string; value: string; hint?: string; highlight?: boolean }) {
  return (
    <div className={`rounded-lg border p-3 ${highlight ? "border-primary/40 bg-primary/5" : "border-border bg-card"}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-lg font-bold">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

function StatusTimeline({ status, offerCount, acceptedAt }: { status: string; offerCount: number; acceptedAt: string | null }) {
  const steps = [
    { key: "open", label: "İlan Açıldı" },
    { key: "tender", label: offerCount >= 2 ? `İhale (${offerCount} teklif)` : offerCount === 1 ? "1 Teklif Alındı" : "Teklif Bekleniyor" },
    { key: "assigned", label: "Taşıyıcı Atandı" },
    { key: "in_transit", label: "Yolda" },
    { key: "completed", label: "Tamamlandı" },
  ];
  const order = ["open", "assigned", "in_transit", "completed"];
  const currentIdx = Math.max(0, order.indexOf(status));
  const isAt = (key: string) => {
    if (key === "open") return true;
    if (key === "tender") return offerCount > 0 || currentIdx >= 1;
    return order.indexOf(key) <= currentIdx;
  };
  return (
    <Card className="shadow-card">
      <CardContent className="p-4">
        <div className="flex items-center justify-between gap-1 overflow-x-auto">
          {steps.map((s, i) => {
            const done = isAt(s.key);
            const isCurrent =
              (s.key === "tender" && status === "open" && offerCount > 0) ||
              (s.key === status) ||
              (s.key === "open" && status === "open" && offerCount === 0);
            return (
              <div key={s.key} className="flex flex-1 items-center gap-1 min-w-fit">
                <div className="flex flex-col items-center gap-1">
                  <div className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"} ${isCurrent ? "ring-2 ring-primary/40 animate-pulse" : ""}`}>
                    {done ? "✓" : i + 1}
                  </div>
                  <div className={`whitespace-nowrap text-[10px] ${done ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{s.label}</div>
                  {s.key === "assigned" && acceptedAt && (
                    <div className="text-[9px] text-muted-foreground">{new Date(acceptedAt).toLocaleString("tr-TR")}</div>
                  )}
                </div>
                {i < steps.length - 1 && (
                  <div className={`mx-1 h-0.5 flex-1 min-w-[18px] ${isAt(steps[i + 1].key) ? "bg-primary" : "bg-muted"}`} />
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

