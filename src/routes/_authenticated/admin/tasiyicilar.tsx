import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { adminListCarriers } from "@/lib/admin.functions";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { WhatsAppButton } from "@/components/WhatsAppButton";

export const Route = createFileRoute("/_authenticated/admin/tasiyicilar")({
  component: CarriersPage,
});

const fmt = (n: number) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(n);

function CarriersPage() {
  const fn = useServerFn(adminListCarriers);
  const { data, isLoading } = useQuery({ queryKey: ["admin-carriers"], queryFn: () => fn() });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">Kayıtlı Taşıyıcılar</h1>
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ad Soyad</TableHead>
              <TableHead>Telefon</TableHead>
              <TableHead>İletişim</TableHead>
              <TableHead className="text-right">Taşıma</TableHead>
              <TableHead className="text-right">Fatura</TableHead>
              <TableHead className="text-right">Toplam Tutar</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">Yükleniyor...</TableCell></TableRow>
            )}
            {data?.length === 0 && (
              <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">Kayıtlı taşıyıcı yok</TableCell></TableRow>
            )}
            {data?.map((c) => (
              <TableRow key={c.id}>
                <TableCell>
                  <Link to="/admin/tasiyicilar/$id" params={{ id: c.id }} className="font-medium text-primary hover:underline">
                    {c.full_name ?? "—"}
                  </Link>
                </TableCell>
                <TableCell>{c.phone ?? "—"}</TableCell>
                <TableCell>
                  <WhatsAppButton
                    phone={c.phone}
                    message={`Merhaba ${c.full_name ?? ""}, ulax yönetiminden yazıyorum.`}
                  />
                </TableCell>
                <TableCell className="text-right">{c.shipments}</TableCell>
                <TableCell className="text-right">{c.invoice_count}</TableCell>
                <TableCell className="text-right font-medium">{fmt(c.total_amount)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
