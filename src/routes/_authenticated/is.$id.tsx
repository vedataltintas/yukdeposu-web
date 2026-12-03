import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Bot, Check, Loader2, Send, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { getJobThread, postJobMessage, resolveJobAction } from "@/lib/job-chat.functions";

export const Route = createFileRoute("/_authenticated/is/$id")({
  head: () => ({ meta: [{ title: "İş sohbeti — ulax" }] }),
  component: JobChat,
});

function JobChat() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const fetchThread = useServerFn(getJobThread);
  const post = useServerFn(postJobMessage);
  const resolve = useServerFn(resolveJobAction);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const q = useQuery({
    queryKey: ["job-thread", id],
    queryFn: () => fetchThread({ data: { request_id: id } }),
    refetchInterval: 4000,
  });
  const msgs = q.data?.messages ?? [];
  useEffect(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), [msgs.length, busy]);

  async function send(askAgent: boolean) {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await post({ data: { request_id: id, content: text, ask_agent: askAgent } });
      setText("");
      await qc.invalidateQueries({ queryKey: ["job-thread", id] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Hata");
    } finally {
      setBusy(false);
    }
  }
  async function act(message_id: string, approve: boolean) {
    try {
      await resolve({ data: { message_id, approve } });
      toast.success(approve ? "Onaylandı" : "Reddedildi");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Hata");
    }
    qc.invalidateQueries({ queryKey: ["job-thread", id] });
  }

  if (q.isLoading) return <div className="p-8"><Loader2 className="animate-spin" /></div>;
  if (q.error) return <div className="p-8 text-destructive">{(q.error as Error).message}</div>;
  const r = q.data!.request;
  const me = q.data!.userId;

  return (
    <div className="mx-auto flex h-[calc(100vh-4rem)] max-w-3xl flex-col p-4">
      <div className="mb-3 rounded-xl border bg-card p-4">
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Sparkles className="h-4 w-4 text-primary" /> İş sohbeti · {r.status}</div>
        <h1 className="text-lg font-semibold">{r.title}</h1>
        <p className="text-xs text-muted-foreground">{r.pickup_address} → {r.delivery_address}</p>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto rounded-xl border bg-muted/30 p-4">
        {msgs.length === 0 && <p className="text-center text-sm text-muted-foreground">Yazışmaya başlayın. “Asistana sor” ile ajan işi yürütür; kayıt değiştiren her adım onayınıza gelir.</p>}
        {msgs.map((m) => {
          if (m.kind === "action") {
            const mine = m.action_for === me;
            return (
              <div key={m.id} className="mx-auto max-w-md rounded-lg border border-primary/40 bg-card p-3 text-sm">
                <div className="mb-1 font-medium">Onay bekleyen işlem</div>
                <div>{m.content}</div>
                {m.action_status === "pending" ? (
                  mine ? (
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" onClick={() => act(m.id, true)}><Check className="mr-1 h-4 w-4" />Onayla</Button>
                      <Button size="sm" variant="outline" onClick={() => act(m.id, false)}><X className="mr-1 h-4 w-4" />Reddet</Button>
                    </div>
                  ) : <div className="mt-1 text-xs text-muted-foreground">Karşı tarafın onayı bekleniyor</div>
                ) : <div className="mt-1 text-xs text-muted-foreground">{m.action_status === "approved" ? "Onaylandı" : "Reddedildi"}</div>}
              </div>
            );
          }
          const isAgent = m.kind === "agent";
          const mine = m.sender_id === me;
          return (
            <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[80%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap",
                isAgent ? "bg-accent text-accent-foreground" : mine ? "bg-primary text-primary-foreground" : "bg-card border")}>
                <div className="mb-0.5 flex items-center gap-1 text-[11px] opacity-70">
                  {isAgent ? <><Bot className="h-3 w-3" /> Asistan</> : mine ? "Siz" : q.data!.names[m.sender_id ?? ""] ?? "Karşı taraf"}
                </div>
                {m.content}
              </div>
            </div>
          );
        })}
        {busy && <div className="text-xs text-muted-foreground"><Loader2 className="mr-1 inline h-3 w-3 animate-spin" />Gönderiliyor…</div>}
        <div ref={endRef} />
      </div>
      <div className="mt-3 flex gap-2">
        <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Mesaj yazın… (ör. “teslim ettim, durumu güncelle”)" className="resize-none" />
        <div className="flex flex-col gap-2">
          <Button onClick={() => send(true)} disabled={busy}><Bot className="mr-1 h-4 w-4" />Asistana sor</Button>
          <Button variant="outline" onClick={() => send(false)} disabled={busy}><Send className="mr-1 h-4 w-4" />Gönder</Button>
        </div>
      </div>
      <Link to="/panel" className="mt-2 text-xs text-muted-foreground">← Panele dön</Link>
    </div>
  );
}
