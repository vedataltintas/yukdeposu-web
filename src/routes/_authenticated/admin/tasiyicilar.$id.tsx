import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { adminGetCarrierStats, adminUpdateCarrierInfo } from "@/lib/admin.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ArrowLeft, Building2, Pencil, FileText, MapPin } from "lucide-react";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { VehiclesSection } from "@/components/admin/VehiclesSection";

export const Route = createFileRoute("/_authenticated/admin/tasiyicilar/$id")({
  component: CarrierDetail,
});

const fmt = (n: number) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(n);

function CarrierDetail() {
  const { id } = Route.useParams();
  const fn = useServerFn(adminGetCarrierStats);
  const updateFn = useServerFn(adminUpdateCarrierInfo);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["admin-carrier", id],
    queryFn: () => fn({ data: { carrierId: id } }),
  });

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ company_name: "", tax_no: "", tax_office: "", address: "" });

  useEffect(() => {
    if (data?.profile) {
      setForm({
        company_name: (data.profile as any).company_name ?? "",
        tax_no: (data.profile as any).tax_no ?? "",
        tax_office: (data.profile as any).tax_office ?? "",
        address: (data.profile as any).address ?? "",
      });
    }
  }, [data?.profile]);

  const mut = useMutation({
    mutationFn: () =>
      updateFn({
        data: {
          carrierId: id,
          company_name: form.company_name || null,
          tax_no: form.tax_no || null,
          tax_office: form.tax_office || null,
          address: form.address || null,
        },
      }),
    onSuccess: () => {
      toast.success("Taşıyıcı bilgileri güncellendi");
      qc.invalidateQueries({ queryKey: ["admin-carrier", id] });
      setOpen(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Güncellenemedi"),
  });

  if (isLoading || !data) return <div className="text-muted-foreground">Yükleniyor...</div>;

  const p = data.profile as any;

  return (
    <div className="space-y-6">
      <Link to="/admin/tasiyicilar" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Taşıyıcılar
      </Link>

      {/* Şirket / Vergi bilgi kartı */}
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Building2 className="h-5 w-5 text-primary" />
              {p?.company_name || p?.full_name || "Taşıyıcı"}
            </CardTitle>
            <p className="text-sm text-muted-foreground">{p?.full_name ?? "—"} · {p?.phone ?? "telefon yok"}</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-xs text-muted-foreground">Genel Toplam</div>
              <div className="text-xl font-bold">{fmt(data.grand_total)}</div>
            </div>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm">
                  <Pencil className="mr-2 h-4 w-4" /> Düzenle
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Taşıyıcı Bilgileri</DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label>Araç Sahibi / Şirket Adı</Label>
                    <Input value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Vergi No</Label>
                      <Input value={form.tax_no} onChange={(e) => setForm({ ...form, tax_no: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <Label>Vergi Dairesi</Label>
                      <Input value={form.tax_office} onChange={(e) => setForm({ ...form, tax_office: e.target.value })} />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label>Adres</Label>
                    <Textarea rows={3} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="ghost" onClick={() => setOpen(false)}>İptal</Button>
                  <Button onClick={() => mut.mutate()} disabled={mut.isPending}>
                    {mut.isPending ? "Kaydediliyor..." : "Kaydet"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <InfoField icon={<Building2 className="h-4 w-4" />} label="Araç Sahibi / Şirket" value={p?.company_name} />
            <InfoField icon={<FileText className="h-4 w-4" />} label="Vergi No" value={p?.tax_no} />
            <InfoField icon={<FileText className="h-4 w-4" />} label="Vergi Dairesi" value={p?.tax_office} />
            <InfoField icon={<MapPin className="h-4 w-4" />} label="Adres" value={p?.address} />
          </div>
        </CardContent>
      </Card>

      <VehiclesSection carrierId={id} />



      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Aylık Toplam</CardTitle></CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Ay</TableHead><TableHead className="text-right">Fatura</TableHead><TableHead className="text-right">Tutar</TableHead></TableRow></TableHeader>
              <TableBody>
                {data.monthly.length === 0 && <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground">Veri yok</TableCell></TableRow>}
                {data.monthly.map((r) => (
                  <TableRow key={r.period}><TableCell>{r.period}</TableCell><TableCell className="text-right">{r.count}</TableCell><TableCell className="text-right font-medium">{fmt(r.total)}</TableCell></TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Yıllık Toplam</CardTitle></CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Yıl</TableHead><TableHead className="text-right">Fatura</TableHead><TableHead className="text-right">Tutar</TableHead></TableRow></TableHeader>
              <TableBody>
                {data.yearly.length === 0 && <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground">Veri yok</TableCell></TableRow>}
                {data.yearly.map((r) => (
                  <TableRow key={r.period}><TableCell>{r.period}</TableCell><TableCell className="text-right">{r.count}</TableCell><TableCell className="text-right font-medium">{fmt(r.total)}</TableCell></TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Tüm Faturalar</CardTitle></CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Tarih</TableHead><TableHead>Kaynak</TableHead><TableHead>Not</TableHead><TableHead className="text-right">Tutar</TableHead></TableRow></TableHeader>
            <TableBody>
              {data.invoices.length === 0 && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">Fatura yok</TableCell></TableRow>}
              {data.invoices.map((i: any) => (
                <TableRow key={i.id}>
                  <TableCell>{new Date(i.issued_at).toLocaleDateString("tr-TR")}</TableCell>
                  <TableCell>{i.source === "auto" ? "Otomatik" : "Manuel"}</TableCell>
                  <TableCell className="max-w-[280px] truncate">{i.notes ?? "—"}</TableCell>
                  <TableCell className="text-right font-medium">{fmt(Number(i.amount))}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function InfoField({ icon, label, value }: { icon: React.ReactNode; label: string; value?: string | null }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className="text-sm font-medium whitespace-pre-wrap">{value || <span className="text-muted-foreground italic font-normal">Belirtilmemiş</span>}</div>
    </div>
  );
}
