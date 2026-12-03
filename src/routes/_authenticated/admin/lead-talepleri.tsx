import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Inbox,
  Mail,
  Phone,
  Search,
  Trash2,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/lead-talepleri")({
  component: LeadsPage,
});

const STATUS_LABEL: Record<string, string> = {
  new: "Yeni",
  contacted: "İletişime Geçildi",
  qualified: "Nitelikli",
  converted: "Dönüşüm",
  closed: "Kapatıldı",
  spam: "Spam",
};

const STATUS_VARIANT: Record<
  string,
  "default" | "secondary" | "destructive" | "outline"
> = {
  new: "default",
  contacted: "secondary",
  qualified: "secondary",
  converted: "default",
  closed: "outline",
  spam: "destructive",
};

const RANGE_OPTIONS = [
  { key: "24h", label: "Son 24 saat", ms: 24 * 60 * 60_000 },
  { key: "7d", label: "Son 7 gün", ms: 7 * 24 * 60 * 60_000 },
  { key: "30d", label: "Son 30 gün", ms: 30 * 24 * 60 * 60_000 },
  { key: "all", label: "Tümü", ms: 0 },
] as const;

type Lead = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  message: string | null;
  status: string;
  source: string | null;
  notes: string | null;
  user_agent: string | null;
  ip_hash: string | null;
  created_at: string;
  updated_at: string;
};

function LeadsPage() {
  const qc = useQueryClient();
  const [range, setRange] = useState<(typeof RANGE_OPTIONS)[number]["key"]>("7d");
  const [status, setStatus] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Lead | null>(null);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["admin-leads", range, status],
    queryFn: async (): Promise<Lead[]> => {
      let q = supabase
        .from("leads")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      const opt = RANGE_OPTIONS.find((r) => r.key === range)!;
      if (opt.ms > 0) {
        q = q.gte("created_at", new Date(Date.now() - opt.ms).toISOString());
      }
      if (status !== "all") q = q.eq("status", status);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Lead[];
    },
  });

  const filtered = useMemo(() => {
    if (!data) return [];
    const s = search.trim().toLowerCase();
    if (!s) return data;
    return data.filter(
      (l) =>
        l.full_name.toLowerCase().includes(s) ||
        (l.email ?? "").toLowerCase().includes(s) ||
        (l.phone ?? "").toLowerCase().includes(s) ||
        (l.message ?? "").toLowerCase().includes(s)
    );
  }, [data, search]);

  const stats = useMemo(() => {
    const base = data ?? [];
    return {
      total: base.length,
      new: base.filter((l) => l.status === "new").length,
      contacted: base.filter((l) => l.status === "contacted").length,
      converted: base.filter((l) => l.status === "converted").length,
      spam: base.filter((l) => l.status === "spam").length,
    };
  }, [data]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Inbox className="h-6 w-6" /> İletişim Talepleri
          </h1>
          <p className="text-sm text-muted-foreground">
            Ana sayfa iletişim formundan gelen kayıtlar.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          Yenile
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="Toplam" value={stats.total} />
        <StatCard label="Yeni" value={stats.new} accent />
        <StatCard label="İletişime Geçilen" value={stats.contacted} />
        <StatCard label="Dönüşüm" value={stats.converted} />
        <StatCard label="Spam" value={stats.spam} muted />
      </div>

      {/* Filters */}
      <Card className="flex flex-wrap items-center gap-3 p-3">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Tarih</span>
          <Select value={range} onValueChange={(v) => setRange(v as typeof range)}>
            <SelectTrigger className="h-9 w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RANGE_OPTIONS.map((r) => (
                <SelectItem key={r.key} value={r.key}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Durum</span>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="h-9 w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tümü</SelectItem>
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <SelectItem key={k} value={k}>
                  {v}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="relative ml-auto min-w-[220px] flex-1 md:max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ad, e-posta, telefon, mesaj ara…"
            className="h-9 pl-8"
          />
        </div>
      </Card>

      {/* Table */}
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ad Soyad</TableHead>
              <TableHead>İletişim</TableHead>
              <TableHead>Mesaj</TableHead>
              <TableHead>Durum</TableHead>
              <TableHead>Tarih</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  Yükleniyor…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  Kayıt yok
                </TableCell>
              </TableRow>
            )}
            {filtered.map((l) => (
              <TableRow
                key={l.id}
                onClick={() => setSelected(l)}
                className="cursor-pointer"
              >
                <TableCell className="font-medium">{l.full_name}</TableCell>
                <TableCell>
                  <div className="flex flex-col gap-0.5 text-xs">
                    {l.email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="h-3 w-3" /> {l.email}
                      </span>
                    )}
                    {l.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3 w-3" /> {l.phone}
                      </span>
                    )}
                  </div>
                </TableCell>
                <TableCell className="max-w-[280px] truncate text-sm text-muted-foreground">
                  {l.message ?? "—"}
                </TableCell>
                <TableCell>
                  <Badge variant={STATUS_VARIANT[l.status] ?? "outline"}>
                    {STATUS_LABEL[l.status] ?? l.status}
                  </Badge>
                </TableCell>
                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                  {new Date(l.created_at).toLocaleString("tr-TR")}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <LeadDetailDialog
        lead={selected}
        onClose={() => setSelected(null)}
        onChanged={() => qc.invalidateQueries({ queryKey: ["admin-leads"] })}
      />
    </div>
  );
}

function StatCard({
  label,
  value,
  accent,
  muted,
}: {
  label: string;
  value: number;
  accent?: boolean;
  muted?: boolean;
}) {
  return (
    <Card className="p-4">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div
        className={`mt-1 text-2xl font-bold ${
          accent ? "text-primary" : muted ? "text-muted-foreground" : ""
        }`}
      >
        {value}
      </div>
    </Card>
  );
}

function LeadDetailDialog({
  lead,
  onClose,
  onChanged,
}: {
  lead: Lead | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [status, setStatus] = useState<string>(lead?.status ?? "new");
  const [notes, setNotes] = useState(lead?.notes ?? "");
  const [busy, setBusy] = useState(false);

  // Reset form when a different lead is opened
  useMemo(() => {
    setStatus(lead?.status ?? "new");
    setNotes(lead?.notes ?? "");
  }, [lead?.id]);

  if (!lead) return null;

  async function save() {
    setBusy(true);
    try {
      const { error } = await supabase
        .from("leads")
        .update({ status, notes: notes || null })
        .eq("id", lead!.id);
      if (error) throw error;
      toast.success("Kayıt güncellendi");
      onChanged();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Güncellenemedi");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm("Bu kaydı silmek istediğinize emin misiniz?")) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("leads").delete().eq("id", lead!.id);
      if (error) throw error;
      toast.success("Silindi");
      onChanged();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Silinemedi");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={!!lead} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{lead.full_name}</DialogTitle>
          <DialogDescription>
            {new Date(lead.created_at).toLocaleString("tr-TR")} · Kaynak:{" "}
            {lead.source ?? "—"}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-sm">
          {lead.status === "spam" && (
            <div className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
              <ShieldAlert className="h-4 w-4" /> Bu kayıt spam olarak işaretlenmiş.
            </div>
          )}
          <Row label="E-posta">
            {lead.email ? (
              <a className="text-primary hover:underline" href={`mailto:${lead.email}`}>
                {lead.email}
              </a>
            ) : (
              "—"
            )}
          </Row>
          <Row label="Telefon">
            {lead.phone ? (
              <a className="text-primary hover:underline" href={`tel:${lead.phone}`}>
                {lead.phone}
              </a>
            ) : (
              "—"
            )}
          </Row>
          <Row label="Mesaj">
            <p className="whitespace-pre-wrap text-muted-foreground">
              {lead.message ?? "—"}
            </p>
          </Row>
          <Row label="Tarayıcı">
            <p className="truncate text-xs text-muted-foreground" title={lead.user_agent ?? ""}>
              {lead.user_agent ?? "—"}
            </p>
          </Row>

          <div className="grid gap-1.5 pt-2">
            <label className="text-xs font-medium">Durum</label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(STATUS_LABEL).map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <label className="text-xs font-medium">Yönetici notu</label>
            <Textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="İç notlar…"
            />
          </div>
        </div>

        <DialogFooter className="flex-row justify-between sm:justify-between">
          <Button variant="destructive" size="sm" onClick={remove} disabled={busy}>
            <Trash2 className="mr-1 h-4 w-4" /> Sil
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              İptal
            </Button>
            <Button onClick={save} disabled={busy}>
              Kaydet
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[110px_1fr] gap-2">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
