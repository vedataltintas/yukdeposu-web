import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, Download, FileText, Clock, ShieldCheck } from "lucide-react";
import jsPDF from "jspdf";

export const Route = createFileRoute("/_authenticated/sozlesmeler/$id")({
  head: () => ({ meta: [{ title: "Sözleşme — ulax" }] }),
  component: ContractDetail,
});

type Contract = {
  id: string;
  request_id: string;
  customer_id: string;
  carrier_id: string;
  price: number;
  content: string;
  customer_approved_at: string | null;
  carrier_approved_at: string | null;
  fully_signed_at: string | null;
  created_at: string;
};

function ContractDetail() {
  const { id } = Route.useParams();
  const { user } = useAuth();
  const [c, setC] = useState<Contract | null>(null);
  const [names, setNames] = useState<{ customer?: string; carrier?: string }>({});
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    const { data, error } = await supabase
      .from("contracts" as never)
      .select("*")
      .eq("request_id", id)
      .maybeSingle();
    if (error) toast.error(error.message);
    const row = (data ?? null) as unknown as Contract | null;
    setC(row);
    setLoading(false);
    if (row) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", [row.customer_id, row.carrier_id]);
      const map: Record<string, string> = {};
      (profs ?? []).forEach((p) => { map[p.id] = p.full_name ?? ""; });
      setNames({ customer: map[row.customer_id], carrier: map[row.carrier_id] });
    }
  };

  useEffect(() => {
    load();
    const ch = supabase
      .channel(`contract-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "contracts", filter: `request_id=eq.${id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (loading) return <div className="container mx-auto px-4 py-10 text-muted-foreground">Yükleniyor...</div>;
  if (!c) return (
    <div className="container mx-auto max-w-3xl px-4 py-10 space-y-4">
      <Card><CardContent className="py-10 text-center text-muted-foreground">Bu talebe ait sözleşme bulunamadı.</CardContent></Card>
      <Button variant="ghost" asChild><Link to="/sozlesmeler"><ArrowLeft className="h-4 w-4" /> Sözleşmelere Dön</Link></Button>
    </div>
  );

  const iAmCustomer = user?.id === c.customer_id;
  const iAmCarrier = user?.id === c.carrier_id;
  const myApprovedAt = iAmCustomer ? c.customer_approved_at : iAmCarrier ? c.carrier_approved_at : null;
  const canApprove = (iAmCustomer || iAmCarrier) && !myApprovedAt;

  const approve = async () => {
    if (!user) return;
    setBusy(true);
    const patch = iAmCustomer
      ? { customer_approved_at: new Date().toISOString() }
      : { carrier_approved_at: new Date().toISOString() };
    const { error } = await (supabase.from("contracts" as never) as any).update(patch).eq("id", c.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Sözleşme onaylandı");
  };

  const downloadPdf = () => {
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const margin = 48;
    const width = doc.internal.pageSize.getWidth() - margin * 2;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);
    const lines = doc.splitTextToSize(c.content, width);
    let y = margin;
    const pageHeight = doc.internal.pageSize.getHeight();
    lines.forEach((line: string) => {
      if (y > pageHeight - margin) { doc.addPage(); y = margin; }
      doc.text(line, margin, y);
      y += 15;
    });
    y += 20;
    if (y > pageHeight - margin - 80) { doc.addPage(); y = margin; }
    doc.setFontSize(10);
    doc.text(`Müşteri onayı : ${c.customer_approved_at ? new Date(c.customer_approved_at).toLocaleString("tr-TR") : "Beklemede"}`, margin, y); y += 15;
    doc.text(`Taşıyıcı onayı: ${c.carrier_approved_at ? new Date(c.carrier_approved_at).toLocaleString("tr-TR") : "Beklemede"}`, margin, y); y += 15;
    if (c.fully_signed_at) { doc.text(`Yürürlük tarihi: ${new Date(c.fully_signed_at).toLocaleString("tr-TR")}`, margin, y); }
    doc.save(`sozlesme-${c.request_id.slice(0, 8)}.pdf`);
  };

  return (
    <div className="container mx-auto max-w-3xl px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/sozlesmeler"><ArrowLeft className="h-4 w-4" /> Sözleşmelere Dön</Link>
        </Button>
        <div className="flex gap-2">
          {c.fully_signed_at ? (
            <Badge className="gap-1 bg-success text-success-foreground"><ShieldCheck className="h-3 w-3" /> Yürürlükte</Badge>
          ) : (
            <Badge variant="outline" className="gap-1"><Clock className="h-3 w-3" /> Onay bekleniyor</Badge>
          )}
        </div>
      </div>

      <Card className="shadow-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><FileText className="h-5 w-5 text-primary" /> Taşıma Hizmeti Sözleşmesi</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <pre className="whitespace-pre-wrap break-words rounded-lg border border-border bg-muted/30 p-4 text-sm leading-relaxed font-sans">
{c.content}
          </pre>

          <div className="grid gap-3 sm:grid-cols-2">
            <SignatureBox
              label="Müşteri"
              name={names.customer || "—"}
              at={c.customer_approved_at}
            />
            <SignatureBox
              label="Taşıyıcı"
              name={names.carrier || "—"}
              at={c.carrier_approved_at}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <Button variant="outline" onClick={downloadPdf}>
              <Download className="h-4 w-4" /> PDF İndir
            </Button>
            {canApprove ? (
              <Button variant="hero" onClick={approve} disabled={busy}>
                <CheckCircle2 className="h-4 w-4" /> Okudum, Onaylıyorum
              </Button>
            ) : (iAmCustomer || iAmCarrier) ? (
              <span className="text-sm text-muted-foreground inline-flex items-center gap-1">
                <CheckCircle2 className="h-4 w-4 text-success" />
                Onayınız {new Date(myApprovedAt!).toLocaleString("tr-TR")} tarihinde alındı.
              </span>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function SignatureBox({ label, name, at }: { label: string; name: string; at: string | null }) {
  return (
    <div className={`rounded-lg border p-3 ${at ? "border-success/50 bg-success/5" : "border-dashed border-border bg-muted/20"}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 font-semibold">{name}</div>
      {at ? (
        <div className="mt-1 inline-flex items-center gap-1 text-xs text-success">
          <CheckCircle2 className="h-3 w-3" /> Onayladı — {new Date(at).toLocaleString("tr-TR")}
        </div>
      ) : (
        <div className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
          <Clock className="h-3 w-3" /> Onay bekleniyor
        </div>
      )}
    </div>
  );
}
