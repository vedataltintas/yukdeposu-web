import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

const InputSchema = z
  .object({
    full_name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(255).optional().or(z.literal("")),
    phone: z.string().trim().max(30).optional().or(z.literal("")),
    message: z.string().trim().max(1000).optional().or(z.literal("")),
    // honeypot: must be empty
    website: z.string().max(0).optional().or(z.literal("")),
    // client-side timing (ms since form mount); < 2000ms => likely bot
    elapsed_ms: z.number().int().nonnegative().optional(),
    source: z.string().max(100).optional(),
  })
  .refine((d) => (d.email && d.email.length > 0) || (d.phone && d.phone.length > 0), {
    message: "E-posta veya telefon zorunludur",
    path: ["email"],
  });

function detectSpam(input: z.infer<typeof InputSchema>): { spam: boolean; reason?: string } {
  if (input.website && input.website.length > 0) return { spam: true, reason: "honeypot" };
  if (typeof input.elapsed_ms === "number" && input.elapsed_ms < 1500)
    return { spam: true, reason: "too_fast" };
  const text = `${input.full_name} ${input.message ?? ""}`.toLowerCase();
  // Basic Cyrillic / mass-URL / crypto spam heuristics
  const urlCount = (text.match(/https?:\/\//g) ?? []).length;
  if (urlCount >= 2) return { spam: true, reason: "multiple_urls" };
  if (/[\u0400-\u04FF]/.test(text)) return { spam: true, reason: "cyrillic" };
  if (/\b(seo|casino|bitcoin|forex|crypto|loan|viagra)\b/i.test(text))
    return { spam: true, reason: "spam_keywords" };
  return { spam: false };
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sendAdminEmail(payload: {
  full_name: string;
  email: string | null;
  phone: string | null;
  message: string | null;
  status: string;
}) {
  const LOVABLE_API_KEY = process.env.LOVABLE_API_KEY;
  const BREVO_API_KEY = process.env.BREVO_API_KEY;
  const ADMIN_EMAIL = process.env.ADMIN_APPROVAL_EMAIL;
  if (!LOVABLE_API_KEY || !BREVO_API_KEY || !ADMIN_EMAIL) {
    console.warn("[lead-email] Missing Brevo/admin config, skipping notification");
    return { sent: false, reason: "not_configured" };
  }
  try {
    const res = await fetch("https://connector-gateway.lovable.dev/brevo/smtp/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "X-Connection-Api-Key": BREVO_API_KEY,
      },
      body: JSON.stringify({
        sender: { name: "ulax", email: ADMIN_EMAIL },
        to: [{ email: ADMIN_EMAIL }],
        subject: `Yeni iletişim talebi: ${payload.full_name}`,
        htmlContent: `
          <h2>Yeni İletişim Talebi (${payload.status === "spam" ? "SPAM" : "Yeni"})</h2>
          <p><strong>Ad Soyad:</strong> ${escapeHtml(payload.full_name)}</p>
          <p><strong>E-posta:</strong> ${escapeHtml(payload.email ?? "-")}</p>
          <p><strong>Telefon:</strong> ${escapeHtml(payload.phone ?? "-")}</p>
          <p><strong>Mesaj:</strong><br/>${escapeHtml(payload.message ?? "-").replace(/\n/g, "<br/>")}</p>
          <hr/>
          <p style="color:#666;font-size:12px">Bu bildirim ulax admin paneli üzerinden gönderilmiştir.</p>
        `,
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      console.error(`[lead-email] Brevo error ${res.status}: ${body}`);
      return { sent: false, reason: `brevo_${res.status}` };
    }
    return { sent: true };
  } catch (e) {
    console.error("[lead-email] send failed", e);
    return { sent: false, reason: "exception" };
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export const submitLead = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => InputSchema.parse(raw))
  .handler(async ({ data }) => {
    const request = getRequest();
    const ipRaw =
      request?.headers.get("cf-connecting-ip") ??
      request?.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request?.headers.get("x-real-ip") ??
      "unknown";
    const userAgent = request?.headers.get("user-agent")?.slice(0, 500) ?? null;
    const ip_hash = await sha256Hex(`ulax:${ipRaw}`);

    const spam = detectSpam(data);
    const status = spam.spam ? "spam" : "new";

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Rate limit: max 3 non-spam submissions per IP per 5 minutes
    if (!spam.spam) {
      const since = new Date(Date.now() - 5 * 60_000).toISOString();
      const { count } = await supabaseAdmin
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("ip_hash", ip_hash)
        .gte("created_at", since);
      if ((count ?? 0) >= 3) {
        throw new Error("Çok fazla gönderim yaptınız. Lütfen birkaç dakika sonra tekrar deneyin.");
      }
    }

    const insertPayload = {
      full_name: data.full_name,
      email: data.email && data.email.length > 0 ? data.email : null,
      phone: data.phone && data.phone.length > 0 ? data.phone : null,
      message: data.message && data.message.length > 0 ? data.message : null,
      source: data.source ?? "landing",
      status,
      ip_hash,
      user_agent: userAgent,
    };

    const { data: inserted, error } = await supabaseAdmin
      .from("leads")
      .insert(insertPayload)
      .select("id, status")
      .single();
    if (error) throw new Error(error.message);

    // Fire-and-forget notification only for real leads
    if (!spam.spam) {
      await sendAdminEmail({
        full_name: insertPayload.full_name,
        email: insertPayload.email,
        phone: insertPayload.phone,
        message: insertPayload.message,
        status: insertPayload.status,
      });
    }

    return { ok: true, id: inserted.id, status: inserted.status };
  });
