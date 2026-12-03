import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type CarrierVehicle = {
  plate: string | null;
  brand_model: string | null;
  capacity_kg: number | null;
};

export type CarrierActiveJob = {
  request_id: string;
  title: string;
  pickup_address: string;
  delivery_address: string;
  status: string;
};

export type CarrierLocation = {
  carrier_id: string;
  full_name: string;
  company_name: string | null;
  phone: string | null;
  address: string | null;
  latitude: number;
  longitude: number;
  speed_kmh: number | null;
  heading: number | null;
  updated_at: string;
  vehicle: CarrierVehicle | null;
  active_job: CarrierActiveJob | null;
};

export const listCarrierLocations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CarrierLocation[]> => {
    const { data, error } = await context.supabase
      .from("live_locations")
      .select("carrier_id, latitude, longitude, speed_kmh, heading, updated_at");
    if (error) throw error;
    const ids = (data ?? []).map((l) => l.carrier_id);
    if (ids.length === 0) return [];

    const [profilesRes, vehiclesRes, jobsRes] = await Promise.all([
      context.supabase
        .from("profiles")
        .select("id, full_name, company_name, phone, address")
        .in("id", ids),
      context.supabase
        .from("vehicles")
        .select("carrier_id, plate, brand_model, load_capacity_kg")
        .in("carrier_id", ids),
      context.supabase
        .from("load_requests")
        .select("id, title, pickup_address, delivery_address, status, assigned_carrier_id")
        .in("assigned_carrier_id", ids)
        .in("status", ["assigned", "in_transit"]),
    ]);

    const profiles = (profilesRes.data ?? []) as Array<{
      id: string; full_name: string | null; company_name: string | null; phone: string | null; address: string | null;
    }>;
    const vehicles = (vehiclesRes.data ?? []) as Array<{
      carrier_id: string; plate: string | null; brand_model: string | null; load_capacity_kg: number | null;
    }>;
    const jobs = (jobsRes.data ?? []) as Array<{
      id: string; title: string; pickup_address: string; delivery_address: string; status: string; assigned_carrier_id: string | null;
    }>;

    const profileMap = new Map(profiles.map((p) => [p.id, p]));
    const vehicleMap = new Map<string, CarrierVehicle>();
    vehicles.forEach((v) => {
      if (!vehicleMap.has(v.carrier_id)) {
        vehicleMap.set(v.carrier_id, {
          plate: v.plate,
          brand_model: v.brand_model,
          capacity_kg: v.load_capacity_kg,
        });
      }
    });
    const jobMap = new Map<string, CarrierActiveJob>();
    jobs.forEach((j) => {
      if (j.assigned_carrier_id && !jobMap.has(j.assigned_carrier_id)) {
        jobMap.set(j.assigned_carrier_id, {
          request_id: j.id,
          title: j.title,
          pickup_address: j.pickup_address,
          delivery_address: j.delivery_address,
          status: j.status,
        });
      }
    });

    return (data ?? []).map((l) => {
      const p = profileMap.get(l.carrier_id);
      return {
        carrier_id: l.carrier_id,
        full_name: p?.full_name ?? "Taşıyıcı",
        company_name: p?.company_name ?? null,
        phone: p?.phone ?? null,
        address: p?.address ?? null,
        latitude: Number(l.latitude),
        longitude: Number(l.longitude),
        speed_kmh: l.speed_kmh,
        heading: l.heading,
        updated_at: l.updated_at,
        vehicle: vehicleMap.get(l.carrier_id) ?? null,
        active_job: jobMap.get(l.carrier_id) ?? null,
      };
    });
  });
