import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { OFFER_STATUS_LABEL, STATUS_LABEL } from "@/lib/constants";
import { Inbox, MessageSquare, Activity } from "lucide-react";

export const Route = createFileRoute("/_authenticated/gelen-teklifler")({
  head: () => ({ meta: [{ title: "Gelen Teklifler — ulax" }] }),
  component: IncomingOffers,
});

type Row = {
  id: string;
  title: string;
  pickup_address: string;
  delivery_address: string;
  status: string;
  created_at: string;
  offers: { id: string; price: number; status: string; carrier_id: string; created_at: string }[];
};

function IncomingOffers() {
  const { user } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchAll = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("load_requests")
      .select("id,title,pickup_address,delivery_address,status,created_at,offers(id,price,status,carrier_id,created_at)")
      .eq("customer_id", user.id)
      .order("created_at", { ascending: false });
    setRows((data ?? []) as Row[]);
    setLoading(false);
  };

  useEffect(() => {
    fetchAll();
    if (!user) return;
    const ch = supabase
      .channel(`incoming-offers-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "offers" }, () => fetchAll())
      .on("postgres_changes", { event: "*", schema: "public", table: "load_requests", filter: `customer_id=eq.${user.id}` }, () => fetchAll())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const withOffers = rows.filter((r) => r.offers && r.offers.length > 0);
  const totalOffers = withOffers.reduce((acc, r) => acc + r.offers.length, 0);

  return (
    <div className="container mx-auto px-4 py-10">
      <div className="mb-6 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Gelen Teklifler</h1>
          <p className="mt-1 text-sm text-muted-foreground">İlanlarınıza taşıyıcılardan gelen tüm teklifler ({totalOffers})</p>
        </div>
      </div>

      {loading ? (
        <div className="py-16 text-center text-muted-foreground">Yükleniyor...</div>
      ) : withOffers.length === 0 ? (
        <Card className="shadow-card">
          <CardContent className="py-16 text-center text-muted-foreground">
            <Inbox className="mx-auto h-12 w-12" />
            <p className="mt-4">Henüz teklif almadınız.</p>
            <Button variant="hero" className="mt-4" asChild>
              <Link to="/yeni-ilan">Yeni Yük İlanı Oluştur</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {withOffers.map((r) => {
            const pending = r.offers.filter((o) => o.status === "pending").length;
            const best = r.offers.reduce<number | null>((m, o) => (m === null || o.price < m ? o.price : m), null);
            return (
              <Card key={r.id} className="shadow-card">
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="mb-1 flex items-center gap-2">
                        <Badge>{STATUS_LABEL[r.status]}</Badge>
                        <Badge variant="secondary">{r.offers.length} teklif</Badge>
                        {pending > 0 && <Badge variant="outline">{pending} bekliyor</Badge>}
                      </div>
                      <CardTitle className="text-lg">{r.title}</CardTitle>
                      <div className="mt-1 text-sm text-muted-foreground">{r.pickup_address} → {r.delivery_address}</div>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      {best !== null && (
                        <div className="text-right">
                          <div className="text-xs text-muted-foreground">En düşük</div>
                          <div className="text-2xl font-bold">{best.toLocaleString("tr-TR")} ₺</div>
                        </div>
                      )}
                      <div className="flex gap-2">
                        <Button size="sm" variant="hero" asChild>
                          <Link to="/pazarlik/$id" params={{ id: r.id }}><Activity className="h-4 w-4" /> Pazarlık</Link>
                        </Button>
                        <Button size="sm" variant="outline" asChild>
                          <Link to="/talepler/$id" params={{ id: r.id }}><MessageSquare className="h-4 w-4" /> Detay</Link>
                        </Button>
                      </div>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="divide-y divide-border">
                    {[...r.offers].sort((a, b) => a.price - b.price).slice(0, 3).map((o, idx) => (
                      <div key={o.id} className="flex items-center justify-between py-2 text-sm">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{idx + 1}</span>
                          <Badge variant={o.status === "accepted" ? "default" : o.status === "rejected" ? "destructive" : "secondary"}>
                            {OFFER_STATUS_LABEL[o.status]}
                          </Badge>
                          <span className="text-muted-foreground">{new Date(o.created_at).toLocaleString("tr-TR")}</span>
                        </div>
                        <div className="font-semibold">{o.price.toLocaleString("tr-TR")} ₺</div>
                      </div>
                    ))}
                    {r.offers.length > 3 && (
                      <div className="pt-2 text-center text-xs text-muted-foreground">+{r.offers.length - 3} teklif daha — Pazarlık ekranında gör</div>
                    )}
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
