import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const bodySchema = z.object({
  notification_id: z.string().uuid().optional(),
  user_id: z.string().uuid(),
  title: z.string().min(1),
  body: z.string().nullable().optional(),
  link: z.string().nullable().optional(),
  type: z.string().nullable().optional(),
});

export const Route = createFileRoute("/api/public/notification-push")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = request.headers.get("x-webhook-secret");
        if (!secret || secret !== process.env.PUSH_WEBHOOK_SECRET) {
          return new Response("Unauthorized", { status: 401 });
        }
        const raw = await request.text();
        let payload: z.infer<typeof bodySchema>;
        try {
          payload = bodySchema.parse(JSON.parse(raw));
        } catch (e) {
          return new Response("Bad request", { status: 400 });
        }

        const publicKey = process.env.VAPID_PUBLIC_KEY;
        const privateKey = process.env.VAPID_PRIVATE_KEY;
        const subject = process.env.VAPID_SUBJECT || "mailto:destek@ulax.com.tr";
        if (!publicKey || !privateKey) {
          return new Response("VAPID not configured", { status: 500 });
        }

        const [{ default: webpush }, { supabaseAdmin }] = await Promise.all([
          import("web-push"),
          import("@/integrations/supabase/client.server"),
        ]);
        webpush.setVapidDetails(subject, publicKey, privateKey);

        const { data: subs, error } = await supabaseAdmin
          .from("push_subscriptions")
          .select("id, endpoint, p256dh, auth")
          .eq("user_id", payload.user_id);
        if (error) {
          console.error("[push] fetch subs failed", error);
          return new Response("DB error", { status: 500 });
        }
        if (!subs || subs.length === 0) {
          return new Response(JSON.stringify({ sent: 0 }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        const messagePayload = JSON.stringify({
          title: payload.title,
          body: payload.body ?? "",
          link: payload.link ?? "/panel",
          type: payload.type ?? "generic",
        });

        let sent = 0;
        const staleIds: string[] = [];
        await Promise.allSettled(
          subs.map(async (s) => {
            try {
              await webpush.sendNotification(
                { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
                messagePayload,
                { TTL: 60 * 60 },
              );
              sent++;
            } catch (err: unknown) {
              const status = (err as { statusCode?: number })?.statusCode;
              if (status === 404 || status === 410) staleIds.push(s.id);
              else console.warn("[push] send failed", status, err);
            }
          }),
        );
        if (staleIds.length) {
          await supabaseAdmin.from("push_subscriptions").delete().in("id", staleIds);
        }
        return new Response(JSON.stringify({ sent, pruned: staleIds.length }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    },
  },
});
