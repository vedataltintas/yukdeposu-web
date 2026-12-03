import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { adminListInvoices, adminCreateInvoice } from "@/lib/admin.functions";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useState } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/faturalar")({
  component: InvoicesPage,
});

const fmt = (n: number) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(Number(n));

function InvoicesPage() {
  const fn = useServerFn(adminListInvoices);
  const createFn = useServerFn(adminCreateInvoice);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["admin-invoices"], queryFn: () => fn() });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ requestId: "", carrierId: "", customerId: "", amount: "", notes: "" });
  const [filterMonth, setFilterMonth] = useState<string>("");

  const filtered = (data ?? []).filter((i: any) => {
    if (!filterMonth) return true;
    return new Date(i.issued_at).toISOString().slice(0, 7) === filterMonth;
  });

  const submit = async () => {
    const amount = Number(form.amount);
    if (!amount || amount <= 0) return toast.error("Tutar gerekli");
    try {
      await createFn({
        data: {
          requestId: form.requestId || undefined,
          carrierId: form.carrierId || undefined,
          customerId: form.customerId || undefined,
          amount,
          notes: form.notes || undefined,
        },
      });
      toast.success("Fatura oluşturuldu");
      setOpen(false);
      setForm({ requestId: "", carrierId: "", customerId: "", amount: "", notes: "" });
      qc.invalidateQueries({ queryKey: ["admin-invoices"] });
    } catch (e: any) {
      toast.error(e.message ?? "Hata");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Faturalar</h1>
        <div className="flex items-end gap-3">
          <div>
            <Label htmlFor="fm" className="text-xs">Ay filtresi</Label>
            <Input id="fm" type="month" value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)} className="h-9 w-[160px]" />
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4" /> Manuel Fatura</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Manuel Fatura Ekle</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <div><Label>Talep ID (opsiyonel)</Label><Input value={form.requestId} onChange={(e) => setForm({ ...form, requestId: e.target.value })} placeholder="UUID" /></div>
                <div><Label>Taşıyıcı ID (opsiyonel)</Label><Input value={form.carrierId} onChange={(e) => setForm({ ...form, carrierId: e.target.value })} placeholder="UUID" /></div>
                <div><Label>Müşteri ID (opsiyonel)</Label><Input value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })} placeholder="UUID" /></div>
                <div><Label>Tutar (₺) *</Label><Input type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
                <div><Label>Not</Label><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={500} /></div>
              </div>
              <DialogFooter><Button onClick={submit}>Kaydet</Button></DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tarih</TableHead>
              <TableHead>Taşıyıcı</TableHead>
              <TableHead>Müşteri</TableHead>
              <TableHead>Kaynak</TableHead>
              <TableHead className="text-right">Tutar</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">Yükleniyor...</TableCell></TableRow>}
            {!isLoading && filtered.length === 0 && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">Fatura yok</TableCell></TableRow>}
            {filtered.map((i: any) => (
              <TableRow key={i.id}>
                <TableCell>{new Date(i.issued_at).toLocaleDateString("tr-TR")}</TableCell>
                <TableCell>{i.carrier_name ?? "—"}</TableCell>
                <TableCell>{i.customer_name ?? "—"}</TableCell>
                <TableCell>{i.source === "auto" ? "Otomatik" : "Manuel"}</TableCell>
                <TableCell className="text-right font-medium">{fmt(i.amount)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
