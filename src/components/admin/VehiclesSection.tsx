import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  adminListVehicles,
  adminCreateVehicle,
  adminDeleteVehicle,
  adminCreateDriver,
  adminDeleteDriver,
  adminGetDriverLicenseUrl,
} from "@/lib/admin.functions";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Plus, Truck, User, Trash2, Image as ImageIcon, IdCard } from "lucide-react";
import { toast } from "sonner";

type Driver = {
  id: string;
  full_name: string;
  phone: string | null;
  license_no: string | null;
  license_image_url: string | null;
};

type Vehicle = {
  id: string;
  plate: string;
  brand_model: string | null;
  load_length_cm: number | null;
  load_width_cm: number | null;
  load_height_cm: number | null;
  load_capacity_kg: number | null;
  drivers: Driver[];
};

export function VehiclesSection({ carrierId }: { carrierId: string }) {
  const listFn = useServerFn(adminListVehicles);
  const createFn = useServerFn(adminCreateVehicle);
  const deleteFn = useServerFn(adminDeleteVehicle);
  const qc = useQueryClient();

  const { data: vehicles, isLoading } = useQuery({
    queryKey: ["admin-vehicles", carrierId],
    queryFn: () => listFn({ data: { carrierId } }) as Promise<Vehicle[]>,
  });

  useEffect(() => {
    const channel = supabase
      .channel(`admin-vehicles-${carrierId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "vehicles", filter: `carrier_id=eq.${carrierId}` },
        () => qc.invalidateQueries({ queryKey: ["admin-vehicles", carrierId] })
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "drivers", filter: `carrier_id=eq.${carrierId}` },
        () => qc.invalidateQueries({ queryKey: ["admin-vehicles", carrierId] })
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [carrierId, qc]);

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    plate: "",
    brand_model: "",
    load_length_cm: "",
    load_width_cm: "",
    load_height_cm: "",
    load_capacity_kg: "",
  });

  const mut = useMutation({
    mutationFn: () => {
      const num = (s: string) => (s.trim() === "" ? null : Number(s));
      return createFn({
        data: {
          carrierId,
          plate: form.plate.trim(),
          brand_model: form.brand_model || null,
          load_length_cm: num(form.load_length_cm),
          load_width_cm: num(form.load_width_cm),
          load_height_cm: num(form.load_height_cm),
          load_capacity_kg: num(form.load_capacity_kg),
        },
      });
    },
    onSuccess: () => {
      toast.success("Araç eklendi");
      setOpen(false);
      setForm({ plate: "", brand_model: "", load_length_cm: "", load_width_cm: "", load_height_cm: "", load_capacity_kg: "" });
      qc.invalidateQueries({ queryKey: ["admin-vehicles", carrierId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Eklenemedi"),
  });

  const delMut = useMutation({
    mutationFn: (vehicleId: string) => deleteFn({ data: { vehicleId } }),
    onSuccess: () => {
      toast.success("Araç silindi");
      qc.invalidateQueries({ queryKey: ["admin-vehicles", carrierId] });
    },
  });

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Truck className="h-5 w-5 text-primary" />
          Araçlar
        </CardTitle>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="mr-2 h-4 w-4" /> Araç Kayıt
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Yeni Araç</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Plaka *</Label>
                <Input value={form.plate} onChange={(e) => setForm({ ...form, plate: e.target.value })} placeholder="34 ABC 1234" />
              </div>
              <div className="space-y-1">
                <Label>Marka / Model</Label>
                <Input value={form.brand_model} onChange={(e) => setForm({ ...form, brand_model: e.target.value })} placeholder="Mercedes Actros" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label>Uzunluk (cm)</Label>
                  <Input type="number" value={form.load_length_cm} onChange={(e) => setForm({ ...form, load_length_cm: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>Genişlik (cm)</Label>
                  <Input type="number" value={form.load_width_cm} onChange={(e) => setForm({ ...form, load_width_cm: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>Yükseklik (cm)</Label>
                  <Input type="number" value={form.load_height_cm} onChange={(e) => setForm({ ...form, load_height_cm: e.target.value })} />
                </div>
              </div>
              <div className="space-y-1">
                <Label>Kapasite (kg)</Label>
                <Input type="number" value={form.load_capacity_kg} onChange={(e) => setForm({ ...form, load_capacity_kg: e.target.value })} />
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>İptal</Button>
              <Button onClick={() => mut.mutate()} disabled={!form.plate.trim() || mut.isPending}>
                {mut.isPending ? "Ekleniyor..." : "Kaydet"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading && <div className="text-sm text-muted-foreground">Yükleniyor...</div>}
        {!isLoading && (vehicles ?? []).length === 0 && (
          <div className="text-sm text-muted-foreground py-6 text-center border rounded-lg border-dashed">
            Henüz araç kaydı yok
          </div>
        )}
        {(vehicles ?? []).map((v) => (
          <VehicleCard key={v.id} carrierId={carrierId} vehicle={v} onDelete={() => delMut.mutate(v.id)} />
        ))}
      </CardContent>
    </Card>
  );
}

function VehicleCard({ carrierId, vehicle, onDelete }: { carrierId: string; vehicle: Vehicle; onDelete: () => void }) {
  return (
    <div className="border rounded-lg p-4 space-y-4 bg-card">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-primary/10 text-primary px-2 py-0.5 text-sm font-mono font-semibold">
              {vehicle.plate}
            </span>
            {vehicle.brand_model && <span className="text-sm font-medium">{vehicle.brand_model}</span>}
          </div>
          <div className="text-xs text-muted-foreground">
            Yük Ölçüleri:{" "}
            {[vehicle.load_length_cm, vehicle.load_width_cm, vehicle.load_height_cm]
              .map((n) => (n != null ? `${n}cm` : "—"))
              .join(" × ")}
            {vehicle.load_capacity_kg != null && ` · ${vehicle.load_capacity_kg} kg`}
          </div>
        </div>
        <Button variant="ghost" size="icon" onClick={onDelete} title="Aracı sil">
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      </div>

      <DriversSection carrierId={carrierId} vehicleId={vehicle.id} drivers={vehicle.drivers} />
    </div>
  );
}

function DriversSection({
  carrierId,
  vehicleId,
  drivers,
}: {
  carrierId: string;
  vehicleId: string;
  drivers: Driver[];
}) {
  const createFn = useServerFn(adminCreateDriver);
  const deleteFn = useServerFn(adminDeleteDriver);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({ full_name: "", phone: "", license_no: "" });

  const mut = useMutation({
    mutationFn: async () => {
      let licensePath: string | null = null;
      if (file) {
        setUploading(true);
        const ext = file.name.split(".").pop() ?? "jpg";
        const path = `${carrierId}/${vehicleId}/${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from("driver-licenses")
          .upload(path, file, { upsert: false, contentType: file.type });
        setUploading(false);
        if (upErr) throw new Error(upErr.message);
        licensePath = path;
      }
      return createFn({
        data: {
          vehicleId,
          full_name: form.full_name.trim(),
          phone: form.phone || null,
          license_no: form.license_no || null,
          license_image_url: licensePath,
        },
      });
    },
    onSuccess: () => {
      toast.success("Sürücü eklendi");
      setOpen(false);
      setForm({ full_name: "", phone: "", license_no: "" });
      setFile(null);
      qc.invalidateQueries({ queryKey: ["admin-vehicles", carrierId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Eklenemedi"),
  });

  const delMut = useMutation({
    mutationFn: (driverId: string) => deleteFn({ data: { driverId } }),
    onSuccess: () => {
      toast.success("Sürücü silindi");
      qc.invalidateQueries({ queryKey: ["admin-vehicles", carrierId] });
    },
  });

  return (
    <div className="space-y-2 border-t pt-3">
      <div className="flex items-center justify-between">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
          <User className="h-3.5 w-3.5" /> Sürücüler
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline">
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Sürücü Kayıt
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Yeni Sürücü</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Ad Soyad *</Label>
                <Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label>Telefon</Label>
                  <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="05XX XXX XX XX" />
                </div>
                <div className="space-y-1">
                  <Label>Ehliyet No</Label>
                  <Input value={form.license_no} onChange={(e) => setForm({ ...form, license_no: e.target.value })} />
                </div>
              </div>
              <div className="space-y-1">
                <Label>Ehliyet Görseli</Label>
                <Input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
                {file && <p className="text-xs text-muted-foreground">{file.name}</p>}
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>İptal</Button>
              <Button onClick={() => mut.mutate()} disabled={!form.full_name.trim() || mut.isPending || uploading}>
                {uploading ? "Yükleniyor..." : mut.isPending ? "Kaydediliyor..." : "Kaydet"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {drivers.length === 0 ? (
        <div className="text-xs text-muted-foreground py-3 text-center border rounded border-dashed">
          Bu araç için sürücü yok
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {drivers.map((d) => (
            <DriverCard key={d.id} driver={d} onDelete={() => delMut.mutate(d.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

function DriverCard({ driver, onDelete }: { driver: Driver; onDelete: () => void }) {
  const getUrlFn = useServerFn(adminGetDriverLicenseUrl);
  const [open, setOpen] = useState(false);
  const { data: signed } = useQuery({
    queryKey: ["driver-license", driver.license_image_url],
    queryFn: () => getUrlFn({ data: { path: driver.license_image_url! } }),
    enabled: open && !!driver.license_image_url,
  });

  return (
    <div className="border rounded-md p-3 bg-background space-y-1.5">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="font-medium text-sm">{driver.full_name}</div>
          {driver.phone && <div className="text-xs text-muted-foreground">{driver.phone}</div>}
          {driver.license_no && (
            <div className="text-xs text-muted-foreground flex items-center gap-1">
              <IdCard className="h-3 w-3" /> {driver.license_no}
            </div>
          )}
        </div>
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onDelete} title="Sürücüyü sil">
          <Trash2 className="h-3.5 w-3.5 text-destructive" />
        </Button>
      </div>
      {driver.license_image_url && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button variant="link" size="sm" className="h-auto p-0 text-xs">
              <ImageIcon className="mr-1 h-3 w-3" /> Ehliyet görselini gör
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>{driver.full_name} - Ehliyet</DialogTitle>
            </DialogHeader>
            {signed?.url ? (
              <img src={signed.url} alt="Ehliyet" className="w-full rounded-md" />
            ) : (
              <div className="text-sm text-muted-foreground">Yükleniyor...</div>
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
