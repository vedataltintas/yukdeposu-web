import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const ActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("make_offer"), price: z.number().positive().max(10_000_000), message: z.string().max(500).optional() }),
  z.object({ type: z.literal("accept_offer"), offer_id: z.string().uuid() }),
  z.object({ type: z.literal("update_status"), status: z.enum(["in_transit", "completed"]) }),
  z.object({ type: z.literal("approve_contract") }),
]);
export type JobAction = z.infer<typeof ActionSchema>;

export const getJobThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ request_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: req } = await supabase
      .from("load_requests")
      .select("id,title,status,customer_id,assigned_carrier_id,pickup_address,delivery_address")
      .eq("id", data.request_id)
      .maybeSingle();
    if (!req) throw new Error("İş bulunamadı veya erişiminiz yok");
    const { data: msgs, error } = await supabase
      .from("job_messages")
      .select("*")
      .eq("request_id", data.request_id)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    const ids = Array.from(new Set((msgs ?? []).map((m) => m.sender_id).filter(Boolean))) as string[];
    const { data: profs } = ids.length
      ? await supabase.from("profiles").select("id,full_name").in("id", ids)
      : { data: [] as { id: string; full_name: string | null }[] };
    const names: Record<string, string> = {};
    (profs ?? []).forEach((p) => (names[p.id] = p.full_name || "Kullanıcı"));
    return { request: req, messages: msgs ?? [], names, userId };
  });

export const postJobMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ request_id: z.string().uuid(), content: z.string().trim().min(1).max(2000), ask_agent: z.boolean() }).parse(v)
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { generateText, tool, stepCountIs } = await import("ai");
    const { createLovableAiGatewayProvider } = await import("@/lib/ai-gateway.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { error: insErr } = await supabase
      .from("job_messages")
      .insert({ request_id: data.request_id, sender_id: userId, kind: "user", content: data.content });
    if (insErr) throw new Error(insErr.message);
    if (!data.ask_agent) return { ok: true };

    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) throw new Error("AI yapılandırılmamış");

    const { data: req } = await supabase.from("load_requests").select("*").eq("id", data.request_id).single();
    const isCustomer = req?.customer_id === userId;
    const isAssigned = req?.assigned_carrier_id === userId;
    const { data: history } = await supabase
      .from("job_messages")
      .select("kind,content,sender_id,action_status")
      .eq("request_id", data.request_id)
      .order("created_at", { ascending: false })
      .limit(30);

    const propose = async (action: unknown, summary: string) => {
      const parsed = ActionSchema.safeParse(action);
      if (!parsed.success) return { error: "Geçersiz işlem" };
      await supabaseAdmin.from("job_messages").insert({
        request_id: data.request_id,
        kind: "action",
        content: summary,
        action: parsed.data,
        action_status: "pending",
        action_for: userId,
      });
      return { proposed: true, note: "Kullanıcının onayı bekleniyor. Kayıt henüz DEĞİŞMEDİ." };
    };

    const tools = {
      get_job_details: tool({
        description: "İlanın tüm durumunu getirir: ilan, teklifler, sözleşme, fatura.",
        inputSchema: z.object({}),
        execute: async () => {
          const [offers, contract, invoice] = await Promise.all([
            supabase.from("offers").select("id,carrier_id,price,message,status,created_at").eq("request_id", data.request_id),
            supabase.from("contracts").select("id,price,customer_approved_at,carrier_approved_at,fully_signed_at").eq("request_id", data.request_id).maybeSingle(),
            supabase.from("invoices").select("id,amount,issued_at,source").eq("request_id", data.request_id),
          ]);
          return { request: req, offers: offers.data, contract: contract.data, invoices: invoice.data };
        },
      }),
      propose_offer: tool({
        description: "TAŞIYICI için: bu ilana fiyat teklifi verme işlemini önerir (onay gerekir).",
        inputSchema: z.object({ price: z.number().positive(), message: z.string().max(500).optional() }),
        execute: async ({ price, message }) =>
          isCustomer ? { error: "Müşteri teklif veremez" } : propose({ type: "make_offer", price, message }, `${price} ₺ teklif ver${message ? `: “${message}”` : ""}`),
      }),
      propose_accept_offer: tool({
        description: "MÜŞTERİ için: bir teklifi kabul etmeyi önerir (onay gerekir).",
        inputSchema: z.object({ offer_id: z.string().uuid(), price: z.number() }),
        execute: async ({ offer_id, price }) =>
          !isCustomer ? { error: "Sadece müşteri kabul edebilir" } : propose({ type: "accept_offer", offer_id }, `${price} ₺ teklifini kabul et`),
      }),
      propose_status_update: tool({
        description: "Atanmış TAŞIYICI için: durumu 'in_transit' (yolda) veya 'completed' (teslim edildi) yapmayı önerir.",
        inputSchema: z.object({ status: z.enum(["in_transit", "completed"]) }),
        execute: async ({ status }) =>
          !isAssigned ? { error: "Sadece atanmış taşıyıcı" } : propose({ type: "update_status", status }, status === "in_transit" ? "Durumu “Yolda” yap" : "Teslimatı tamamla (fatura otomatik oluşur)"),
      }),
      propose_contract_approval: tool({
        description: "Sözleşmeyi kullanıcının adına onaylamayı önerir.",
        inputSchema: z.object({}),
        execute: async () => propose({ type: "approve_contract" }, "Sözleşmeyi onayla"),
      }),
    };

    const system = `Sen ulax iş asistanısın. Bu sohbet tek bir taşıma işine aittir; müşteri ve taşıyıcı burada yazışır.
Konuşan kişi: ${isCustomer ? "MÜŞTERİ" : isAssigned ? "ATANMIŞ TAŞIYICI" : "TAŞIYICI (teklif aşaması)"}.
Görevin ilandan teslimata, sözleşmeden faturaya işi yürütmek. Önce get_job_details ile durumu öğren.
Kayıt değiştiren her şeyi YALNIZCA propose_* araçlarıyla öner; asla yapıldı deme, "onayınıza sundum" de.
Türkçe, kısa yanıt ver.`;

    const transcript = (history ?? []).reverse().map((m) => ({
      role: (m.kind === "user" ? "user" : "assistant") as "user" | "assistant",
      content: m.kind === "user" ? `${m.sender_id === userId ? "[ben]" : "[karşı taraf]"} ${m.content}` : m.kind === "action" ? `[öneri: ${m.content} — ${m.action_status}]` : m.content,
    }));

    try {
      const result = await generateText({
        model: createLovableAiGatewayProvider(apiKey)("google/gemini-3-flash-preview"),
        messages: [{ role: "system", content: system }, ...transcript],
        tools,
        stopWhen: stepCountIs(8),
      });
      if (result.text)
        await supabaseAdmin.from("job_messages").insert({ request_id: data.request_id, kind: "agent", content: result.text });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("429")) throw new Error("Çok fazla istek, biraz sonra deneyin.");
      if (msg.includes("402")) throw new Error("AI kredisi tükendi.");
      throw err;
    }
    return { ok: true };
  });

export const resolveJobAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ message_id: z.string().uuid(), approve: z.boolean() }).parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: msg } = await supabase.from("job_messages").select("*").eq("id", data.message_id).maybeSingle();
    if (!msg || msg.kind !== "action") throw new Error("Öneri bulunamadı");
    if (msg.action_for !== userId) throw new Error("Bu öneriyi yalnızca isteyen kişi onaylayabilir");
    if (msg.action_status !== "pending") throw new Error("Bu öneri zaten sonuçlandı");

    let resultText = "İşlem reddedildi.";
    if (data.approve) {
      const action = ActionSchema.parse(msg.action);
      const rid = msg.request_id;
      let err: { message: string } | null = null;
      if (action.type === "make_offer") {
        ({ error: err } = await supabase.from("offers").insert({ request_id: rid, carrier_id: userId, price: action.price, message: action.message ?? null }));
      } else if (action.type === "accept_offer") {
        ({ error: err } = await supabase.from("offers").update({ status: "accepted" }).eq("id", action.offer_id).eq("request_id", rid));
      } else if (action.type === "update_status") {
        ({ error: err } = await supabase.from("load_requests").update({ status: action.status }).eq("id", rid));
      } else {
        const { data: c } = await supabase.from("contracts").select("customer_id,carrier_id").eq("request_id", rid).maybeSingle();
        if (!c) err = { message: "Sözleşme henüz yok" };
        else {
          const patch = c.customer_id === userId ? { customer_approved_at: new Date().toISOString() } : { carrier_approved_at: new Date().toISOString() };
          ({ error: err } = await supabase.from("contracts").update(patch).eq("request_id", rid));
        }
      }
      if (err) {
        await supabaseAdmin.from("job_messages").insert({ request_id: rid, kind: "agent", content: `İşlem başarısız: ${err.message}` });
        throw new Error(err.message);
      }
      resultText = `✅ Tamamlandı: ${msg.content}`;
    }
    await supabaseAdmin.from("job_messages").update({ action_status: data.approve ? "approved" : "rejected", resolved_by: userId }).eq("id", msg.id);
    await supabaseAdmin.from("job_messages").insert({ request_id: msg.request_id, kind: "agent", content: resultText });
    return { ok: true };
  });
