import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Truck,
  Package,
  MapPin,
  ShieldCheck,
  MessageSquare,
  Bike,
  Car,
  Bus,
  Caravan,
  TramFront,
  Ship,
  Plane,
  CheckCircle2,
  Users,
  Building2,
  Award,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LeadForm } from "@/components/LeadForm";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ulax — Türkiye'nin Güvenilir Lojistik Platformu" },
      {
        name: "description",
        content:
          "Karayolu, demiryolu, deniz ve hava taşımacılığında yük sahiplerini lisanslı taşıyıcılarla buluşturan güvenilir lojistik platformu.",
      },
    ],
  }),
  component: Landing,
});

const VEHICLES = [
  { icon: Bike, label: "Motosiklet" },
  { icon: Car, label: "Otomobil" },
  { icon: Truck, label: "Kamyonet" },
  { icon: Bus, label: "Minibüs" },
  { icon: Caravan, label: "Kamyon" },
  { icon: Truck, label: "Tır" },
  { icon: TramFront, label: "Tren" },
  { icon: Ship, label: "Gemi" },
  { icon: Plane, label: "Uçak" },
];

const STATS = [
  { value: "12.500+", label: "Taşınan Yük", icon: Package },
  { value: "3.200+", label: "Aktif Taşıyıcı", icon: Truck },
  { value: "8.700+", label: "Kayıtlı Müşteri", icon: Users },
  { value: "%99,4", label: "Zamanında Teslim", icon: Award },
];

function Landing() {
  return (
    <>
      {/* HERO */}
      <section className="gradient-hero relative overflow-hidden text-brand-foreground">
        <div className="absolute inset-0 opacity-10 [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:24px_24px]" />
        <div className="container relative mx-auto px-4 py-20 md:py-28">
          <div className="mx-auto max-w-4xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-xs font-medium backdrop-blur">
              <ShieldCheck className="h-3.5 w-3.5" /> Lisanslı ve sigortalı taşıyıcı ağı
            </span>
            <h1 className="mt-6 text-4xl font-bold leading-tight md:text-6xl">
              Türkiye'nin güvenilir <span className="text-accent">lojistik</span> altyapısı
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg text-white/85 md:text-xl">
              ulax; karadan denize, demiryolundan havayoluna kadar tüm taşıma modlarında yük
              sahiplerini doğrulanmış taşıyıcılarla güvenle buluşturur.
            </p>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" variant="hero" asChild>
                <Link to="/auth">Ücretsiz Kayıt Ol</Link>
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="border-white/30 bg-white/10 text-white hover:bg-white/20"
                asChild
              >
                <Link to="/talepler">Açık İlanları İncele</Link>
              </Button>
            </div>

            {/* Trust bar */}
            <div className="mx-auto mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-white/70">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-accent" /> KVKK uyumlu
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-accent" /> U-ETDS entegrasyonu
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-accent" /> 7/24 destek
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-accent" /> Sigortalı taşıma
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* STATS */}
      <section className="border-b border-border bg-background">
        <div className="container mx-auto grid grid-cols-2 gap-6 px-4 py-12 md:grid-cols-4">
          {STATS.map((s) => (
            <div key={s.label} className="text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <s.icon className="h-6 w-6" />
              </div>
              <div className="text-2xl font-bold md:text-3xl">{s.value}</div>
              <div className="mt-1 text-xs uppercase tracking-wide text-muted-foreground md:text-sm">
                {s.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* VEHICLES */}
      <section className="bg-secondary py-20">
        <div className="container mx-auto px-4">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              Taşıma Modları
            </span>
            <h2 className="mt-2 text-3xl font-bold md:text-4xl">
              Her yük için doğru araç, her mesafe için doğru mod
            </h2>
            <p className="mt-4 text-muted-foreground">
              Küçük paketlerden endüstriyel taşımalara, şehir içinden kıtalar arasına kadar tüm
              lojistik ihtiyaçlarınız için tek platform.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-3 gap-4 md:grid-cols-5 lg:grid-cols-9">
            {VEHICLES.map((v) => (
              <div
                key={v.label}
                className="group flex flex-col items-center gap-2 rounded-xl border border-border bg-card p-4 shadow-card transition-all hover:-translate-y-1 hover:border-primary hover:shadow-brand"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                  <v.icon className="h-7 w-7" />
                </div>
                <span className="text-xs font-medium text-foreground">{v.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section className="container mx-auto px-4 py-20">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-xs font-semibold uppercase tracking-wider text-primary">
            Neden ulax
          </span>
          <h2 className="mt-2 text-3xl font-bold md:text-4xl">
            Kurumsal standartlarda lojistik yönetimi
          </h2>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {[
            {
              icon: Package,
              title: "Kolay Yük İlanı",
              desc: "Yük bilgilerinizi girin, araç tipini seçin ve ilanınızı saniyeler içinde yayınlayın.",
            },
            {
              icon: MessageSquare,
              title: "Rekabetçi Teklifler",
              desc: "Doğrulanmış birden fazla taşıyıcıdan teklif alın, şeffaf biçimde karşılaştırın.",
            },
            {
              icon: MapPin,
              title: "Canlı Takip",
              desc: "Yükünüzün konumunu harita üzerinden gerçek zamanlı takip edin.",
            },
          ].map((f) => (
            <div
              key={f.title}
              className="rounded-xl border border-border bg-card p-6 shadow-card transition-shadow hover:shadow-brand"
            >
              <div className="gradient-brand mb-4 flex h-12 w-12 items-center justify-center rounded-lg shadow-brand">
                <f.icon className="h-6 w-6 text-brand-foreground" />
              </div>
              <h3 className="text-lg font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* HOW */}
      <section className="bg-secondary py-20">
        <div className="container mx-auto px-4">
          <h2 className="text-center text-3xl font-bold md:text-4xl">Nasıl Çalışır?</h2>
          <div className="mt-12 grid gap-8 md:grid-cols-2">
            <div className="rounded-2xl border border-border bg-card p-8 shadow-card">
              <div className="mb-4 flex items-center gap-3">
                <Package className="h-6 w-6 text-primary" />
                <h3 className="text-xl font-bold">Müşteri</h3>
              </div>
              <ol className="space-y-3 text-sm text-muted-foreground">
                <li>1. Kayıt olun ve "Müşteri" rolünü seçin</li>
                <li>2. Yük bilgilerinizi (ölçü, ağırlık, araç tipi) girin</li>
                <li>3. Gelen teklifleri inceleyin ve en uygun olanı kabul edin</li>
                <li>4. Aracınızı canlı olarak takip edin</li>
              </ol>
            </div>
            <div className="rounded-2xl border border-border bg-card p-8 shadow-card">
              <div className="mb-4 flex items-center gap-3">
                <Truck className="h-6 w-6 text-primary" />
                <h3 className="text-xl font-bold">Taşıyıcı</h3>
              </div>
              <ol className="space-y-3 text-sm text-muted-foreground">
                <li>1. Kayıt olun ve "Taşıyıcı" rolünü seçin</li>
                <li>2. Açık talepleri filtreleyerek inceleyin</li>
                <li>3. Uygun ilana teklif verin</li>
                <li>4. Kabul edilen işte canlı konum paylaşın</li>
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* TRUST / CTA */}
      <section className="container mx-auto px-4 py-20">
        <div className="gradient-hero relative overflow-hidden rounded-3xl px-6 py-16 text-center text-brand-foreground md:px-12">
          <Building2 className="mx-auto h-12 w-12 text-accent" />
          <h2 className="mt-4 text-3xl font-bold md:text-4xl">
            Bize ulaşın, size dönelim
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-white/85">
            Bilgilerinizi bırakın; ulax ekibi lojistik ihtiyaçlarınız için en uygun çözümü sunmak
            üzere sizinle iletişime geçsin.
          </p>
          <LeadForm />
        </div>
      </section>
    </>
  );
}
