import { Link, useNavigate } from "@tanstack/react-router";
import { Truck, Package, MapPin, LogOut, LayoutGrid, PlusCircle, FileBox, Inbox, Shield, FileSignature } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/hooks/useAuth";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { PushToggle } from "@/components/PushToggle";



export function Navbar() {
  const { user, role, fullName, signOut } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!user) return;
    const ch = supabase
      .channel(`notifications-${user.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` },
        (payload) => {
          const n = payload.new as { title: string; body: string | null; link: string | null };
          toast(n.title, {
            description: n.body ?? undefined,
            action: n.link
              ? {
                  label: "Aç",
                  onClick: () => {
                    const hashIdx = n.link!.indexOf("#");
                    const path = hashIdx >= 0 ? n.link!.slice(0, hashIdx) : n.link!;
                    const hash = hashIdx >= 0 ? n.link!.slice(hashIdx + 1) : undefined;
                    const requestId = path.split("/").pop();
                    if (!requestId) return;
                    navigate({ to: "/pazarlik/$id", params: { id: requestId }, hash });
                  },
                }
              : undefined,
          });
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user]);


  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-card/80 backdrop-blur-md">
      <div className="container mx-auto flex h-16 items-center justify-between px-4">
        <Link to="/" className="flex items-center gap-2">
          <div className="gradient-brand flex h-9 w-9 items-center justify-center rounded-lg shadow-brand">
            <Truck className="h-5 w-5 text-brand-foreground" />
          </div>
          <Logo className="text-xl font-bold tracking-tight" />
        </Link>


        <nav className="hidden items-center gap-1 md:flex">
          {user && (
            <>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/panel"><LayoutGrid className="h-4 w-4" /> Panel</Link>
              </Button>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/talepler"><Package className="h-4 w-4" /> Talepler</Link>
              </Button>
              {role === "musteri" && (
                <>
                  <Button variant="ghost" size="sm" asChild>
                    <Link to="/yeni-ilan"><PlusCircle className="h-4 w-4" /> Yük Oluştur</Link>
                  </Button>
                  <Button variant="ghost" size="sm" asChild>
                    <Link to="/ilanlarim"><FileBox className="h-4 w-4" /> İlanlarım</Link>
                  </Button>
                  <Button variant="ghost" size="sm" asChild>
                    <Link to="/gelen-teklifler"><Inbox className="h-4 w-4" /> Gelen Teklifler</Link>
                  </Button>
                  <Button variant="ghost" size="sm" asChild>
                    <Link to="/sozlesmeler"><FileSignature className="h-4 w-4" /> Sözleşmeler</Link>
                  </Button>
                </>
              )}
              {role === "tasiyici" && (
                <>
                  <Button variant="ghost" size="sm" asChild>
                    <Link to="/tasiyici"><LayoutGrid className="h-4 w-4" /> Taşıyıcı Kartım</Link>
                  </Button>
                  <Button variant="ghost" size="sm" asChild>
                    <Link to="/tekliflerim"><FileBox className="h-4 w-4" /> Tekliflerim</Link>
                  </Button>
                  <Button variant="ghost" size="sm" asChild>
                    <Link to="/konum"><MapPin className="h-4 w-4" /> Konum Paylaş</Link>
                  </Button>
                  <Button variant="ghost" size="sm" asChild>
                    <Link to="/sozlesmeler"><FileSignature className="h-4 w-4" /> Sözleşmeler</Link>
                  </Button>
                </>
              )}
              {role === "admin" && (
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/admin"><Shield className="h-4 w-4" /> Admin</Link>
                </Button>
              )}
            </>
          )}
        </nav>

        <div className="flex items-center gap-2">
          {user ? (
            <>
              <PushToggle />
              <span className="hidden text-sm text-muted-foreground md:inline">
                {fullName || user.email}
                {role && <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">{role === "musteri" ? "Müşteri" : role === "tasiyici" ? "Taşıyıcı" : "Admin"}</span>}
              </span>
              <Button variant="outline" size="sm" onClick={() => signOut()}>
                <LogOut className="h-4 w-4" /> Çıkış
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/auth">Giriş</Link>
              </Button>
              <Button variant="hero" size="sm" asChild>
                <Link to="/auth" search={{ mode: "register" }}>Kayıt Ol</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
