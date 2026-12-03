import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/vapid-public-key")({
  server: {
    handlers: {
      GET: async () => {
        const key = process.env.VAPID_PUBLIC_KEY || "";
        return new Response(JSON.stringify({ publicKey: key }), {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
