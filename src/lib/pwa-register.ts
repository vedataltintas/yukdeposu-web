/**
 * Client-side PWA registration + background-sync outbox helpers.
 * Safe in Lovable preview / iframe / dev — refuses to register there.
 */

const SW_PATH = "/sw.js";

function shouldRegister(): boolean {
  if (typeof window === "undefined") return false;
  if (!("serviceWorker" in navigator)) return false;
  if (!import.meta.env.PROD) return false;
  try {
    if (window.self !== window.top) return false;
  } catch {
    return false;
  }
  const h = window.location.hostname;
  const url = new URL(window.location.href);
  if (url.searchParams.get("sw") === "off") return false;
  if (
    h.startsWith("id-preview--") ||
    h.startsWith("preview--") ||
    h === "lovableproject.com" ||
    h.endsWith(".lovableproject.com") ||
    h === "lovableproject-dev.com" ||
    h.endsWith(".lovableproject-dev.com") ||
    h === "beta.lovable.dev" ||
    h.endsWith(".beta.lovable.dev")
  ) {
    return false;
  }
  return true;
}

async function unregisterAppSw() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  const regs = await navigator.serviceWorker.getRegistrations();
  await Promise.allSettled(
    regs
      .filter((r) => r.active?.scriptURL?.endsWith(SW_PATH) || r.installing?.scriptURL?.endsWith(SW_PATH))
      .map((r) => r.unregister()),
  );
}

export async function registerServiceWorker() {
  if (!shouldRegister()) {
    await unregisterAppSw().catch(() => {});
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.register(SW_PATH, { scope: "/" });
    return reg;
  } catch (err) {
    console.warn("[pwa] SW registration failed", err);
    return null;
  }
}

// ---- Background sync outbox ----
function openOutbox(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("ulax-outbox", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("queue", { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function queueOutbox(item: {
  url: string;
  method?: "POST" | "PUT" | "PATCH" | "DELETE";
  headers?: Record<string, string>;
  body: string;
}) {
  if (typeof indexedDB === "undefined") return;
  const db = await openOutbox();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("queue", "readwrite");
    tx.objectStore("queue").add(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  try {
    const reg = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    };
    if (reg.sync) {
      await reg.sync.register("ulax-outbox");
    } else {
      // Fallback: nudge SW immediately when Background Sync API is unavailable (iOS Safari)
      reg.active?.postMessage({ type: "DRAIN_OUTBOX" });
    }
  } catch {
    /* ignore */
  }
}

/** Fetch that falls back to offline outbox when the network is unreachable. */
export async function offlineTolerantFetch(url: string, init: RequestInit & { body?: string } = {}) {
  try {
    const res = await fetch(url, init);
    if (!res.ok && res.status >= 500) throw new Error("server-error");
    return res;
  } catch (err) {
    if (typeof navigator !== "undefined" && !navigator.onLine && (init.method || "GET") !== "GET") {
      await queueOutbox({
        url,
        method: (init.method as "POST") || "POST",
        headers: (init.headers as Record<string, string>) || { "Content-Type": "application/json" },
        body: (init.body as string) || "",
      });
      return new Response(JSON.stringify({ queued: true, offline: true }), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw err;
  }
}
