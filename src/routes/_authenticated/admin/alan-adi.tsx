import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Loader2,
  RefreshCw,
  Globe,
  Copy,
  Cloud,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/alan-adi")({
  component: DomainCheckPage,
});

const LOVABLE_IP = "185.158.133.1";
const LOVABLE_TXT_HOST = "_lovable";
const LOVABLE_TXT_PREFIX = "lovable_verify=";

type Status = "ok" | "warn" | "fail" | "pending" | "idle";

type CheckResult = {
  key: string;
  title: string;
  status: Status;
  detail: string;
  hint?: string;
  values?: string[];
};

type LogEntry = { ts: string; level: "info" | "warn" | "error" | "ok"; message: string };

async function dohQuery(name: string, type: "A" | "AAAA" | "TXT" | "CNAME" | "NS"): Promise<string[]> {
  const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`;
  const res = await fetch(url, { headers: { Accept: "application/dns-json" } });
  if (!res.ok) throw new Error(`DoH ${res.status}`);
  const json = (await res.json()) as { Answer?: { data: string; type: number }[]; Status: number };
  if (json.Status !== 0 && json.Status !== 3) throw new Error(`DNS RCODE ${json.Status}`);
  return (json.Answer ?? []).map((a) => a.data.replace(/^"|"$/g, ""));
}

function normalizeDomain(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\.$/, "");
}

function isCloudflareNs(ns: string): boolean {
  return /\.ns\.cloudflare\.com\.?$/i.test(ns) || /cloudflare/i.test(ns);
}

function isCloudflareIp(ip: string): boolean {
  // Rough CF ranges (v4). Only used as a hint alongside CNAME/NS detection.
  const prefixes = ["104.16.", "104.17.", "104.18.", "104.19.", "104.20.", "104.21.", "104.22.", "104.23.", "104.24.", "104.25.", "104.26.", "104.27.", "172.64.", "172.65.", "172.66.", "172.67.", "162.158.", "141.101.", "108.162.", "173.245.", "190.93.", "188.114.", "197.234."];
  return prefixes.some((p) => ip.startsWith(p));
}

function DomainCheckPage() {
  const [domainInput, setDomainInput] = useState("");
  const [domain, setDomain] = useState("");
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<CheckResult[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const log = useCallback((level: LogEntry["level"], message: string) => {
    const ts = new Date().toLocaleTimeString("tr-TR");
    setLogs((l) => [{ ts, level, message }, ...l].slice(0, 200));
  }, []);

  const runChecks = useCallback(
    async (target: string) => {
      if (!target) return;
      setRunning(true);
      log("info", `Kontrol başlatıldı: ${target}`);
      const out: CheckResult[] = [];
      const push = (r: CheckResult) => {
        out.push(r);
        setResults([...out]);
      };

      // 1. NS / Cloudflare proxy detection
      let cloudflare = false;
      try {
        const ns = await dohQuery(target, "NS");
        cloudflare = ns.some(isCloudflareNs);
        push({
          key: "ns",
          title: "İsim Sunucuları (NS)",
          status: ns.length ? "ok" : "warn",
          detail: ns.length ? `${ns.length} NS kaydı bulundu.` : "NS kaydı bulunamadı.",
          values: ns,
          hint: cloudflare ? "Cloudflare NS tespit edildi — proxy modunu göz önünde bulundurun." : undefined,
        });
        log(ns.length ? "ok" : "warn", `NS: ${ns.join(", ") || "yok"}`);
      } catch (e) {
        push({ key: "ns", title: "İsim Sunucuları (NS)", status: "fail", detail: `Sorgu hatası: ${(e as Error).message}` });
        log("error", `NS hata: ${(e as Error).message}`);
      }

      // 2. Root A record
      try {
        const a = await dohQuery(target, "A");
        const cfProxied = a.some(isCloudflareIp);
        if (cfProxied) cloudflare = true;
        const matches = a.includes(LOVABLE_IP);
        push({
          key: "a-root",
          title: `A kaydı — ${target}`,
          status: matches ? "ok" : cfProxied ? "warn" : "fail",
          detail: matches
            ? `Lovable IP'sine (${LOVABLE_IP}) işaret ediyor.`
            : cfProxied
              ? `Cloudflare proxy IP'lerine işaret ediyor. Proxy modu ile devam edilmeli veya proxy kapatılmalı.`
              : `Beklenen IP: ${LOVABLE_IP}, bulunan: ${a.join(", ") || "yok"}`,
          values: a,
          hint: !matches && !cfProxied ? `Registrar'da @ için A kaydını ${LOVABLE_IP} olarak ayarlayın.` : undefined,
        });
        log(matches ? "ok" : "warn", `A ${target}: ${a.join(", ") || "yok"}`);
      } catch (e) {
        push({ key: "a-root", title: `A kaydı — ${target}`, status: "fail", detail: `Sorgu hatası: ${(e as Error).message}` });
        log("error", `A root hata: ${(e as Error).message}`);
      }

      // 3. www A record (or CNAME)
      const wwwHost = `www.${target}`;
      try {
        const cname = await dohQuery(wwwHost, "CNAME");
        const a = await dohQuery(wwwHost, "A");
        const cfProxied = a.some(isCloudflareIp);
        if (cfProxied) cloudflare = true;
        const matches = a.includes(LOVABLE_IP);
        const detail =
          matches
            ? `Lovable IP'sine (${LOVABLE_IP}) işaret ediyor.`
            : cname.length
              ? `CNAME: ${cname.join(", ")}${a.length ? ` → ${a.join(", ")}` : ""}`
              : cfProxied
                ? `Cloudflare proxy IP'leri. Proxy modu aktif olmalı.`
                : `Beklenen IP: ${LOVABLE_IP}, bulunan: ${a.join(", ") || "yok"}`;
        push({
          key: "a-www",
          title: `A / CNAME — ${wwwHost}`,
          status: matches ? "ok" : cfProxied || cname.length ? "warn" : "fail",
          detail,
          values: [...cname.map((c) => `CNAME → ${c}`), ...a],
          hint: !matches && !cfProxied && !cname.length ? `Registrar'da www için A kaydını ${LOVABLE_IP} olarak ayarlayın.` : undefined,
        });
        log(matches ? "ok" : "warn", `A ${wwwHost}: ${a.join(", ") || cname.join(", ") || "yok"}`);
      } catch (e) {
        push({ key: "a-www", title: `A / CNAME — ${wwwHost}`, status: "fail", detail: `Sorgu hatası: ${(e as Error).message}` });
        log("error", `www hata: ${(e as Error).message}`);
      }

      // 4. TXT _lovable verification
      const txtHost = `${LOVABLE_TXT_HOST}.${target}`;
      try {
        const txt = await dohQuery(txtHost, "TXT");
        const verify = txt.find((t) => t.startsWith(LOVABLE_TXT_PREFIX));
        push({
          key: "txt",
          title: `TXT doğrulama — ${txtHost}`,
          status: verify ? "ok" : txt.length ? "warn" : "fail",
          detail: verify
            ? `Doğrulama kaydı bulundu: ${verify}`
            : txt.length
              ? `TXT kayıtları var ancak "${LOVABLE_TXT_PREFIX}" ile başlayan yok.`
              : `TXT kaydı bulunamadı.`,
          values: txt,
          hint: verify
            ? undefined
            : `Lovable Domains sayfasından size verilen "${LOVABLE_TXT_PREFIX}..." değerini registrar'da Name: ${LOVABLE_TXT_HOST}, Type: TXT olarak ekleyin.`,
        });
        log(verify ? "ok" : "warn", `TXT ${txtHost}: ${txt.join(" | ") || "yok"}`);
      } catch (e) {
        push({
          key: "txt",
          title: `TXT doğrulama — ${txtHost}`,
          status: "fail",
          detail: `Sorgu hatası: ${(e as Error).message}`,
        });
        log("error", `TXT hata: ${(e as Error).message}`);
      }

      // 5. Cloudflare proxy summary
      push({
        key: "cf",
        title: "Cloudflare / Proxy Durumu",
        status: cloudflare ? "warn" : "ok",
        detail: cloudflare
          ? "Cloudflare veya benzeri proxy tespit edildi."
          : "Proxy tespit edilmedi — doğrudan A kaydı akışı kullanılabilir.",
        hint: cloudflare
          ? `Lovable'da "Connect Domain → Advanced → Domain uses Cloudflare or a similar proxy" seçeneğini işaretleyin ve CNAME tabanlı akışı kullanın. Alternatif olarak Cloudflare'da bulut ikonunu gri (DNS only) yaparak proxy'i kapatabilirsiniz.`
          : undefined,
      });
      log(cloudflare ? "warn" : "ok", `Cloudflare proxy: ${cloudflare ? "evet" : "hayır"}`);

      // 6. HTTPS reachability
      try {
        await fetch(`https://${target}`, { mode: "no-cors", cache: "no-store" });
        push({
          key: "https",
          title: "HTTPS Erişilebilirlik",
          status: "ok",
          detail: `https://${target} üzerinden ağ isteği tamamlandı (opaque response).`,
        });
        log("ok", `HTTPS ${target} erişilebilir`);
      } catch (e) {
        push({
          key: "https",
          title: "HTTPS Erişilebilirlik",
          status: "fail",
          detail: `Bağlanılamadı: ${(e as Error).message}`,
          hint: "SSL sertifikası henüz üretilmemiş olabilir. DNS doğrulandıktan sonra 5-30 dk içinde otomatik alınır.",
        });
        log("error", `HTTPS ${target} hata: ${(e as Error).message}`);
      }

      setRunning(false);
      log("info", "Kontrol tamamlandı.");
    },
    [log],
  );

  useEffect(() => {
    if (!autoRefresh || !domain) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }
    timerRef.current = setInterval(() => {
      if (!running) runChecks(domain);
    }, 30_000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [autoRefresh, domain, runChecks, running]);

  const handleRun = () => {
    const target = normalizeDomain(domainInput);
    if (!target || !target.includes(".")) {
      toast.error("Geçerli bir alan adı girin (ör. ulax.com.tr)");
      return;
    }
    setDomain(target);
    setResults([]);
    runChecks(target);
  };

  const overall: Status = results.length === 0
    ? "idle"
    : results.some((r) => r.status === "fail")
      ? "fail"
      : results.some((r) => r.status === "warn")
        ? "warn"
        : "ok";

  const copy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("Kopyalandı");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Alan Adı Doğrulama</h1>
        <p className="text-sm text-muted-foreground">
          DNS kayıtlarınızı otomatik kontrol edin, hataları teşhis edin ve Cloudflare proxy durumunu görün.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Globe className="h-4 w-4" /> Alan adı
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              placeholder="ulax.com.tr"
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleRun()}
              className="sm:max-w-sm"
            />
            <Button onClick={handleRun} disabled={running}>
              {running ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
              Kontrol Et
            </Button>
            <Button
              variant="outline"
              onClick={() => setAutoRefresh((v) => !v)}
              disabled={!domain}
              className={cn(autoRefresh && "border-primary text-primary")}
            >
              {autoRefresh ? "Otomatik: 30 sn" : "Otomatik yenile"}
            </Button>
          </div>
          {domain && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant="outline">{domain}</Badge>
              {overall !== "idle" && <OverallBadge status={overall} />}
            </div>
          )}
        </CardContent>
      </Card>

      {results.length > 0 && (
        <div className="grid gap-3">
          {results.map((r) => (
            <ResultRow key={r.key} r={r} onCopy={copy} />
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4" /> Beklenen kayıtlar
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <RecordLine type="A" name="@" value={LOVABLE_IP} onCopy={copy} />
          <RecordLine type="A" name="www" value={LOVABLE_IP} onCopy={copy} />
          <RecordLine type="TXT" name={LOVABLE_TXT_HOST} value="lovable_verify=... (Lovable panelinden)" onCopy={copy} />
          <p className="pt-2 text-xs text-muted-foreground">
            Cloudflare veya benzeri proxy kullanıyorsanız, Lovable'da "Connect Domain → Advanced" altındaki proxy seçeneğini işaretleyin.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between text-base">
            <span className="flex items-center gap-2">
              <Cloud className="h-4 w-4" /> Bağlantı & Log
            </span>
            {logs.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setLogs([])}>
                Temizle
              </Button>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {logs.length === 0 ? (
            <p className="text-sm text-muted-foreground">Henüz log yok. Bir kontrol çalıştırın.</p>
          ) : (
            <div className="max-h-80 overflow-auto rounded-md border bg-muted/30 p-2 font-mono text-xs">
              {logs.map((l, i) => (
                <div
                  key={i}
                  className={cn(
                    "whitespace-pre-wrap py-0.5",
                    l.level === "error" && "text-destructive",
                    l.level === "warn" && "text-amber-600",
                    l.level === "ok" && "text-emerald-600",
                  )}
                >
                  <span className="text-muted-foreground">[{l.ts}]</span> {l.message}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function OverallBadge({ status }: { status: Status }) {
  if (status === "ok") return <Badge className="bg-emerald-600 hover:bg-emerald-600">Tüm kontroller başarılı</Badge>;
  if (status === "warn") return <Badge className="bg-amber-500 hover:bg-amber-500">Uyarılar var</Badge>;
  if (status === "fail") return <Badge variant="destructive">Doğrulama başarısız</Badge>;
  return null;
}

function ResultRow({ r, onCopy }: { r: CheckResult; onCopy: (t: string) => void }) {
  const icon =
    r.status === "ok" ? (
      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
    ) : r.status === "warn" ? (
      <AlertTriangle className="h-5 w-5 text-amber-500" />
    ) : r.status === "fail" ? (
      <XCircle className="h-5 w-5 text-destructive" />
    ) : (
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
    );
  return (
    <Card
      className={cn(
        "border-l-4",
        r.status === "ok" && "border-l-emerald-600",
        r.status === "warn" && "border-l-amber-500",
        r.status === "fail" && "border-l-destructive",
      )}
    >
      <CardContent className="flex gap-3 p-4">
        <div className="pt-0.5">{icon}</div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="text-sm font-semibold">{r.title}</div>
          <div className="text-sm text-muted-foreground">{r.detail}</div>
          {r.values && r.values.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {r.values.map((v, i) => (
                <button
                  key={i}
                  onClick={() => onCopy(v)}
                  className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 font-mono text-xs hover:bg-muted/70"
                  title="Kopyala"
                >
                  {v} <Copy className="h-3 w-3" />
                </button>
              ))}
            </div>
          )}
          {r.hint && (
            <div className="rounded-md border border-amber-500/30 bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              💡 {r.hint}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function RecordLine({
  type,
  name,
  value,
  onCopy,
}: {
  type: string;
  name: string;
  value: string;
  onCopy: (t: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
      <Badge variant="outline" className="font-mono">
        {type}
      </Badge>
      <span className="font-mono text-muted-foreground">Name:</span>
      <code className="rounded bg-muted px-1.5 py-0.5">{name}</code>
      <span className="font-mono text-muted-foreground">Value:</span>
      <code className="rounded bg-muted px-1.5 py-0.5">{value}</code>
      <Button variant="ghost" size="sm" onClick={() => onCopy(value)} className="ml-auto h-7 gap-1 px-2">
        <Copy className="h-3 w-3" /> Kopyala
      </Button>
    </div>
  );
}
