import { useEffect } from "react";
import { registerServiceWorker } from "@/lib/pwa-register";

/**
 * Mount once at the root. Registers the service worker in production
 * (outside Lovable preview/iframe) and drains any queued offline outbox
 * when the browser regains connectivity.
 */
export function PwaRegistrar() {
  useEffect(() => {
    registerServiceWorker();
    const onOnline = () => {
      navigator.serviceWorker?.controller?.postMessage({ type: "DRAIN_OUTBOX" });
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);
  return null;
}
