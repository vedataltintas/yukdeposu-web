import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { OFFER_STATUS_LABEL } from "@/lib/constants";
import { MessageSquare } from "lucide-react";

export const Route = createFileRoute("/_authenticated/tekliflerim")({
  head: () => ({ meta: [{ title: "Tekliflerim — ulax" }] }),
  component: MyOffers,
});

function MyOffers() {
  const { user } = useAuth();
  const [items, setItems] = useState<any[]>([]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase
        .from("offers")
        .select("*, load_requests:request_id(id,title,pickup_address,delivery_address,status)")
        .eq("carrier_id", user.id)
        .order("created_at", { ascending: false });
      setItems(data ?? []);
    })();
  }, [user]);

  return (
    <div className="container mx-auto px-4 py-10">
      <h1 className="mb-6 text-3xl font-bold">Tekliflerim</h1>
      {items.length === 0 ? (
        <Card className="shadow-card"><CardContent className="py-16 text-center text-muted-foreground"><MessageSquare className="mx-auto h-12 w-12" /><p className="mt-4">Henüz teklif vermediniz.</p><Button variant="hero" className="mt-4" asChild><Link to="/talepler">Talepleri Gör</Link></Button></CardContent></Card>
      ) : (
        <div className="grid gap-4">
          {items.map((o) => (
            <Card key={o.id} className="shadow-card">
              <CardContent className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex-1">
                    <div className="mb-1 flex items-center gap-2">
                      <Badge variant={o.status === "accepted" ? "default" : o.status === "rejected" ? "destructive" : "secondary"}>{OFFER_STATUS_LABEL[o.status]}</Badge>
                      <span className="text-xs text-muted-foreground">{new Date(o.created_at).toLocaleString("tr-TR")}</span>
                    </div>
                    <h3 className="text-lg font-semibold">{o.load_requests?.title}</h3>
                    <div className="mt-1 text-sm text-muted-foreground">{o.load_requests?.pickup_address} → {o.load_requests?.delivery_address}</div>
                    {o.message && <p className="mt-2 text-sm">{o.message}</p>}
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <div className="text-2xl font-bold">{o.price.toLocaleString("tr-TR")} ₺</div>
                    <Button size="sm" variant="hero" asChild><Link to="/pazarlik/$id" params={{ id: o.request_id }}>Pazarlık</Link></Button>
                    <Button size="sm" variant="outline" asChild><Link to="/talepler/$id" params={{ id: o.request_id }}>İlana Git</Link></Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
