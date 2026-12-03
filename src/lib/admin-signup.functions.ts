import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const requestSchema = z.object({
  email: z.string().trim().email().max(255),
});

const verifySchema = z.object({
  email: z.string().trim().email().max(255),
  code: z.string().trim().regex(/^\d{6}$/, "Kod 6 rakam olmalı"),
});

// SHA-256 hex hash (Web Crypto, edge-safe)
async function sha256(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Generate a 6-digit code, store its hash, and email it to the configured
 * manager (ADMIN_APPROVAL_EMAIL). The applicant's email is recorded so that
 * the same email must later present the matching code to complete admin signup.
 */
export const requestAdminSignupCode = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => requestSchema.parse(data))
  .handler(async ({ data }) => {
    const managerEmail = process.env.ADMIN_APPROVAL_EMAIL;
    if (!managerEmail) {
      throw new Error("Müdür e-posta adresi yapılandırılmamış");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Rate-limit: max 5 active (unconsumed, unexpired) codes per applicant in last hour
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count } = await supabaseAdmin
      .from("admin_signup_codes")
      .select("id", { count: "exact", head: true })
      .eq("email", data.email.toLowerCase())
      .gte("created_at", since);
    if ((count ?? 0) >= 5) {
      throw new Error("Çok fazla istek. Lütfen 1 saat sonra tekrar deneyin.");
    }

    const code = String(Math.floor(100000 + Math.random() * 900000));
    const code_hash = await sha256(code);
    const expires_at = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    const { error: insertErr } = await supabaseAdmin.from("admin_signup_codes").insert({
      email: data.email.toLowerCase(),
      code_hash,
      expires_at,
    });
    if (insertErr) throw new Error(insertErr.message);

    // Send the code via the project's transactional email pipeline.
    // The pipeline (template: "admin-approval-code") is set up after the
    // email domain is verified. Until then we log to the server console
    // so the developer can manually relay the code.
    try {
      const origin = process.env.LOVABLE_APP_URL || "";
      if (origin) {
        await fetch(`${origin}/lovable/email/transactional/send`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            templateName: "admin-approval-code",
            recipientEmail: managerEmail,
            idempotencyKey: `admin-code-${data.email}-${Date.now()}`,
            templateData: { applicantEmail: data.email, code },
          }),
        }).catch(() => undefined);
      }
    } catch {
      // swallow: code is still stored; manager can reset later
    }

    // Server-side log (visible in function logs) until email is wired
    console.info(`[admin-signup] code for ${data.email} -> manager ${managerEmail}: ${code}`);

    return { ok: true as const };
  });

/**
 * Verify the 6-digit code for the given applicant email. Marks the code as
 * consumed on success. Returns a short-lived token (the code's id) that the
 * client passes through to the actual auth.signUp call (kept simple: a flag).
 */
export const verifyAdminSignupCode = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => verifySchema.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const code_hash = await sha256(data.code);

    const { data: row, error } = await supabaseAdmin
      .from("admin_signup_codes")
      .select("id, expires_at, consumed_at, attempts")
      .eq("email", data.email.toLowerCase())
      .eq("code_hash", code_hash)
      .is("consumed_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!row) {
      return { ok: false as const, reason: "invalid" as const };
    }
    if (new Date(row.expires_at).getTime() < Date.now()) {
      return { ok: false as const, reason: "expired" as const };
    }

    await supabaseAdmin
      .from("admin_signup_codes")
      .update({ consumed_at: new Date().toISOString() })
      .eq("id", row.id);

    return { ok: true as const, token: row.id };
  });
