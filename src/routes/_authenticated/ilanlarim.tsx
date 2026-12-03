import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { STATUS_LABEL, vehicleLabel } from "@/lib/constants";
import { Package, ArrowRight, MapPin, PlusCircle } from "lucide-react";

export const Route = createFileRoute("/_authenticated/ilanlarim")({
  head: () => ({ meta: [{ title: "İlanlarım — ulax" }] }),
  component: MyLoads,
});

function MyLoads() {
  const { user } = useAuth();
  const [items, setItems] = useState<any[]>([]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase.from("load_requests").select("*").eq("customer_id", user.id).order("created_at", { ascending: false });
      setItems(data ?? []);
    })();
  }, [user]);

  return (
    <div className="container mx-auto px-4 py-10">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-3xl font-bold">İlanlarım</h1>
        <Button variant="hero" asChild><Link to="/yeni-ilan"><PlusCircle className="h-4 w-4" /> Yeni İlan</Link></Button>
      </div>
      {items.length === 0 ? (
        <Card className="shadow-card"><CardContent className="py-16 text-center text-muted-foreground"><Package className="mx-auto h-12 w-12" /><p className="mt-4">Henüz ilanınız yok.</p></CardContent></Card>
      ) : (
        <div className="grid gap-4">
          {items.map((l) => (
            <Card key={l.id} className="shadow-card transition-shadow hover:shadow-brand">
              <CardContent className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex-1">
                    <div className="mb-2 flex flex-wrap gap-2"><Badge variant="secondary">{vehicleLabel(l.vehicle_type)}</Badge><Badge>{STATUS_LABEL[l.status]}</Badge></div>
                    <h3 className="text-lg font-semibold">{l.title}</h3>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      <MapPin className="h-4 w-4 text-primary" /> {l.pickup_address}
                      <ArrowRight className="h-4 w-4" />
                      <MapPin className="h-4 w-4 text-success" /> {l.delivery_address}
                    </div>
                  </div>
                  <Button variant="outline" asChild><Link to="/talepler/$id" params={{ id: l.id }}>Yönet</Link></Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
