import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function ensureAdmin(ctx: { supabase: any; userId: string }) {
  const { data, error } = await ctx.supabase.rpc("has_role", {
    _user_id: ctx.userId,
    _role: "admin",
  });
  if (error || !data) throw new Error("Forbidden");
}

export const adminListCarriers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabase } = context;
    const { data: roles } = await supabase
      .from("user_roles")
      .select("user_id")
      .eq("role", "tasiyici");
    const ids = (roles ?? []).map((r: any) => r.user_id);
    if (ids.length === 0) return [];
    const [{ data: profiles }, { data: invoices }, { data: requests }] = await Promise.all([
      supabase.from("profiles").select("id, full_name, phone, created_at").in("id", ids),
      supabase.from("invoices").select("carrier_id, amount").in("carrier_id", ids),
      supabase
        .from("load_requests")
        .select("assigned_carrier_id, status")
        .in("assigned_carrier_id", ids),
    ]);
    return (profiles ?? []).map((p: any) => {
      const inv = (invoices ?? []).filter((i: any) => i.carrier_id === p.id);
      const reqs = (requests ?? []).filter(
        (r: any) => r.assigned_carrier_id === p.id && r.status === "completed"
      );
      return {
        id: p.id,
        full_name: p.full_name,
        phone: p.phone,
        created_at: p.created_at,
        shipments: reqs.length,
        invoice_count: inv.length,
        total_amount: inv.reduce((s: number, i: any) => s + Number(i.amount), 0),
      };
    });
  });

export const adminGetCarrierStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { carrierId: string }) =>
    z.object({ carrierId: z.string().uuid() }).parse(d)
  )
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { supabase } = context;
    const [{ data: profile }, { data: invoices }] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, full_name, phone, created_at, company_name, tax_no, tax_office, address")
        .eq("id", data.carrierId)
        .maybeSingle(),
      supabase
        .from("invoices")
        .select("id, amount, source, notes, issued_at, request_id")
        .eq("carrier_id", data.carrierId)
        .order("issued_at", { ascending: false }),
    ]);
    const monthly: Record<string, { count: number; total: number }> = {};
    const yearly: Record<string, { count: number; total: number }> = {};
    for (const inv of invoices ?? []) {
      const d = new Date(inv.issued_at);
      const y = String(d.getUTCFullYear());
      const m = `${y}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      monthly[m] ??= { count: 0, total: 0 };
      yearly[y] ??= { count: 0, total: 0 };
      monthly[m].count += 1;
      monthly[m].total += Number(inv.amount);
      yearly[y].count += 1;
      yearly[y].total += Number(inv.amount);
    }
    return {
      profile,
      invoices: invoices ?? [],
      monthly: Object.entries(monthly)
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([k, v]) => ({ period: k, ...v })),
      yearly: Object.entries(yearly)
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([k, v]) => ({ period: k, ...v })),
      grand_total: (invoices ?? []).reduce((s, i: any) => s + Number(i.amount), 0),
    };
  });

export const adminListCustomers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabase } = context;
    const { data: roles } = await supabase
      .from("user_roles")
      .select("user_id")
      .eq("role", "musteri");
    const ids = (roles ?? []).map((r: any) => r.user_id);
    if (ids.length === 0) return [];
    const [{ data: profiles }, { data: requests }, { data: invoices }] = await Promise.all([
      supabase.from("profiles").select("id, full_name, phone, created_at").in("id", ids),
      supabase.from("load_requests").select("customer_id, status").in("customer_id", ids),
      supabase.from("invoices").select("customer_id, amount").in("customer_id", ids),
    ]);
    return (profiles ?? []).map((p: any) => {
      const reqs = (requests ?? []).filter((r: any) => r.customer_id === p.id);
      const completed = reqs.filter((r: any) => r.status === "completed").length;
      const spend = (invoices ?? [])
        .filter((i: any) => i.customer_id === p.id)
        .reduce((s: number, i: any) => s + Number(i.amount), 0);
      return {
        id: p.id,
        full_name: p.full_name,
        phone: p.phone,
        created_at: p.created_at,
        requests: reqs.length,
        completed,
        total_spend: spend,
      };
    });
  });

export const adminListInvoices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabase } = context;
    const { data: invoices } = await supabase
      .from("invoices")
      .select("*")
      .order("issued_at", { ascending: false });
    const carrierIds = [...new Set((invoices ?? []).map((i: any) => i.carrier_id).filter(Boolean))];
    const customerIds = [...new Set((invoices ?? []).map((i: any) => i.customer_id).filter(Boolean))];
    const allIds = [...new Set([...carrierIds, ...customerIds])] as string[];
    const { data: profiles } = allIds.length
      ? await supabase.from("profiles").select("id, full_name").in("id", allIds)
      : { data: [] as any[] };
    const map = new Map((profiles ?? []).map((p: any) => [p.id, p.full_name]));
    return (invoices ?? []).map((i: any) => ({
      ...i,
      carrier_name: map.get(i.carrier_id) ?? null,
      customer_name: map.get(i.customer_id) ?? null,
    }));
  });

export const adminCreateInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { requestId?: string; carrierId?: string; customerId?: string; amount: number; notes?: string }) =>
    z.object({
      requestId: z.string().uuid().optional(),
      carrierId: z.string().uuid().optional(),
      customerId: z.string().uuid().optional(),
      amount: z.number().positive(),
      notes: z.string().max(500).optional(),
    }).parse(d)
  )
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    let carrierId = data.carrierId ?? null;
    let customerId = data.customerId ?? null;
    if (data.requestId && (!carrierId || !customerId)) {
      const { data: req } = await context.supabase
        .from("load_requests")
        .select("assigned_carrier_id, customer_id")
        .eq("id", data.requestId)
        .maybeSingle();
      carrierId ??= req?.assigned_carrier_id ?? null;
      customerId ??= req?.customer_id ?? null;
    }
    const { error } = await context.supabase.from("invoices").insert({
      request_id: data.requestId ?? null,
      carrier_id: carrierId,
      customer_id: customerId,
      amount: data.amount,
      source: "manual",
      notes: data.notes ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminListLedger = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data: rows } = await context.supabase
      .from("admin_ledger")
      .select("*")
      .order("created_at", { ascending: false });
    const ids = [...new Set((rows ?? []).map((r: any) => r.carrier_id).filter(Boolean))] as string[];
    const { data: profiles } = ids.length
      ? await context.supabase.from("profiles").select("id, full_name").in("id", ids)
      : { data: [] as any[] };
    const map = new Map((profiles ?? []).map((p: any) => [p.id, p.full_name]));
    const monthly: Record<string, number> = {};
    const yearly: Record<string, number> = {};
    let total = 0;
    for (const r of rows ?? []) {
      const d = new Date(r.created_at);
      const y = String(d.getUTCFullYear());
      const m = `${y}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      monthly[m] = (monthly[m] ?? 0) + Number(r.amount);
      yearly[y] = (yearly[y] ?? 0) + Number(r.amount);
      total += Number(r.amount);
    }
    return {
      rows: (rows ?? []).map((r: any) => ({ ...r, carrier_name: map.get(r.carrier_id) ?? null })),
      monthly: Object.entries(monthly).sort((a, b) => b[0].localeCompare(a[0])),
      yearly: Object.entries(yearly).sort((a, b) => b[0].localeCompare(a[0])),
      total,
    };
  });

export const adminOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabase } = context;
    const [{ count: carriers }, { count: customers }, { count: openReq }, { data: ledger }, { data: invoices }] =
      await Promise.all([
        supabase.from("user_roles").select("*", { count: "exact", head: true }).eq("role", "tasiyici"),
        supabase.from("user_roles").select("*", { count: "exact", head: true }).eq("role", "musteri"),
        supabase.from("load_requests").select("*", { count: "exact", head: true }).eq("status", "open"),
        supabase.from("admin_ledger").select("amount, created_at"),
        supabase.from("invoices").select("amount, issued_at"),
      ]);
    const now = new Date();
    const ym = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
    const yr = String(now.getUTCFullYear());
    const sumIn = (arr: any[], field: string, key: string) =>
      arr.reduce((s, r) => {
        const d = new Date(r[field]);
        const v = key.length === 4 ? String(d.getUTCFullYear()) : `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
        return v === key ? s + Number(r.amount) : s;
      }, 0);
    return {
      carriers: carriers ?? 0,
      customers: customers ?? 0,
      open_requests: openReq ?? 0,
      revenue_month: sumIn(invoices ?? [], "issued_at", ym),
      revenue_year: sumIn(invoices ?? [], "issued_at", yr),
      cash_total: (ledger ?? []).reduce((s: number, r: any) => s + Number(r.amount), 0),
      cash_month: sumIn(ledger ?? [], "created_at", ym),
    };
  });

export const adminListRoleAudit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabase } = context;
    const { data: logs, error } = await supabase
      .from("role_audit_log")
      .select("id, user_id, action, role, changed_by, changed_at")
      .order("changed_at", { ascending: false })
      .limit(500);
    if (error) throw error;
    const ids = Array.from(
      new Set(
        (logs ?? [])
          .flatMap((l: any) => [l.user_id, l.changed_by])
          .filter((x: any) => !!x)
      )
    );
    const { data: profiles } = ids.length
      ? await supabase.from("profiles").select("id, full_name").in("id", ids)
      : { data: [] as any[] };
    const nameOf = (id: string | null) =>
      (profiles ?? []).find((p: any) => p.id === id)?.full_name ?? null;
    return (logs ?? []).map((l: any) => ({
      ...l,
      user_name: nameOf(l.user_id),
      changed_by_name: nameOf(l.changed_by),
    }));
  });

export const adminUpdateCarrierInfo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: {
    carrierId: string;
    company_name?: string | null;
    tax_no?: string | null;
    tax_office?: string | null;
    address?: string | null;
  }) =>
    z.object({
      carrierId: z.string().uuid(),
      company_name: z.string().max(200).nullable().optional(),
      tax_no: z.string().max(50).nullable().optional(),
      tax_office: z.string().max(200).nullable().optional(),
      address: z.string().max(1000).nullable().optional(),
    }).parse(d)
  )
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { error } = await context.supabase
      .from("profiles")
      .update({
        company_name: data.company_name ?? null,
        tax_no: data.tax_no ?? null,
        tax_office: data.tax_office ?? null,
        address: data.address ?? null,
      })
      .eq("id", data.carrierId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============= Vehicles =============

export const adminListVehicles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { carrierId: string }) =>
    z.object({ carrierId: z.string().uuid() }).parse(d)
  )
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { data: vehicles, error } = await context.supabase
      .from("vehicles")
      .select("*")
      .eq("carrier_id", data.carrierId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const ids = (vehicles ?? []).map((v: any) => v.id);
    const { data: drivers } = ids.length
      ? await context.supabase.from("drivers").select("*").in("vehicle_id", ids)
      : { data: [] as any[] };
    return (vehicles ?? []).map((v: any) => ({
      ...v,
      drivers: (drivers ?? []).filter((d: any) => d.vehicle_id === v.id),
    }));
  });

export const adminCreateVehicle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: {
    carrierId: string;
    plate: string;
    brand_model?: string | null;
    load_length_cm?: number | null;
    load_width_cm?: number | null;
    load_height_cm?: number | null;
    load_capacity_kg?: number | null;
  }) =>
    z.object({
      carrierId: z.string().uuid(),
      plate: z.string().trim().min(1).max(20),
      brand_model: z.string().max(120).nullable().optional(),
      load_length_cm: z.number().nonnegative().nullable().optional(),
      load_width_cm: z.number().nonnegative().nullable().optional(),
      load_height_cm: z.number().nonnegative().nullable().optional(),
      load_capacity_kg: z.number().nonnegative().nullable().optional(),
    }).parse(d)
  )
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { error } = await context.supabase.from("vehicles").insert({
      carrier_id: data.carrierId,
      plate: data.plate,
      brand_model: data.brand_model ?? null,
      load_length_cm: data.load_length_cm ?? null,
      load_width_cm: data.load_width_cm ?? null,
      load_height_cm: data.load_height_cm ?? null,
      load_capacity_kg: data.load_capacity_kg ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminDeleteVehicle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { vehicleId: string }) =>
    z.object({ vehicleId: z.string().uuid() }).parse(d)
  )
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { error } = await context.supabase
      .from("vehicles")
      .delete()
      .eq("id", data.vehicleId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============= Drivers =============

export const adminCreateDriver = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: {
    vehicleId: string;
    full_name: string;
    phone?: string | null;
    license_no?: string | null;
    license_image_url?: string | null;
  }) =>
    z.object({
      vehicleId: z.string().uuid(),
      full_name: z.string().trim().min(1).max(120),
      phone: z.string().max(40).nullable().optional(),
      license_no: z.string().max(60).nullable().optional(),
      license_image_url: z.string().max(500).nullable().optional(),
    }).parse(d)
  )
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { data: vehicle, error: vErr } = await context.supabase
      .from("vehicles")
      .select("id, carrier_id")
      .eq("id", data.vehicleId)
      .maybeSingle();
    if (vErr || !vehicle) throw new Error("Araç bulunamadı");
    const { error } = await context.supabase.from("drivers").insert({
      vehicle_id: vehicle.id,
      carrier_id: vehicle.carrier_id,
      full_name: data.full_name,
      phone: data.phone ?? null,
      license_no: data.license_no ?? null,
      license_image_url: data.license_image_url ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminDeleteDriver = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { driverId: string }) =>
    z.object({ driverId: z.string().uuid() }).parse(d)
  )
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { error } = await context.supabase
      .from("drivers")
      .delete()
      .eq("id", data.driverId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminGetDriverLicenseUrl = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { path: string }) =>
    z.object({ path: z.string().min(1).max(500) }).parse(d)
  )
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { data: signed, error } = await context.supabase.storage
      .from("driver-licenses")
      .createSignedUrl(data.path, 60 * 10);
    if (error) throw new Error(error.message);
    return { url: signed?.signedUrl ?? null };
  });
