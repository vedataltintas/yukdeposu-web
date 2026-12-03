import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createLovableAiGatewayProvider } from "@/lib/ai-gateway.server";
import { generateText, tool, stepCountIs, type ModelMessage } from "ai";
import { z } from "zod";

const InputSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      })
    )
    .min(1),
  role: z.enum(["musteri", "tasiyici"]).optional(),
});

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export const chatWithAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => InputSchema.parse(v))
  .handler(async ({ data, context }) => {
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) throw new Error("LOVABLE_API_KEY yok — Lovable Cloud'da AI'yi etkinleştirin.");

    const { supabase, userId } = context;
    const role = data.role ?? "musteri";

    const tools = {
      get_last_load_request: tool({
        description:
          "Kullanıcının en son oluşturduğu ilanı getirir (müşteri için). Aynısını tekrar oluşturma önerisi için kullanılır.",
        inputSchema: z.object({}),
        execute: async () => {
          const { data: row, error } = await supabase
            .from("load_requests")
            .select("id,title,vehicle_type,pickup_address,delivery_address,weight_kg,description,created_at")
            .eq("customer_id", userId)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (error) return { error: error.message };
          if (!row) return { found: false };
          return { found: true, request: row };
        },
      }),

      list_nearby_open_requests: tool({
        description:
          "Taşıyıcının mevcut konumuna en yakın açık (open) ilanları listeler. Taşıyıcı için kullanılır.",
        inputSchema: z.object({
          limit: z.number().int().min(1).max(20).optional().describe("Kaç adet (varsayılan 5)"),
        }),
        execute: async ({ limit }) => {
          const { data: loc } = await supabase
            .from("live_locations")
            .select("latitude,longitude,updated_at")
            .eq("carrier_id", userId)
            .maybeSingle();
          if (!loc) return { error: "Konum bilgisi yok. /konum sayfasından paylaşımı açın." };
          const { data: rows, error } = await supabase
            .from("load_requests")
            .select("id,title,vehicle_type,pickup_address,pickup_lat,pickup_lng,weight_kg,created_at")
            .eq("status", "open")
            .not("pickup_lat", "is", null)
            .not("pickup_lng", "is", null)
            .order("created_at", { ascending: false })
            .limit(100);
          if (error) return { error: error.message };
          const scored = (rows ?? [])
            .map((r) => ({
              ...r,
              distance_km: Math.round(
                haversineKm(
                  { lat: Number(loc.latitude), lng: Number(loc.longitude) },
                  { lat: Number(r.pickup_lat), lng: Number(r.pickup_lng) }
                ) * 10
              ) / 10,
            }))
            .sort((a, b) => a.distance_km - b.distance_km)
            .slice(0, limit ?? 5);
          return { origin: { lat: loc.latitude, lng: loc.longitude }, requests: scored };
        },
      }),

      list_nearby_carriers: tool({
        description:
          "Belirli bir alım noktasına en yakın, konum paylaşan taşıyıcıları listeler. Müşteri için kullanılır. load_request_id verilirse o ilanın alım noktası kullanılır.",
        inputSchema: z.object({
          load_request_id: z.string().uuid().optional(),
          limit: z.number().int().min(1).max(20).optional(),
        }),
        execute: async ({ load_request_id, limit }) => {
          let origin: { lat: number; lng: number } | null = null;
          if (load_request_id) {
            const { data: lr } = await supabase
              .from("load_requests")
              .select("pickup_lat,pickup_lng,pickup_address")
              .eq("id", load_request_id)
              .maybeSingle();
            if (lr?.pickup_lat && lr.pickup_lng)
              origin = { lat: Number(lr.pickup_lat), lng: Number(lr.pickup_lng) };
          }
          if (!origin) {
            const { data: last } = await supabase
              .from("load_requests")
              .select("pickup_lat,pickup_lng")
              .eq("customer_id", userId)
              .not("pickup_lat", "is", null)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            if (last?.pickup_lat && last.pickup_lng)
              origin = { lat: Number(last.pickup_lat), lng: Number(last.pickup_lng) };
          }
          if (!origin)
            return { error: "Referans alım noktası yok. Önce koordinatlı bir ilan oluşturun." };

          const { data: locs, error } = await supabase
            .from("live_locations")
            .select("carrier_id,latitude,longitude,updated_at,speed_kmh");
          if (error) return { error: error.message };
          const fresh = (locs ?? []).filter(
            (l) => (Date.now() - new Date(l.updated_at).getTime()) / 1000 < 3600
          );
          const scored = fresh
            .map((l) => ({
              carrier_id: l.carrier_id,
              distance_km:
                Math.round(
                  haversineKm(origin!, { lat: Number(l.latitude), lng: Number(l.longitude) }) * 10
                ) / 10,
              updated_at: l.updated_at,
            }))
            .sort((a, b) => a.distance_km - b.distance_km)
            .slice(0, limit ?? 5);
          const ids = scored.map((s) => s.carrier_id);
          const { data: profs } = ids.length
            ? await supabase.from("profiles").select("id,full_name").in("id", ids)
            : { data: [] as { id: string; full_name: string | null }[] };
          const names: Record<string, string> = {};
          (profs ?? []).forEach((p) => {
            names[p.id] = p.full_name ?? "Taşıyıcı";
          });
          return {
            origin,
            carriers: scored.map((s) => ({ ...s, name: names[s.carrier_id] ?? "Taşıyıcı" })),
          };
        },
      }),

      suggest_vehicles_for_load: tool({
        description:
          "Yük ağırlığı ve boyutlarına göre uygun taşıyıcı araçlarını (kapasitesi yeterli olanları) listeler.",
        inputSchema: z.object({
          weight_kg: z.number().positive().optional(),
          length_cm: z.number().positive().optional(),
          width_cm: z.number().positive().optional(),
          height_cm: z.number().positive().optional(),
          limit: z.number().int().min(1).max(20).optional(),
        }),
        execute: async ({ weight_kg, length_cm, width_cm, height_cm, limit }) => {
          const { data: vehicles, error } = await supabase
            .from("vehicles")
            .select("id,carrier_id,plate,brand_model,load_capacity_kg,load_length_cm,load_width_cm,load_height_cm");
          if (error) return { error: error.message };
          const fit = (vehicles ?? []).filter((v) => {
            if (weight_kg && v.load_capacity_kg != null && Number(v.load_capacity_kg) < weight_kg)
              return false;
            if (length_cm && v.load_length_cm != null && Number(v.load_length_cm) < length_cm)
              return false;
            if (width_cm && v.load_width_cm != null && Number(v.load_width_cm) < width_cm) return false;
            if (height_cm && v.load_height_cm != null && Number(v.load_height_cm) < height_cm)
              return false;
            return true;
          });
          const carrierIds = Array.from(new Set(fit.map((v) => v.carrier_id)));
          const { data: profs } = carrierIds.length
            ? await supabase.from("profiles").select("id,full_name").in("id", carrierIds)
            : { data: [] as { id: string; full_name: string | null }[] };
          const names: Record<string, string> = {};
          (profs ?? []).forEach((p) => {
            names[p.id] = p.full_name ?? "Taşıyıcı";
          });
          return {
            matches: fit.slice(0, limit ?? 8).map((v) => ({
              ...v,
              carrier_name: names[v.carrier_id] ?? "Taşıyıcı",
            })),
            total: fit.length,
          };
        },
      }),

      calculate_route: tool({
        description:
          "İki nokta arasında (verilen adreslerin koordinatları varsa) yaklaşık kuş uçuşu mesafe ve 60 km/sa varsayımıyla süre tahmini üretir. Rota hesaplama önerisi için kullanılır.",
        inputSchema: z.object({
          load_request_id: z.string().uuid().describe("İlan (load_request) ID"),
        }),
        execute: async ({ load_request_id }) => {
          const { data: lr } = await supabase
            .from("load_requests")
            .select("pickup_lat,pickup_lng,delivery_lat,delivery_lng,pickup_address,delivery_address")
            .eq("id", load_request_id)
            .maybeSingle();
          if (!lr) return { error: "İlan bulunamadı" };
          if (
            lr.pickup_lat == null ||
            lr.pickup_lng == null ||
            lr.delivery_lat == null ||
            lr.delivery_lng == null
          )
            return { error: "Alım veya teslimat koordinatı yok" };
          const km =
            Math.round(
              haversineKm(
                { lat: Number(lr.pickup_lat), lng: Number(lr.pickup_lng) },
                { lat: Number(lr.delivery_lat), lng: Number(lr.delivery_lng) }
              ) * 10
            ) / 10;
          const hours = km / 60;
          return {
            distance_km: km,
            eta_hours: Math.round(hours * 10) / 10,
            pickup_address: lr.pickup_address,
            delivery_address: lr.delivery_address,
          };
        },
      }),
    };

    const systemPrompt = `Sen ulax lojistik platformunun Türkçe konuşan yardımcı asistanısın.
Kullanıcı rolü: ${role === "musteri" ? "MÜŞTERİ (yük sahibi)" : "TAŞIYICI"}.

Görevin: proaktif olarak yararlı öneriler sun, gerekirse araçları çağırarak veri getir, sonucu KISA ve net biçimde özetle.
- Cevaplarını Türkçe ver.
- Uygun aksiyonları Markdown link biçiminde ver: [Metin](/yol). Örnek yollar:
  - Yeni ilan: /yeni-ilan
  - İlanlarım: /ilanlarim
  - Talepler (taşıyıcı): /talepler
  - Bir ilan detayı: /talepler/{id}
  - Sözleşmeler: /sozlesmeler
  - Konum paylaşımı: /konum
${
  role === "musteri"
    ? "- Müşteriye şu tarz öneriler sun: önceki talebini tekrar edelim mi, alım noktasına yakın taşıyıcıları göstereyim mi, yük boyutlarına uygun aracı listeleyeyim mi."
    : "- Taşıyıcıya şu tarz öneriler sun: konumuna en yakın açık talepleri listeleyeyim mi, mevcut işinin rotasını hesaplayayım mı."
}
- Araç sonuçlarını 3-5 madde ile özetle; teker teker uzun listeleme yapma.
- Bir işlem (ilan oluşturma vb.) için kullanıcı onayı gerektiren adımlarda önce özetle, sonra Markdown link ile ilgili sayfaya yönlendir. Kendi başına yazma/silme işlemi yapma.`;

    const messages: ModelMessage[] = [
      { role: "system", content: systemPrompt },
      ...data.messages.map((m) => ({ role: m.role, content: m.content })),
    ];

    const gateway = createLovableAiGatewayProvider(apiKey);
    try {
      const result = await generateText({
        model: gateway("google/gemini-3-flash-preview"),
        messages,
        tools,
        stopWhen: stepCountIs(50),
      });
      return { text: result.text };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("429")) throw new Error("Çok fazla istek. Bir dakika sonra tekrar deneyin.");
      if (msg.includes("402")) throw new Error("AI kredisi tükendi. Workspace ayarlarından kredi ekleyin.");
      throw err;
    }
  });
