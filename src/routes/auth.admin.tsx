import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Shield, Briefcase, Calculator, Code2, Megaphone, TrendingUp, ArrowLeft, Check, Sparkles } from "lucide-react";
import { SECTION_LABELS, departmentScopes, type AdminSection } from "@/lib/admin-permissions";

export const Route = createFileRoute("/auth/admin")({
  head: () => ({
    meta: [
      { title: "Admin Kayıt — ulax" },
      { name: "description", content: "ulax admin hesabı oluşturun." },
    ],
  }),
  component: AdminRegisterPage,
});

const BUILTIN_ICONS: Record<string, { icon: typeof Briefcase; color: string }> = {
  mudur: { icon: Briefcase, color: "text-amber-600" },
  muhasebe: { icon: Calculator, color: "text-emerald-600" },
  yazilim: { icon: Code2, color: "text-blue-600" },
  pazarlama: { icon: Megaphone, color: "text-pink-600" },
  satis: { icon: TrendingUp, color: "text-orange-600" },
};

type DeptOption = {
  key: string;
  label: string;
  sections: AdminSection[];
  custom: boolean;
};

const schema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(255),
  phone: z.string().trim().max(20).optional(),
  password: z.string().min(6).max(72),
  department: z.string().min(1),
});

function AdminRegisterPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [departmentKey, setDepartmentKey] = useState<string | null>(null);
  const [options, setOptions] = useState<DeptOption[]>([]);
  const [busy, setBusy] = useState(false);


  const loadDepartments = async () => {
    const { data } = await supabase
      .from("custom_departments")
      .select("key,label,sections")
      .order("created_at", { ascending: true });
    const opts: DeptOption[] = (data ?? []).map((d) => ({
      key: d.key,
      label: d.label,
      sections: (d.sections ?? []) as AdminSection[],
      custom: !BUILTIN_ICONS[d.key],
    }));
    setOptions(opts);
  };

  useEffect(() => { loadDepartments(); }, []);
  useEffect(() => { if (!loading && user) navigate({ to: "/panel" }); }, [user, loading, navigate]);


  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = schema.safeParse({ fullName, email, phone, password, department: departmentKey });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Lütfen bir departman seçin");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/panel`,
        data: { full_name: fullName, phone, role: "admin", department: parsed.data.department },
      },
    });
    setBusy(false);
    if (error) toast.error(error.message);
    else toast.success("Admin hesabı oluşturuldu!");
  };

  const selected = options.find((o) => o.key === departmentKey);

  return (
    <div className="container mx-auto flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-3xl shadow-card">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
            <Shield className="h-6 w-6 text-primary" />
          </div>
          <CardTitle className="text-2xl">Admin Kayıt</CardTitle>
          <CardDescription>Departmanınızı seçin ve hesap bilgilerinizi girin</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-6">
            <div className="space-y-3">
              <Label className="text-sm font-semibold">Departman / Ünvan</Label>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {options.map((d) => {
                  const meta = BUILTIN_ICONS[d.key] ?? { icon: Sparkles, color: "text-violet-600" };
                  const Icon = meta.icon;
                  const active = departmentKey === d.key;
                  const scope = departmentScopes[d.key];
                  const sectionLabels = scope?.items ?? d.sections.map((s) => SECTION_LABELS[s]);
                  const title = scope?.title ?? (d.custom ? "Özel görev tanımı" : "Yetki alanı");
                  return (
                    <button
                      type="button"
                      key={d.key}
                      onClick={() => setDepartmentKey(d.key)}
                      className={`group flex h-full flex-col gap-2 rounded-xl border-2 p-4 text-left transition ${
                        active
                          ? "border-primary bg-primary/5 shadow-brand"
                          : "border-border bg-card hover:border-primary/40 hover:bg-accent/40"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className={`flex h-9 w-9 items-center justify-center rounded-lg bg-background ${meta.color}`}>
                          <Icon className="h-5 w-5" />
                        </div>
                        {active && <Check className="h-4 w-4 text-primary" />}
                      </div>
                      <div className="text-base font-semibold">{d.label}</div>
                      <div className="text-xs font-medium text-muted-foreground">{title}</div>
                      <ul className="mt-1 space-y-1">
                        {sectionLabels.map((it) => (
                          <li key={it} className="flex items-start gap-1.5 text-xs text-muted-foreground">
                            <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-current" />
                            <span>{it}</span>
                          </li>
                        ))}
                      </ul>
                    </button>
                  );
                })}
              </div>

              {selected && (
                <div className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground">
                  Seçilen yetki alanı: <span className="font-semibold">{selected.label}</span> ·{" "}
                  {selected.sections.map((s) => SECTION_LABELS[s]).join(", ") || "—"}
                </div>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="a-name">Ad Soyad</Label>
                <Input id="a-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={100} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="a-email">E-posta</Label>
                <Input id="a-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="a-phone">Telefon (opsiyonel)</Label>
                <Input id="a-phone" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="a-pass">Şifre</Label>
                <Input id="a-pass" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} />
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="submit" variant="hero" className="flex-1" disabled={busy || !departmentKey}>
                {busy ? "Oluşturuluyor..." : "Admin Hesabı Oluştur"}
              </Button>
              <Button type="button" variant="ghost" asChild>
                <Link to="/auth" search={{ mode: "register" }}>
                  <ArrowLeft className="h-4 w-4" /> Geri
                </Link>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
