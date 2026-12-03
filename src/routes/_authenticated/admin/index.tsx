import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { adminOverview } from "@/lib/admin.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Truck, Users, Package, TrendingUp, Wallet } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/")({
  component: AdminOverview,
});

const fmt = (n: number) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 0 }).format(n);

function AdminOverview() {
  const fn = useServerFn(adminOverview);
  const { data, isLoading } = useQuery({ queryKey: ["admin-overview"], queryFn: () => fn() });

  if (isLoading || !data) return <div className="text-muted-foreground">Yükleniyor...</div>;

  const cards = [
    { label: "Taşıyıcı", value: data.carriers, icon: Truck, color: "text-blue-600" },
    { label: "Müşteri", value: data.customers, icon: Users, color: "text-emerald-600" },
    { label: "Açık İlan", value: data.open_requests, icon: Package, color: "text-amber-600" },
    { label: "Bu Ay Ciro", value: fmt(data.revenue_month), icon: TrendingUp, color: "text-violet-600" },
    { label: "Bu Yıl Ciro", value: fmt(data.revenue_year), icon: TrendingUp, color: "text-violet-600" },
    { label: "Kasa (toplam)", value: fmt(data.cash_total), icon: Wallet, color: "text-rose-600" },
    { label: "Kasa (bu ay)", value: fmt(data.cash_month), icon: Wallet, color: "text-rose-600" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Genel Bakış</h1>
        <p className="text-sm text-muted-foreground">Sistemdeki anahtar metrikler.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <Card key={c.label}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{c.label}</CardTitle>
              <c.icon className={`h-4 w-4 ${c.color}`} />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{c.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
