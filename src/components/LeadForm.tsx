import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Loader2, Send, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { submitLead } from "@/lib/leads.functions";

const schema = z
  .object({
    full_name: z.string().trim().min(2, "Ad Soyad en az 2 karakter olmalı").max(100),
    email: z
      .string()
      .trim()
      .max(255)
      .email("Geçerli bir e-posta girin")
      .optional()
      .or(z.literal("")),
    phone: z.string().trim().max(30).optional().or(z.literal("")),
    message: z.string().trim().max(1000).optional().or(z.literal("")),
  })
  .refine((d) => (d.email && d.email.length > 0) || (d.phone && d.phone.length > 0), {
    message: "E-posta veya telefon zorunludur",
    path: ["email"],
  });

export function LeadForm() {
  const submit = useServerFn(submitLead);
  const [values, setValues] = useState({
    full_name: "",
    email: "",
    phone: "",
    message: "",
    website: "", // honeypot
  });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const mountedAt = useRef<number>(Date.now());

  useEffect(() => {
    mountedAt.current = Date.now();
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse({
      full_name: values.full_name,
      email: values.email,
      phone: values.phone,
      message: values.message,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Formu kontrol edin");
      return;
    }
    setBusy(true);
    try {
      await submit({
        data: {
          full_name: parsed.data.full_name,
          email: parsed.data.email ?? "",
          phone: parsed.data.phone ?? "",
          message: parsed.data.message ?? "",
          website: values.website,
          elapsed_ms: Date.now() - mountedAt.current,
          source: "landing",
        },
      });
      setDone(true);
      setValues({ full_name: "", email: "", phone: "", message: "", website: "" });
      toast.success("Talebiniz alındı. En kısa sürede sizinle iletişime geçeceğiz.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Bir hata oluştu";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="mx-auto mt-8 flex max-w-md flex-col items-center gap-3 rounded-2xl border border-white/20 bg-white/10 p-8 text-center text-white backdrop-blur">
        <CheckCircle2 className="h-10 w-10 text-accent" />
        <h3 className="text-lg font-semibold">Teşekkürler!</h3>
        <p className="text-sm text-white/85">
          Bilgileriniz kaydedildi. Ekibimiz en kısa sürede sizinle iletişime geçecek.
        </p>
        <Button
          variant="outline"
          className="mt-2 border-white/30 bg-white/10 text-white hover:bg-white/20"
          onClick={() => setDone(false)}
        >
          Yeni bir talep gönder
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="relative mx-auto mt-8 grid max-w-2xl gap-4 rounded-2xl border border-white/20 bg-white/10 p-6 text-left backdrop-blur md:p-8"
    >
      {/* Honeypot — hidden from real users */}
      <div aria-hidden="true" className="pointer-events-none absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="lead-website">Website</label>
        <input
          id="lead-website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={values.website}
          onChange={(e) => setValues((v) => ({ ...v, website: e.target.value }))}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="lead-name" className="text-white">
            Ad Soyad *
          </Label>
          <Input
            id="lead-name"
            required
            maxLength={100}
            value={values.full_name}
            onChange={(e) => setValues((v) => ({ ...v, full_name: e.target.value }))}
            placeholder="Adınız Soyadınız"
            className="bg-white/95 text-foreground placeholder:text-muted-foreground"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="lead-phone" className="text-white">
            Telefon
          </Label>
          <Input
            id="lead-phone"
            type="tel"
            maxLength={30}
            value={values.phone}
            onChange={(e) => setValues((v) => ({ ...v, phone: e.target.value }))}
            placeholder="0555 555 55 55"
            className="bg-white/95 text-foreground placeholder:text-muted-foreground"
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="lead-email" className="text-white">
          E-posta
        </Label>
        <Input
          id="lead-email"
          type="email"
          maxLength={255}
          value={values.email}
          onChange={(e) => setValues((v) => ({ ...v, email: e.target.value }))}
          placeholder="ornek@sirket.com"
          className="bg-white/95 text-foreground placeholder:text-muted-foreground"
        />
        <p className="text-xs text-white/70">E-posta veya telefondan en az biri zorunludur.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="lead-message" className="text-white">
          Mesajınız
        </Label>
        <Textarea
          id="lead-message"
          rows={3}
          maxLength={1000}
          value={values.message}
          onChange={(e) => setValues((v) => ({ ...v, message: e.target.value }))}
          placeholder="Nasıl yardımcı olabiliriz?"
          className="resize-none bg-white/95 text-foreground placeholder:text-muted-foreground"
        />
      </div>
      <Button type="submit" size="lg" variant="hero" disabled={busy} className="w-full md:w-auto md:justify-self-end">
        {busy ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Gönderiliyor…
          </>
        ) : (
          <>
            <Send className="mr-2 h-4 w-4" /> Bilgilerimi Gönder
          </>
        )}
      </Button>
    </form>
  );
}
