import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Building2, Truck, User, Plus, Trash2, Pencil, Package, IdCard } from "lucide-react";

export const Route = createFileRoute("/_authenticated/tasiyici")({
  head: () => ({ meta: [{ title: "Taşıyıcı Kartım — ulax" }] }),
  component: TasiyiciPage,
});

type Vehicle = {
  id: string;
  plate: string;
  brand_model: string | null;
  load_length_cm: number | null;
  load_width_cm: number | null;
  load_height_cm: number | null;
  load_capacity_kg: number | null;
};
type Driver = {
  id: string;
  full_name: string;
  phone: string | null;
  license_no: string | null;
  license_image_url: string | null;
};
type Task = {
  id: string;
  title: string;
  status: string;
  pickup_address: string;
  delivery_address: string;
  recipient_name: string | null;
  recipient_phone: string | null;
  recipient_role: string | null;
  delivered_at: string | null;
};
type Assignment = {
  id: string;
  request_id: string;
  vehicle_id: string | null;
  driver_id: string | null;
  notes: string | null;
};

const shortId = (id: string) => id.slice(0, 8).toUpperCase();

function TasiyiciPage() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<any>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);

  const reload = async () => {
    if (!user) return;
    const [pRes, vRes, dRes, tRes, aRes] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase.from("vehicles").select("*").eq("carrier_id", user.id).order("created_at", { ascending: false }),
      supabase.from("drivers").select("*").eq("carrier_id", user.id).order("created_at", { ascending: false }),
      supabase.from("load_requests").select("id,title,status,pickup_address,delivery_address,recipient_name,recipient_phone,recipient_role,delivered_at").eq("assigned_carrier_id", user.id).order("created_at", { ascending: false }),
      supabase.from("assignments").select("*").eq("carrier_id", user.id),
    ]);
    setProfile(pRes.data);
    setVehicles((vRes.data as any) ?? []);
    setDrivers((dRes.data as any) ?? []);
    setTasks((tRes.data as any) ?? []);
    setAssignments((aRes.data as any) ?? []);
  };

  useEffect(() => {
    reload();
    if (!user) return;
    const ch = supabase
      .channel(`tasiyici-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "vehicles", filter: `carrier_id=eq.${user.id}` }, reload)
      .on("postgres_changes", { event: "*", schema: "public", table: "drivers", filter: `carrier_id=eq.${user.id}` }, reload)
      .on("postgres_changes", { event: "*", schema: "public", table: "assignments", filter: `carrier_id=eq.${user.id}` }, reload)
      .on("postgres_changes", { event: "*", schema: "public", table: "load_requests", filter: `assigned_carrier_id=eq.${user.id}` }, reload)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  if (!user) return null;

  return (
    <div className="container mx-auto space-y-6 px-4 py-8">
      <h1 className="text-2xl font-bold tracking-tight">Taşıyıcı Kartım</h1>

      <ProfileCard profile={profile} userId={user.id} onSaved={reload} />

      <div className="grid gap-6 lg:grid-cols-2">
        <VehiclesCard vehicles={vehicles} carrierId={user.id} onChange={reload} />
        <DriversCard drivers={drivers} carrierId={user.id} onChange={reload} />
      </div>

      <TasksCard tasks={tasks} vehicles={vehicles} drivers={drivers} assignments={assignments} carrierId={user.id} onChange={reload} />
    </div>
  );
}

// ---------- Profile ----------
function ProfileCard({ profile, userId, onSaved }: { profile: any; userId: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ full_name: "", phone: "", company_name: "", tax_no: "", tax_office: "", address: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) {
      setForm({
        full_name: profile.full_name ?? "",
        phone: profile.phone ?? "",
        company_name: profile.company_name ?? "",
        tax_no: profile.tax_no ?? "",
        tax_office: profile.tax_office ?? "",
        address: profile.address ?? "",
      });
    }
  }, [profile]);

  const save = async () => {
    setSaving(true);
    const { error } = await supabase.from("profiles").update({
      full_name: form.full_name || null,
      phone: form.phone || null,
      company_name: form.company_name || null,
      tax_no: form.tax_no || null,
      tax_office: form.tax_office || null,
      address: form.address || null,
    }).eq("id", userId);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Bilgiler güncellendi");
    setOpen(false);
    onSaved();
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2"><Building2 className="h-5 w-5 text-primary" /> {profile?.company_name || profile?.full_name || "Taşıyıcı"}</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">{profile?.full_name ?? "—"} · {profile?.phone ?? "telefon yok"}</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline"><Pencil className="mr-2 h-4 w-4" /> Düzenle</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Taşıyıcı Bilgileri</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1"><Label>Ad Soyad</Label><Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
                <div className="space-y-1"><Label>Telefon</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              </div>
              <div className="space-y-1"><Label>Araç Sahibi / Şirket Adı</Label><Input value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1"><Label>Vergi No</Label><Input value={form.tax_no} onChange={(e) => setForm({ ...form, tax_no: e.target.value })} /></div>
                <div className="space-y-1"><Label>Vergi Dairesi</Label><Input value={form.tax_office} onChange={(e) => setForm({ ...form, tax_office: e.target.value })} /></div>
              </div>
              <div className="space-y-1"><Label>Adres</Label><Textarea rows={3} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>İptal</Button>
              <Button onClick={save} disabled={saving}>{saving ? "Kaydediliyor..." : "Kaydet"}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
        <Field label="Şirket / Araç Sahibi" value={profile?.company_name} />
        <Field label="Vergi No" value={profile?.tax_no} />
        <Field label="Vergi Dairesi" value={profile?.tax_office} />
        <Field label="Adres" value={profile?.address} />
      </CardContent>
    </Card>
  );
}

function Field({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="space-y-1">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="font-medium whitespace-pre-wrap">{value || <span className="italic text-muted-foreground font-normal">Belirtilmemiş</span>}</div>
    </div>
  );
}

// ---------- Vehicles ----------
function VehiclesCard({ vehicles, carrierId, onChange }: { vehicles: Vehicle[]; carrierId: string; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const empty = { plate: "", brand_model: "", load_length_cm: "", load_width_cm: "", load_height_cm: "", load_capacity_kg: "" };
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const openNew = () => { setEditId(null); setForm(empty); setOpen(true); };
  const openEdit = (v: Vehicle) => {
    setEditId(v.id);
    setForm({
      plate: v.plate ?? "",
      brand_model: v.brand_model ?? "",
      load_length_cm: v.load_length_cm?.toString() ?? "",
      load_width_cm: v.load_width_cm?.toString() ?? "",
      load_height_cm: v.load_height_cm?.toString() ?? "",
      load_capacity_kg: v.load_capacity_kg?.toString() ?? "",
    });
    setOpen(true);
  };

  const save = async () => {
    if (!form.plate.trim()) return toast.error("Plaka zorunlu");
    setSaving(true);
    const num = (s: string) => (s.trim() === "" ? null : Number(s));
    const payload = {
      carrier_id: carrierId,
      plate: form.plate.trim().toUpperCase(),
      brand_model: form.brand_model || null,
      load_length_cm: num(form.load_length_cm),
      load_width_cm: num(form.load_width_cm),
      load_height_cm: num(form.load_height_cm),
      load_capacity_kg: num(form.load_capacity_kg),
    };
    const { error } = editId
      ? await supabase.from("vehicles").update(payload).eq("id", editId)
      : await supabase.from("vehicles").insert(payload);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(editId ? "Araç güncellendi" : "Araç eklendi");
    setOpen(false);
    onChange();
  };

  const remove = async (id: string) => {
    if (!confirm("Araç silinsin mi?")) return;
    const { error } = await supabase.from("vehicles").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Araç silindi");
    onChange();
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-base"><Truck className="h-5 w-5 text-primary" /> Araçlarım ({vehicles.length})</CardTitle>
        <Button size="sm" onClick={openNew}><Plus className="mr-1 h-4 w-4" /> Araç Ekle</Button>
      </CardHeader>
      <CardContent>
        {vehicles.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Henüz araç yok</p>
        ) : (
          <div className="space-y-2">
            {vehicles.map((v) => (
              <div key={v.id} className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <div className="font-mono text-sm font-bold">{v.plate}</div>
                  <div className="text-xs text-muted-foreground">{v.brand_model || "—"} · {v.load_capacity_kg ? `${v.load_capacity_kg} kg` : "kapasite ?"} · {[v.load_length_cm, v.load_width_cm, v.load_height_cm].filter(Boolean).join("×") || "ölçü ?"} cm</div>
                </div>
                <div className="flex gap-1">
                  <Button size="icon" variant="ghost" onClick={() => openEdit(v)}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" onClick={() => remove(v.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                </div>
              </div>
            ))}
          </div>
        )}

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>{editId ? "Araç Düzenle" : "Yeni Araç"}</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1"><Label>Plaka *</Label><Input value={form.plate} onChange={(e) => setForm({ ...form, plate: e.target.value })} /></div>
              <div className="space-y-1"><Label>Marka / Model</Label><Input value={form.brand_model} onChange={(e) => setForm({ ...form, brand_model: e.target.value })} /></div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1"><Label>Uzunluk (cm)</Label><Input type="number" value={form.load_length_cm} onChange={(e) => setForm({ ...form, load_length_cm: e.target.value })} /></div>
                <div className="space-y-1"><Label>Genişlik (cm)</Label><Input type="number" value={form.load_width_cm} onChange={(e) => setForm({ ...form, load_width_cm: e.target.value })} /></div>
                <div className="space-y-1"><Label>Yükseklik (cm)</Label><Input type="number" value={form.load_height_cm} onChange={(e) => setForm({ ...form, load_height_cm: e.target.value })} /></div>
              </div>
              <div className="space-y-1"><Label>Kapasite (kg)</Label><Input type="number" value={form.load_capacity_kg} onChange={(e) => setForm({ ...form, load_capacity_kg: e.target.value })} /></div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>İptal</Button>
              <Button onClick={save} disabled={saving}>{saving ? "Kaydediliyor..." : "Kaydet"}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}

// ---------- Drivers ----------
function DriversCard({ drivers, carrierId, onChange }: { drivers: Driver[]; carrierId: string; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const empty = { full_name: "", phone: "", license_no: "" };
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const openNew = () => { setEditId(null); setForm(empty); setFile(null); setOpen(true); };
  const openEdit = (d: Driver) => {
    setEditId(d.id);
    setForm({ full_name: d.full_name ?? "", phone: d.phone ?? "", license_no: d.license_no ?? "" });
    setFile(null);
    setOpen(true);
  };

  const save = async () => {
    if (!form.full_name.trim()) return toast.error("Ad soyad zorunlu");
    setSaving(true);
    let license_path: string | undefined;
    if (file) {
      const ext = file.name.split(".").pop() ?? "bin";
      const path = `${carrierId}/${Date.now()}.${ext}`;
      const up = await supabase.storage.from("driver-licenses").upload(path, file, { upsert: true });
      if (up.error) { setSaving(false); return toast.error(up.error.message); }
      license_path = path;
    }
    const payload: any = {
      carrier_id: carrierId,
      full_name: form.full_name.trim(),
      phone: form.phone || null,
      license_no: form.license_no || null,
    };
    if (license_path) payload.license_image_url = license_path;
    const { error } = editId
      ? await supabase.from("drivers").update(payload).eq("id", editId)
      : await supabase.from("drivers").insert(payload);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(editId ? "Sürücü güncellendi" : "Sürücü eklendi");
    setOpen(false);
    onChange();
  };

  const remove = async (id: string) => {
    if (!confirm("Sürücü silinsin mi?")) return;
    const { error } = await supabase.from("drivers").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Sürücü silindi");
    onChange();
  };

  const viewLicense = async (path: string) => {
    const { data, error } = await supabase.storage.from("driver-licenses").createSignedUrl(path, 60);
    if (error || !data) return toast.error("Ehliyet görüntülenemedi");
    window.open(data.signedUrl, "_blank");
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-base"><User className="h-5 w-5 text-primary" /> Sürücülerim ({drivers.length})</CardTitle>
        <Button size="sm" onClick={openNew}><Plus className="mr-1 h-4 w-4" /> Sürücü Ekle</Button>
      </CardHeader>
      <CardContent>
        {drivers.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Henüz sürücü yok</p>
        ) : (
          <div className="space-y-2">
            {drivers.map((d) => (
              <div key={d.id} className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <div className="font-medium">{d.full_name}</div>
                  <div className="text-xs text-muted-foreground">{d.phone || "—"} · Ehliyet: {d.license_no || "—"}</div>
                </div>
                <div className="flex gap-1">
                  {d.license_image_url && (
                    <Button size="icon" variant="ghost" onClick={() => viewLicense(d.license_image_url!)} title="Ehliyet görüntüsü"><IdCard className="h-4 w-4" /></Button>
                  )}
                  <Button size="icon" variant="ghost" onClick={() => openEdit(d)}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" onClick={() => remove(d.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                </div>
              </div>
            ))}
          </div>
        )}

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>{editId ? "Sürücü Düzenle" : "Yeni Sürücü"}</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1"><Label>Ad Soyad *</Label><Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
              <div className="space-y-1"><Label>Telefon</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              <div className="space-y-1"><Label>Ehliyet No</Label><Input value={form.license_no} onChange={(e) => setForm({ ...form, license_no: e.target.value })} /></div>
              <div className="space-y-1"><Label>Ehliyet Görüntüsü</Label><Input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>İptal</Button>
              <Button onClick={save} disabled={saving}>{saving ? "Kaydediliyor..." : "Kaydet"}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}

// ---------- Tasks / Assignments ----------
function TasksCard({ tasks, vehicles, drivers, assignments, carrierId, onChange }: { tasks: Task[]; vehicles: Vehicle[]; drivers: Driver[]; assignments: Assignment[]; carrierId: string; onChange: () => void }) {
  const assignMap = useMemo(() => {
    const m = new Map<string, Assignment>();
    for (const a of assignments) m.set(a.request_id, a);
    return m;
  }, [assignments]);

  const setAssignment = async (request_id: string, field: "vehicle_id" | "driver_id", value: string | null) => {
    const current = assignMap.get(request_id);
    if (current) {
      const patch: any = { [field]: value };
      const { error } = await supabase.from("assignments").update(patch).eq("id", current.id);
      if (error) return toast.error(error.message);
    } else {
      const row: any = { request_id, carrier_id: carrierId, [field]: value };
      const { error } = await supabase.from("assignments").insert(row);
      if (error) return toast.error(error.message);
    }
    toast.success("Atama güncellendi");
    onChange();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Package className="h-5 w-5 text-primary" /> Görevlerim ({tasks.length})</CardTitle>
        <p className="text-sm text-muted-foreground">Kabul edilen tekliflerinize karşılık gelen görevler. Her göreve araç ve sürücü atayın.</p>
      </CardHeader>
      <CardContent>
        {tasks.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Henüz atanmış görev yok</p>
        ) : (
          <div className="space-y-3">
            {tasks.map((t) => {
              const a = assignMap.get(t.id);
              return (
                <div key={t.id} className="rounded-lg border p-4">
                  <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="font-mono">GRV-{shortId(t.id)}</Badge>
                        <Badge variant={t.status === "completed" ? "default" : "secondary"}>{t.status}</Badge>
                      </div>
                      <div className="mt-1 font-medium">{t.title}</div>
                      <div className="text-xs text-muted-foreground">{t.pickup_address} → {t.delivery_address}</div>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Araç</Label>
                      <Select value={a?.vehicle_id ?? "none"} onValueChange={(v) => setAssignment(t.id, "vehicle_id", v === "none" ? null : v)}>
                        <SelectTrigger><SelectValue placeholder="Araç seç" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">— Atama yok —</SelectItem>
                          {vehicles.map((v) => (
                            <SelectItem key={v.id} value={v.id}>{v.plate} {v.brand_model ? `(${v.brand_model})` : ""}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Sürücü</Label>
                      <Select value={a?.driver_id ?? "none"} onValueChange={(v) => setAssignment(t.id, "driver_id", v === "none" ? null : v)}>
                        <SelectTrigger><SelectValue placeholder="Sürücü seç" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">— Atama yok —</SelectItem>
                          {drivers.map((d) => (
                            <SelectItem key={d.id} value={d.id}>{d.full_name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <DeliveryCard task={t} />
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ---------- Delivery Card ----------
function DeliveryCard({ task }: { task: Task }) {
  const delivered = task.status === "completed" || !!task.delivered_at;
  const [form, setForm] = useState({
    recipient_name: task.recipient_name ?? "",
    recipient_phone: task.recipient_phone ?? "",
    recipient_role: task.recipient_role ?? "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({
      recipient_name: task.recipient_name ?? "",
      recipient_phone: task.recipient_phone ?? "",
      recipient_role: task.recipient_role ?? "",
    });
  }, [task.id, task.recipient_name, task.recipient_phone, task.recipient_role]);

  const complete = async () => {
    if (!form.recipient_name.trim()) return toast.error("Teslim alan ad soyad zorunlu");
    if (!form.recipient_phone.trim()) return toast.error("Teslim alan telefon zorunlu");
    setSaving(true);
    const { error } = await supabase.from("load_requests").update({
      recipient_name: form.recipient_name.trim(),
      recipient_phone: form.recipient_phone.trim(),
      recipient_role: form.recipient_role.trim() || null,
      delivered_at: new Date().toISOString(),
      status: "completed",
    }).eq("id", task.id);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Mal teslim edildi, iş tamamlandı");
  };

  return (
    <div className="mt-4 rounded-lg border bg-muted/30 p-3">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-sm font-medium">Mal Teslim Bilgileri</div>
        {delivered && <Badge variant="default">Teslim edildi</Badge>}
      </div>
      {delivered ? (
        <div className="grid gap-2 sm:grid-cols-3 text-sm">
          <Field label="Teslim Alan" value={task.recipient_name} />
          <Field label="Telefon" value={task.recipient_phone} />
          <Field label="Görev" value={task.recipient_role} />
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1"><Label className="text-xs">Ad Soyad *</Label><Input value={form.recipient_name} onChange={(e) => setForm({ ...form, recipient_name: e.target.value })} /></div>
            <div className="space-y-1"><Label className="text-xs">Telefon *</Label><Input value={form.recipient_phone} onChange={(e) => setForm({ ...form, recipient_phone: e.target.value })} /></div>
            <div className="space-y-1"><Label className="text-xs">Görev / Ünvan</Label><Input value={form.recipient_role} onChange={(e) => setForm({ ...form, recipient_role: e.target.value })} placeholder="Örn. Depo sorumlusu" /></div>
          </div>
          <div className="mt-3 flex justify-end">
            <Button size="sm" onClick={complete} disabled={saving}>{saving ? "Kaydediliyor..." : "Malı Teslim Et ve İşi Tamamla"}</Button>
          </div>
        </>
      )}
    </div>
  );
}
