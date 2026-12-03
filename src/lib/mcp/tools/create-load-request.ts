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
  name: "create_load_request",
  title: "Create load request",
  description:
    "Create a new load request (ilan) for the signed-in customer. RLS enforces ownership.",
  inputSchema: {
    title: z.string().trim().min(1),
    pickup_address: z.string().trim().min(1),
    delivery_address: z.string().trim().min(1),
    vehicle_type: z.string().trim().min(1).describe("e.g. kamyon, tir, kamyonet"),
    weight_kg: z.number().positive().optional(),
    description: z.string().optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    if (!ctx.isAuthenticated())
      return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    const sb = supabaseForUser(ctx);
    const { data, error } = await sb
      .from("load_requests")
      .insert({ ...input, customer_id: ctx.getUserId() })
      .select()
      .single();
    if (error)
      return { content: [{ type: "text", text: error.message }], isError: true };
    return {
      content: [{ type: "text", text: `Created load request ${data.id}` }],
      structuredContent: { request: data },
    };
  },
});
