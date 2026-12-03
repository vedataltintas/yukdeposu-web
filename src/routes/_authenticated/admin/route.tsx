import { createFileRoute, Link, Outlet, useRouterState, Navigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { LayoutDashboard, Users, Truck, Receipt, Wallet, ShieldAlert, History, Lock, Radio, Globe, Inbox } from "lucide-react";
import { cn } from "@/lib/utils";
import { canAccess, departmentLabels, type AdminSection } from "@/lib/admin-permissions";

export const Route = createFileRoute("/_authenticated/admin")({
  component: AdminLayout,
});

function AdminLayout() {
  const { user, department } = useAuth();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [customMap, setCustomMap] = useState<Map<string, AdminSection[]>>(new Map());
  const [customLabels, setCustomLabels] = useState<Record<string, string>>({});
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    if (!user) return;
    supabase
      .rpc("has_role", { _user_id: user.id, _role: "admin" })
      .then(({ data }) => setIsAdmin(!!data));
  }, [user]);

  useEffect(() => {
    supabase
      .from("custom_departments")
      .select("key,label,sections")
      .then(({ data }) => {
        const m = new Map<string, AdminSection[]>();
        const labels: Record<string, string> = {};
        (data ?? []).forEach((d) => {
          m.set(d.key, (d.sections ?? []) as AdminSection[]);
          labels[d.key] = d.label;
        });
        setCustomMap(m);
        setCustomLabels(labels);
      });
  }, []);

  if (isAdmin === null) return <div className="container mx-auto p-8 text-muted-foreground">Yükleniyor...</div>;
  if (!isAdmin)
    return (
      <div className="container mx-auto flex flex-col items-center gap-3 p-12 text-center">
        <ShieldAlert className="h-10 w-10 text-destructive" />
        <h1 className="text-2xl font-semibold">Yetkisiz</h1>
        <p className="text-muted-foreground">Bu sayfayı görüntülemek için admin yetkisi gerekir.</p>
      </div>
    );

  const items: { to: string; label: string; icon: typeof LayoutDashboard; section: AdminSection; exact?: boolean }[] = [
    { to: "/admin", label: "Genel Bakış", icon: LayoutDashboard, section: "overview", exact: true },
    { to: "/admin/canli-harita", label: "Canlı Harita", icon: Radio, section: "livemap" },
    { to: "/admin/tasiyicilar", label: "Taşıyıcılar", icon: Truck, section: "carriers" },
    { to: "/admin/musteriler", label: "Müşteriler", icon: Users, section: "customers" },
    { to: "/admin/faturalar", label: "Faturalar", icon: Receipt, section: "invoices" },
    { to: "/admin/kasa", label: "Admin Kasa", icon: Wallet, section: "ledger" },
    { to: "/admin/denetim", label: "Denetim Logu", icon: History, section: "audit" },
    { to: "/admin/alan-adi", label: "Alan Adı", icon: Globe, section: "domain" },
    { to: "/admin/lead-talepleri", label: "İletişim Talepleri", icon: Inbox, section: "leads" },
  ];

  const deptLabel = department
    ? departmentLabels[department] ?? customLabels[department] ?? department
    : null;

  // Per-route department gating
  const currentItem = items.find((it) => (it.exact ? pathname === it.to : pathname.startsWith(it.to)));
  if (currentItem && !canAccess(department, currentItem.section, customMap)) {
    const firstAllowed = items.find((it) => canAccess(department, it.section, customMap));
    if (firstAllowed && firstAllowed.to !== pathname) {
      return <Navigate to={firstAllowed.to} />;
    }
    return (
      <div className="container mx-auto flex flex-col items-center gap-3 p-12 text-center">
        <Lock className="h-10 w-10 text-destructive" />
        <h1 className="text-2xl font-semibold">Departman Yetkiniz Yok</h1>
        <p className="text-muted-foreground">Bu bölüm "{currentItem.label}" sizin departmanınızın erişim alanı dışında.</p>
      </div>
    );
  }

  return (
    <div className="container mx-auto grid gap-6 px-4 py-6 md:grid-cols-[240px_1fr]">
      <aside className="space-y-1">
        <div className="mb-3 px-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Admin Paneli</h2>
          {deptLabel && (
            <p className="mt-1 text-xs text-muted-foreground">
              Departman: <span className="font-semibold text-foreground">{deptLabel}</span>
            </p>
          )}
        </div>
        {items.map((it) => {
          const allowed = canAccess(department, it.section, customMap);
          const active = it.exact ? pathname === it.to : pathname.startsWith(it.to);
          if (!allowed) {
            return (
              <div
                key={it.to}
                title="Departmanınızın erişim alanı dışında"
                className="flex cursor-not-allowed items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground/50"
              >
                <Lock className="h-4 w-4" /> {it.label}
              </div>
            );
          }
          return (
            <Link
              key={it.to}
              to={it.to}
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors",
                active ? "bg-primary text-primary-foreground" : "hover:bg-muted"
              )}
            >
              <it.icon className="h-4 w-4" /> {it.label}
            </Link>
          );
        })}
      </aside>
      <main className="min-w-0">
        <Outlet />
      </main>
    </div>
  );
}
