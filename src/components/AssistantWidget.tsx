import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Sparkles, Send, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { chatWithAssistant } from "@/lib/assistant.functions";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; content: string };

const SUGGESTIONS_MUSTERI = [
  "Önceki talebimi tekrar edeyim mi?",
  "Alım noktasına en yakın taşıyıcıları listele",
  "Yük boyutlarıma uygun araçları göster",
];
const SUGGESTIONS_TASIYICI = [
  "Konumuma en yakın açık talepleri listele",
  "Mevcut işimin rotasını hesapla",
  "Kapasiteme uyan yeni talepler var mı?",
];

// Render assistant text with [text](/path) markdown links as router Links.
function renderContent(text: string) {
  const nodes: React.ReactNode[] = [];
  const regex = /\[([^\]]+)\]\((\/[^\s)]*)\)/g;
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = regex.exec(text)) !== null) {
    if (m.index > lastIdx) nodes.push(text.slice(lastIdx, m.index));
    nodes.push(
      <Link
        key={`l-${key++}`}
        to={m[2]}
        className="text-primary underline underline-offset-2 hover:opacity-80"
      >
        {m[1]}
      </Link>
    );
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx < text.length) nodes.push(text.slice(lastIdx));
  return nodes.map((n, i) =>
    typeof n === "string" ? (
      <span key={`t-${i}`} className="whitespace-pre-wrap">
        {n}
      </span>
    ) : (
      n
    )
  );
}

export function AssistantWidget({ role }: { role: "musteri" | "tasiyici" | null }) {
  const chat = useServerFn(chatWithAssistant);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const suggestions = role === "tasiyici" ? SUGGESTIONS_TASIYICI : SUGGESTIONS_MUSTERI;

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    const nextMsgs: Msg[] = [...messages, { role: "user", content: trimmed }];
    setMessages(nextMsgs);
    setInput("");
    setBusy(true);
    try {
      const res = await chat({
        data: { messages: nextMsgs, role: role ?? undefined },
      });
      setMessages([...nextMsgs, { role: "assistant", content: res.text || "…" }]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Bir hata oluştu";
      toast.error(msg);
      setMessages(nextMsgs);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="shadow-card">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-primary/10 text-primary">
            <Sparkles className="h-4 w-4" />
          </span>
          ulax Asistan
        </CardTitle>
        {messages.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setMessages([])}
            disabled={busy}
            className="h-8 gap-1 text-xs text-muted-foreground"
          >
            <RefreshCw className="h-3 w-3" /> Sıfırla
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        <div
          ref={scrollRef}
          className="max-h-72 min-h-[8rem] space-y-3 overflow-y-auto rounded-md border bg-muted/30 p-3 text-sm"
        >
          {messages.length === 0 ? (
            <p className="text-muted-foreground">
              Merhaba! Size nasıl yardımcı olabilirim? Aşağıdaki hazır sorulardan birini seçebilir
              ya da kendi sorunuzu yazabilirsiniz.
            </p>
          ) : (
            messages.map((m, i) => (
              <div
                key={i}
                className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}
              >
                <div
                  className={cn(
                    "max-w-[85%] rounded-lg px-3 py-2 leading-relaxed",
                    m.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : "bg-background text-foreground border"
                  )}
                >
                  {m.role === "assistant" ? renderContent(m.content) : m.content}
                </div>
              </div>
            ))
          )}
          {busy && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Düşünüyor…
            </div>
          )}
        </div>

        {messages.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <Button
                key={s}
                variant="outline"
                size="sm"
                className="h-auto whitespace-normal py-1.5 text-left text-xs"
                onClick={() => send(s)}
                disabled={busy}
              >
                {s}
              </Button>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
          className="flex items-end gap-2"
        >
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            placeholder="Bir şey sorun…"
            className="min-h-[44px] resize-none"
            disabled={busy}
          />
          <Button type="submit" size="icon" disabled={busy || !input.trim()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
