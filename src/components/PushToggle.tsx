import { useEffect, useState } from "react";
import { Bell, BellOff, BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type State = "unsupported" | "denied" | "disabled" | "enabled" | "loading";

export function PushToggle() {
  const { user } = useAuth();
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setState("unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      setState("denied");
      return;
    }
    (async () => {
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        setState(sub ? "enabled" : "disabled");
      } catch {
        setState("disabled");
      }
    })();
  }, []);

  const enable = async () => {
    if (!user) {
      toast.error("Bildirim için giriş yapmalısınız");
      return;
    }
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setState(perm === "denied" ? "denied" : "disabled");
        return;
      }
      const keyRes = await fetch("/api/public/vapid-public-key");
      const { publicKey } = (await keyRes.json()) as { publicKey: string };
      if (!publicKey) throw new Error("VAPID public key yok");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
      const json = sub.toJSON();
      const { error } = await supabase.from("push_subscriptions").upsert(
        {
          user_id: user.id,
          endpoint: sub.endpoint,
          p256dh: json.keys?.p256dh ?? "",
          auth: json.keys?.auth ?? "",
          user_agent: navigator.userAgent,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: "endpoint" },
      );
      if (error) throw error;
      setState("enabled");
      toast.success("Bildirimler açıldı");
    } catch (e) {
      console.error(e);
      toast.error("Bildirim etkinleştirilemedi");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
        await sub.unsubscribe();
      }
      setState("disabled");
      toast.success("Bildirimler kapatıldı");
    } catch {
      toast.error("İşlem başarısız");
    } finally {
      setBusy(false);
    }
  };

  if (state === "unsupported") return null;
  if (state === "loading") {
    return (
      <Button variant="ghost" size="sm" disabled>
        <Bell className="h-4 w-4" />
      </Button>
    );
  }
  if (state === "denied") {
    return (
      <Button variant="ghost" size="sm" disabled title="Tarayıcı ayarlarından izin verin">
        <BellOff className="h-4 w-4 text-muted-foreground" />
      </Button>
    );
  }
  if (state === "enabled") {
    return (
      <Button variant="ghost" size="sm" onClick={disable} disabled={busy} title="Bildirimleri kapat">
        <BellRing className="h-4 w-4 text-primary" />
      </Button>
    );
  }
  return (
    <Button variant="ghost" size="sm" onClick={enable} disabled={busy} title="Bildirimleri aç">
      <Bell className="h-4 w-4" />
    </Button>
  );
}
