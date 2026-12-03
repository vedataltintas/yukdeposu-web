import { createClient } from "@supabase/supabase-js";
import { defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";

function supabaseForUser(ctx: ToolContext) {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${ctx.getToken()}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export default defineTool({
  name: "get_load_request",
  title: "Get load request",
  description:
    "Fetch a single load request by ID with its offers. Access is enforced by row-level security.",
  inputSchema: {
    id: z.string().uuid().describe("Load request UUID."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ id }, ctx) => {
    if (!ctx.isAuthenticated())
      return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    const sb = supabaseForUser(ctx);
    const [{ data: request, error: reqErr }, { data: offers, error: offErr }] = await Promise.all([
      sb.from("load_requests").select("*").eq("id", id).maybeSingle(),
      sb.from("offers").select("id,carrier_id,price,status,note,created_at").eq("request_id", id),
    ]);
    if (reqErr || offErr)
      return {
        content: [{ type: "text", text: (reqErr ?? offErr)!.message }],
        isError: true,
      };
    if (!request)
      return { content: [{ type: "text", text: "Not found" }], isError: true };
    const payload = { request, offers: offers ?? [] };
    return {
      content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
      structuredContent: payload,
    };
  },
});
