import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { useAuth } from "@/hooks/useAuth";
import { useServerFn } from "@tanstack/react-start";
import { requestAdminSignupCode, verifyAdminSignupCode } from "@/lib/admin-signup.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "sonner";
import { Truck, Package, Mail, Shield as ShieldIcon, KeyRound, CheckCircle2 } from "lucide-react";

const authSearchSchema = z.object({
  mode: z.enum(["login", "register"]).optional(),
  next: z.string().optional(),
});

// Only accept same-origin relative paths for post-login redirects.
function safeNext(next: string | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return "/panel";
  return next;
}

export const Route = createFileRoute("/auth")({
  validateSearch: authSearchSchema,
  head: () => ({
    meta: [
      { title: "Giriş & Kayıt — ulax" },
      { name: "description", content: "ulax hesabınıza giriş yapın veya yeni hesap oluşturun." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const search = Route.useSearch();
  const next = safeNext(search.next);
  const [tab, setTab] = useState<"login" | "register">(search.mode === "register" ? "register" : "login");

  useEffect(() => {
    if (!loading && user) navigate({ to: next });
  }, [user, loading, navigate, next]);


  return (
    <div className="container mx-auto flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md shadow-card">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">ulax Hesabı</CardTitle>
          <CardDescription>Yüklerinizi taşıtın ya da yük taşıyın</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs value={tab} onValueChange={(v) => setTab(v as "login" | "register")}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="login">Giriş</TabsTrigger>
              <TabsTrigger value="register">Kayıt Ol</TabsTrigger>
            </TabsList>
            <TabsContent value="login"><LoginForm /></TabsContent>
            <TabsContent value="register"><RegisterForm /></TabsContent>
          </Tabs>

          <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
            <div className="h-px flex-1 bg-border" />
            <span>veya</span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <Button variant="outline" className="w-full" onClick={async () => {
            const result = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin + next });
            if (result.error) toast.error("Google ile giriş başarısız");
          }}>
            <Mail className="h-4 w-4" /> Google ile devam et
          </Button>


        </CardContent>
      </Card>
    </div>
  );
}

function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) toast.error(error.message);
    else toast.success("Giriş başarılı");
  };

  return (
    <form onSubmit={submit} className="mt-6 space-y-4">
      <div className="space-y-2">
        <Label htmlFor="login-email">E-posta</Label>
        <Input id="login-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="login-pass">Şifre</Label>
        <Input id="login-pass" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <Button type="submit" variant="hero" className="w-full" disabled={busy}>
        {busy ? "Giriş yapılıyor..." : "Giriş Yap"}
      </Button>
    </form>
  );
}

const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Ad soyad en az 2 karakter").max(100),
  email: z.string().trim().email("Geçersiz e-posta").max(255),
  phone: z.string().trim().max(20).optional(),
  password: z.string().min(6, "Şifre en az 6 karakter").max(72),
  role: z.enum(["musteri", "tasiyici", "admin"]),
});

function RegisterForm() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"musteri" | "tasiyici">("musteri");
  const [isAdmin, setIsAdmin] = useState(false);
  const [busy, setBusy] = useState(false);

  // Admin approval flow
  const [codeRequested, setCodeRequested] = useState(false);
  const [code, setCode] = useState("");
  const [codeVerified, setCodeVerified] = useState(false);
  const [codeBusy, setCodeBusy] = useState(false);

  const requestCode = useServerFn(requestAdminSignupCode);
  const verifyCode = useServerFn(verifyAdminSignupCode);

  const handleToggleAdmin = () => {
    setIsAdmin((v) => {
      const next = !v;
      if (!next) {
        setCodeRequested(false);
        setCode("");
        setCodeVerified(false);
      }
      return next;
    });
  };

  const handleRequestCode = async () => {
    if (!z.string().email().safeParse(email).success) {
      toast.error("Önce geçerli bir e-posta girin");
      return;
    }
    setCodeBusy(true);
    try {
      await requestCode({ data: { email } });
      setCodeRequested(true);
      toast.success("Onay kodu müdüre gönderildi. Kodu müdürünüzden alın.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Kod gönderilemedi");
    } finally {
      setCodeBusy(false);
    }
  };

  const handleVerifyCode = async () => {
    if (!/^\d{6}$/.test(code)) {
      toast.error("Kod 6 rakam olmalı");
      return;
    }
    setCodeBusy(true);
    try {
      const res = await verifyCode({ data: { email, code } });
      if (res.ok) {
        setCodeVerified(true);
        toast.success("Kod doğrulandı. Şimdi hesabınızı oluşturabilirsiniz.");
      } else {
        toast.error(res.reason === "expired" ? "Kodun süresi doldu" : "Kod hatalı");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Doğrulama başarısız");
    } finally {
      setCodeBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalRole = isAdmin ? "admin" : role;
    if (isAdmin && !codeVerified) {
      toast.error("Önce müdür onay kodunu doğrulayın");
      return;
    }
    const parsed = registerSchema.safeParse({ fullName, email, phone, password, role: finalRole });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Form geçersiz");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/panel`,
        data: {
          full_name: fullName,
          phone,
          role: finalRole,
          // Departman kasıtlı olarak boş — başka bir admin daha sonra atayacak.
        },
      },
    });
    setBusy(false);
    if (error) toast.error(error.message);
    else toast.success("Hesabınız oluşturuldu! Giriş yapılıyor...");
  };

  return (
    <form onSubmit={submit} className="mt-6 space-y-4">
      {!isAdmin && (
        <div className="space-y-2">
          <Label>Rol Seçin</Label>
          <RadioGroup value={role} onValueChange={(v) => setRole(v as "musteri" | "tasiyici")} className="grid grid-cols-2 gap-2">
            <label className={`flex cursor-pointer items-center gap-2 rounded-lg border-2 p-2 transition ${role === "musteri" ? "border-primary bg-primary/5" : "border-border"}`}>
              <RadioGroupItem value="musteri" id="r-musteri" />
              <Package className="h-4 w-4 text-primary" />
              <span className="text-sm font-medium">Müşteri</span>
            </label>
            <label className={`flex cursor-pointer items-center gap-2 rounded-lg border-2 p-2 transition ${role === "tasiyici" ? "border-primary bg-primary/5" : "border-border"}`}>
              <RadioGroupItem value="tasiyici" id="r-tasiyici" />
              <Truck className="h-4 w-4 text-primary" />
              <span className="text-sm font-medium">Taşıyıcı</span>
            </label>
          </RadioGroup>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="reg-name">Ad Soyad</Label>
        <Input id="reg-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={100} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="reg-email">E-posta</Label>
        <Input id="reg-email" type="email" required value={email} onChange={(e) => {
          setEmail(e.target.value);
          // Reset admin verification if email changes
          if (codeRequested || codeVerified) {
            setCodeRequested(false);
            setCode("");
            setCodeVerified(false);
          }
        }} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="reg-phone">Telefon (opsiyonel)</Label>
        <Input id="reg-phone" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="reg-pass">Şifre</Label>
        <Input id="reg-pass" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} />
      </div>

      {isAdmin && (
        <div className="space-y-3 rounded-lg border-2 border-primary/40 bg-primary/5 p-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <ShieldIcon className="h-4 w-4 text-primary" />
            Müdür Onayı
          </div>
          <p className="text-xs text-muted-foreground">
            Admin kaydı için müdürünüze 6 haneli bir onay kodu gönderilir.
            Görev tanımınızı kayıt sonrası başka bir admin atayacaktır.
          </p>

          {!codeRequested ? (
            <Button type="button" variant="secondary" size="sm" className="w-full" onClick={handleRequestCode} disabled={codeBusy}>
              <Mail className="h-4 w-4" />
              {codeBusy ? "Gönderiliyor..." : "Müdüre onay kodu gönder"}
            </Button>
          ) : codeVerified ? (
            <div className="flex items-center gap-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Kod doğrulandı. Hesabınızı oluşturabilirsiniz.
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="reg-code" className="text-xs">6 Haneli Onay Kodu</Label>
              <div className="flex gap-2">
                <Input
                  id="reg-code"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="••••••"
                  className="tracking-[0.5em] text-center font-mono"
                />
                <Button type="button" size="sm" variant="hero" onClick={handleVerifyCode} disabled={codeBusy || code.length !== 6}>
                  <KeyRound className="h-4 w-4" />
                  Doğrula
                </Button>
              </div>
              <button type="button" onClick={handleRequestCode} disabled={codeBusy} className="text-xs text-primary underline-offset-2 hover:underline disabled:opacity-50">
                Kodu tekrar gönder
              </button>
            </div>
          )}
        </div>
      )}

      <Button type="submit" variant="hero" className="w-full" disabled={busy || (isAdmin && !codeVerified)}>
        {busy ? "Oluşturuluyor..." : "Hesap Oluştur"}
      </Button>

      <Button
        type="button"
        variant={isAdmin ? "secondary" : "outline"}
        size="sm"
        className="w-full"
        onClick={handleToggleAdmin}
      >
        <ShieldIcon className="h-4 w-4" />
        {isAdmin ? "Admin kaydını iptal et" : "Admin olarak kayıt ol"}
      </Button>
    </form>
  );
}
