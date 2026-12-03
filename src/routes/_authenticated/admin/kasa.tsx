import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { adminListLedger } from "@/lib/admin.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Wallet } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/kasa")({
  component: KasaPage,
});

const fmt = (n: number) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(Number(n));

function KasaPage() {
  const fn = useServerFn(adminListLedger);
  const { data, isLoading } = useQuery({ queryKey: ["admin-ledger"], queryFn: () => fn() });

  if (isLoading || !data) return <div className="text-muted-foreground">Yükleniyor...</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Admin Kasa</h1>
          <p className="text-sm text-muted-foreground">Tamamlanan her taşımadan %5 komisyon.</p>
        </div>
        <Card className="min-w-[220px]">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm text-muted-foreground">Kasa Bakiyesi</CardTitle>
            <Wallet className="h-4 w-4 text-rose-600" />
          </CardHeader>
          <CardContent><div className="text-2xl font-bold">{fmt(data.total)}</div></CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Aylık</CardTitle></CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Ay</TableHead><TableHead className="text-right">Tutar</TableHead></TableRow></TableHeader>
              <TableBody>
                {data.monthly.length === 0 && <TableRow><TableCell colSpan={2} className="text-center text-muted-foreground">Veri yok</TableCell></TableRow>}
                {data.monthly.map(([k, v]) => (
                  <TableRow key={k}><TableCell>{k}</TableCell><TableCell className="text-right font-medium">{fmt(v)}</TableCell></TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Yıllık</CardTitle></CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Yıl</TableHead><TableHead className="text-right">Tutar</TableHead></TableRow></TableHeader>
              <TableBody>
                {data.yearly.length === 0 && <TableRow><TableCell colSpan={2} className="text-center text-muted-foreground">Veri yok</TableCell></TableRow>}
                {data.yearly.map(([k, v]) => (
                  <TableRow key={k}><TableCell>{k}</TableCell><TableCell className="text-right font-medium">{fmt(v)}</TableCell></TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Hareketler</CardTitle></CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Tarih</TableHead><TableHead>Taşıyıcı</TableHead><TableHead>Talep</TableHead><TableHead className="text-right">Komisyon</TableHead></TableRow></TableHeader>
            <TableBody>
              {data.rows.length === 0 && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">Hareket yok</TableCell></TableRow>}
              {data.rows.map((r: any) => (
                <TableRow key={r.id}>
                  <TableCell>{new Date(r.created_at).toLocaleString("tr-TR")}</TableCell>
                  <TableCell>{r.carrier_name ?? "—"}</TableCell>
                  <TableCell className="font-mono text-xs">{r.request_id?.slice(0, 8) ?? "—"}</TableCell>
                  <TableCell className="text-right font-medium">{fmt(r.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
