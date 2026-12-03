import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { VEHICLE_TYPES } from "@/lib/constants";
import { toast } from "sonner";
import { Package } from "lucide-react";

export const Route = createFileRoute("/_authenticated/yeni-ilan")({
  head: () => ({ meta: [{ title: "Yük İlanı Oluştur — ulax" }] }),
  component: CreateLoad,
});

const schema = z.object({
  title: z.string().trim().min(3, "Başlık en az 3 karakter").max(120),
  description: z.string().trim().max(1000).optional(),
  weight_kg: z.number().positive("Pozitif olmalı").max(100000),
  width_cm: z.number().positive().max(10000).optional().nullable(),
  height_cm: z.number().positive().max(10000).optional().nullable(),
  length_cm: z.number().positive().max(10000).optional().nullable(),
  vehicle_type: z.string().min(1, "Araç tipi seçin"),
  pickup_address: z.string().trim().min(3).max(300),
  delivery_address: z.string().trim().min(3).max(300),
});

function CreateLoad() {
  const navigate = useNavigate();
  const { user, role } = useAuth();
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    title: "", description: "", weight_kg: "", width_cm: "", height_cm: "", length_cm: "",
    vehicle_type: "", pickup_address: "", delivery_address: "",
  });

  const update = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setF((p) => ({ ...p, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (role !== "musteri") {
      toast.error("Sadece müşteriler ilan oluşturabilir");
      return;
    }
    const parsed = schema.safeParse({
      title: f.title,
      description: f.description || undefined,
      weight_kg: Number(f.weight_kg),
      width_cm: f.width_cm ? Number(f.width_cm) : null,
      height_cm: f.height_cm ? Number(f.height_cm) : null,
      length_cm: f.length_cm ? Number(f.length_cm) : null,
      vehicle_type: f.vehicle_type,
      pickup_address: f.pickup_address,
      delivery_address: f.delivery_address,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Form geçersiz");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("load_requests").insert({
      customer_id: user.id,
      ...parsed.data,
      status: "open",
    });
    setBusy(false);
    if (error) toast.error(error.message);
    else {
      toast.success("İlan yayınlandı!");
      navigate({ to: "/talepler" });
    }
  };

  return (
    <div className="container mx-auto max-w-2xl px-4 py-10">
      <Card className="shadow-card">
        <CardHeader>
          <div className="mb-2 flex items-center gap-2">
            <Package className="h-6 w-6 text-primary" />
            <CardTitle>Yeni Yük İlanı</CardTitle>
          </div>
          <CardDescription>Yük bilgilerini girin ve taşıyıcılardan teklif almaya başlayın</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="title">İlan Başlığı *</Label>
              <Input id="title" required maxLength={120} value={f.title} onChange={update("title")} placeholder="Örn: İstanbul → Ankara mobilya taşımacılığı" />
            </div>

            <div className="space-y-2">
              <Label htmlFor="desc">Açıklama</Label>
              <Textarea id="desc" rows={3} maxLength={1000} value={f.description} onChange={update("description")} placeholder="Yük hakkında ek bilgi..." />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="w">Ağırlık (kg) *</Label>
                <Input id="w" type="number" required min="0" step="0.1" value={f.weight_kg} onChange={update("weight_kg")} />
              </div>
              <div className="space-y-2">
                <Label>Araç Tipi *</Label>
                <Select value={f.vehicle_type} onValueChange={(v) => setF((p) => ({ ...p, vehicle_type: v }))}>
                  <SelectTrigger><SelectValue placeholder="Seçin" /></SelectTrigger>
                  <SelectContent>
                    {VEHICLE_TYPES.map((v) => <SelectItem key={v.value} value={v.value}>{v.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2"><Label htmlFor="ln">Uzunluk (cm)</Label><Input id="ln" type="number" min="0" step="1" value={f.length_cm} onChange={update("length_cm")} /></div>
              <div className="space-y-2"><Label htmlFor="wd">Genişlik (cm)</Label><Input id="wd" type="number" min="0" step="1" value={f.width_cm} onChange={update("width_cm")} /></div>
              <div className="space-y-2"><Label htmlFor="ht">Yükseklik (cm)</Label><Input id="ht" type="number" min="0" step="1" value={f.height_cm} onChange={update("height_cm")} /></div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="pickup">Çıkış Adresi *</Label>
              <Input id="pickup" required maxLength={300} value={f.pickup_address} onChange={update("pickup_address")} placeholder="Şehir, ilçe, mahalle" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="delivery">Varış Adresi *</Label>
              <Input id="delivery" required maxLength={300} value={f.delivery_address} onChange={update("delivery_address")} placeholder="Şehir, ilçe, mahalle" />
            </div>

            <Button type="submit" variant="hero" className="w-full" disabled={busy}>
              {busy ? "Yayınlanıyor..." : "İlanı Yayınla"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
