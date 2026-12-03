import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FileText, ChevronRight, CheckCircle2, Clock } from "lucide-react";

export const Route = createFileRoute("/_authenticated/sozlesmeler")({
  head: () => ({ meta: [{ title: "Sözleşmelerim — ulax" }] }),
  component: ContractsList,
});

type ContractRow = {
  id: string;
  request_id: string;
  customer_id: string;
  carrier_id: string;
  price: number;
  customer_approved_at: string | null;
  carrier_approved_at: string | null;
  fully_signed_at: string | null;
  created_at: string;
  load_requests: { title: string; pickup_address: string; delivery_address: string } | null;
};

function ContractsList() {
  const { user } = useAuth();
  const [rows, setRows] = useState<ContractRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase
        .from("contracts" as never)
        .select("id, request_id, customer_id, carrier_id, price, customer_approved_at, carrier_approved_at, fully_signed_at, created_at, load_requests(title, pickup_address, delivery_address)")
        .order("created_at", { ascending: false });
      setRows((data ?? []) as unknown as ContractRow[]);
      setLoading(false);
    })();
  }, [user]);

  return (
    <div className="container mx-auto max-w-5xl px-4 py-8 space-y-6">
      <div className="flex items-center gap-3">
        <FileText className="h-6 w-6 text-primary" />
        <h1 className="text-2xl font-bold">Sözleşmelerim</h1>
      </div>

      {loading ? (
        <div className="text-muted-foreground">Yükleniyor...</div>
      ) : rows.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">Henüz sözleşmeniz yok. Bir teklif kabul edildiğinde sözleşme otomatik oluşturulur.</CardContent></Card>
      ) : (
        <div className="grid gap-3">
          {rows.map((c) => {
            const iAmCustomer = user?.id === c.customer_id;
            const myApproved = iAmCustomer ? !!c.customer_approved_at : !!c.carrier_approved_at;
            const fullySigned = !!c.fully_signed_at;
            return (
              <Card key={c.id} className="shadow-card">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <CardTitle className="text-lg truncate">{c.load_requests?.title ?? "Taşıma sözleşmesi"}</CardTitle>
                      <div className="mt-1 text-sm text-muted-foreground truncate">
                        {c.load_requests?.pickup_address} → {c.load_requests?.delivery_address}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="secondary">{c.price.toLocaleString("tr-TR")} ₺</Badge>
                      {fullySigned ? (
                        <Badge className="gap-1 bg-success text-success-foreground"><CheckCircle2 className="h-3 w-3" /> İmzalandı</Badge>
                      ) : myApproved ? (
                        <Badge variant="outline" className="gap-1"><Clock className="h-3 w-3" /> Karşı taraf bekleniyor</Badge>
                      ) : (
                        <Badge className="gap-1"><Clock className="h-3 w-3" /> Onayın bekleniyor</Badge>
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <Button variant="outline" size="sm" asChild>
                    <Link to="/sozlesmeler/$id" params={{ id: c.request_id }}>
                      Sözleşmeyi Aç <ChevronRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
