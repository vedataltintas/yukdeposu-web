import { useState } from 'react';
import { z } from 'zod';
import { Loader2, Send, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { useLanguage } from '@/hooks/useLanguage';

export function LeadForm() {
  const { t } = useLanguage();
  const [values, setValues] = useState({
    full_name: '',
    email: '',
    phone: '',
    message: '',
    website: '',
  });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const schema = z
    .object({
      full_name: z
        .string()
        .trim()
        .min(2, t('Ad Soyad en az 2 karakter olmalı', 'Full name must be at least 2 characters'))
        .max(100),
      email: z
        .string()
        .trim()
        .max(255)
        .email(t('Geçerli bir e-posta girin', 'Enter a valid email address'))
        .optional()
        .or(z.literal('')),
      phone: z.string().trim().max(30).optional().or(z.literal('')),
      message: z.string().trim().max(1000).optional().or(z.literal('')),
    })
    .refine((d) => (d.email && d.email.length > 0) || (d.phone && d.phone.length > 0), {
      message: t('E-posta veya telefon zorunludur', 'Email or phone number is required'),
      path: ['email'],
    });

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse({
      full_name: values.full_name,
      email: values.email,
      phone: values.phone,
      message: values.message,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? t('Formu kontrol edin', 'Please check the form'));
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/api/public/leads', {
        method: 'POST',
        body: JSON.stringify({
          full_name: parsed.data.full_name,
          email: parsed.data.email ?? '',
          phone: parsed.data.phone ?? '',
          message: parsed.data.message ?? '',
          website: values.website,
          source: 'landing',
        }),
      });
      setDone(true);
      setValues({ full_name: '', email: '', phone: '', message: '', website: '' });
      toast.success(
        t(
          'Talebiniz alındı. En kısa sürede sizinle iletişime geçeceğiz.',
          'Request received. We will contact you shortly.'
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('Bir hata oluştu', 'An error occurred');
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="mx-auto mt-8 flex max-w-md flex-col items-center gap-3 rounded-2xl border border-white/20 bg-white/10 p-8 text-center text-white backdrop-blur">
        <CheckCircle2 className="h-10 w-10 text-accent" />
        <h3 className="text-lg font-semibold">{t('Teşekkürler!', 'Thank you!')}</h3>
        <p className="text-sm text-white/85">
          {t(
            'Talebiniz kaydedildi. Ekibimiz en kısa sürede sizinle iletişime geçecek.',
            'Your request has been saved. Our team will reach out to you soon.'
          )}
        </p>
        <Button
          variant="outline"
          className="mt-2 border-white/30 bg-white/10 text-white hover:bg-white/20"
          onClick={() => setDone(false)}
        >
          {t('Yeni bir talep gönder', 'Submit another request')}
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="relative mx-auto mt-8 grid max-w-2xl gap-4 rounded-2xl border border-white/20 bg-white/10 p-6 text-left backdrop-blur md:p-8"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-[9999px] h-0 w-0 overflow-hidden"
      >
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
            {t('Ad Soyad *', 'Full Name *')}
          </Label>
          <Input
            id="lead-name"
            required
            maxLength={100}
            value={values.full_name}
            onChange={(e) => setValues((v) => ({ ...v, full_name: e.target.value }))}
            placeholder={t('Adınız Soyadınız', 'Your Full Name')}
            className="bg-white/95 text-foreground placeholder:text-muted-foreground"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="lead-phone" className="text-white">
            {t('Telefon', 'Phone')}
          </Label>
          <Input
            id="lead-phone"
            type="tel"
            maxLength={30}
            value={values.phone}
            onChange={(e) => setValues((v) => ({ ...v, phone: e.target.value }))}
            placeholder="+90 555 555 55 55"
            className="bg-white/95 text-foreground placeholder:text-muted-foreground"
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="lead-email" className="text-white">
          {t('E-posta', 'Email')}
        </Label>
        <Input
          id="lead-email"
          type="email"
          maxLength={255}
          value={values.email}
          onChange={(e) => setValues((v) => ({ ...v, email: e.target.value }))}
          placeholder={t('ornek@sirket.com', 'name@company.com')}
          className="bg-white/95 text-foreground placeholder:text-muted-foreground"
        />
        <p className="text-xs text-white/70">
          {t(
            'E-posta veya telefondan en az biri zorunludur.',
            'Either email or phone number is required.'
          )}
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="lead-message" className="text-white">
          {t('Mesajınız', 'Message')}
        </Label>
        <Textarea
          id="lead-message"
          rows={3}
          maxLength={1000}
          value={values.message}
          onChange={(e) => setValues((v) => ({ ...v, message: e.target.value }))}
          placeholder={t('Nasıl yardımcı olabiliriz?', 'How can we help you?')}
          className="resize-none bg-white/95 text-foreground placeholder:text-muted-foreground"
        />
      </div>
      <Button
        type="submit"
        size="lg"
        variant="hero"
        disabled={busy}
        className="w-full md:w-auto md:justify-self-end"
      >
        {busy ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> {t('Gönderiliyor…', 'Sending…')}
          </>
        ) : (
          <>
            <Send className="mr-2 h-4 w-4" /> {t('Bilgilerimi Gönder', 'Submit Request')}
          </>
        )}
      </Button>
    </form>
  );
}
