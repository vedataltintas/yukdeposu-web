import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { adminListCustomers } from "@/lib/admin.functions";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { WhatsAppButton } from "@/components/WhatsAppButton";

export const Route = createFileRoute("/_authenticated/admin/musteriler")({
  component: CustomersPage,
});

const fmt = (n: number) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(n);

function CustomersPage() {
  const fn = useServerFn(adminListCustomers);
  const { data, isLoading } = useQuery({ queryKey: ["admin-customers"], queryFn: () => fn() });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">Kayıtlı Müşteriler</h1>
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ad Soyad</TableHead>
              <TableHead>Telefon</TableHead>
              <TableHead>İletişim</TableHead>
              <TableHead className="text-right">İlan</TableHead>
              <TableHead className="text-right">Tamamlanan</TableHead>
              <TableHead className="text-right">Harcama</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">Yükleniyor...</TableCell></TableRow>}
            {data?.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">Müşteri yok</TableCell></TableRow>}
            {data?.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-medium">{c.full_name ?? "—"}</TableCell>
                <TableCell>{c.phone ?? "—"}</TableCell>
                <TableCell>
                  <WhatsAppButton
                    phone={c.phone}
                    message={`Merhaba ${c.full_name ?? ""}, ulax yönetiminden yazıyorum.`}
                  />
                </TableCell>
                <TableCell className="text-right">{c.requests}</TableCell>
                <TableCell className="text-right">{c.completed}</TableCell>
                <TableCell className="text-right font-medium">{fmt(c.total_spend)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
