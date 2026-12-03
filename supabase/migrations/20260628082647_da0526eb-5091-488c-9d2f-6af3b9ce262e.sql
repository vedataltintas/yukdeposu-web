
-- 1) Custom departments table
CREATE TABLE public.custom_departments (
  key text PRIMARY KEY,
  label text NOT NULL,
  sections text[] NOT NULL DEFAULT ARRAY['overview']::text[],
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.custom_departments TO anon, authenticated;
GRANT INSERT ON public.custom_departments TO anon, authenticated;
GRANT UPDATE, DELETE ON public.custom_departments TO authenticated;
GRANT ALL ON public.custom_departments TO service_role;

ALTER TABLE public.custom_departments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Custom departments are public to read"
  ON public.custom_departments FOR SELECT
  USING (true);

-- Anyone (anon or authenticated) can register a new department definition during signup flow.
-- Payload contains no PII; key/label/sections only.
CREATE POLICY "Anyone can add a department definition"
  ON public.custom_departments FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Admins can update custom departments"
  ON public.custom_departments FOR UPDATE
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can delete custom departments"
  ON public.custom_departments FOR DELETE
  USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER trg_custom_departments_updated_at
  BEFORE UPDATE ON public.custom_departments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2) Security finding fix: load_requests SELECT policy
DROP POLICY IF EXISTS "Authenticated users can view all load requests" ON public.load_requests;

CREATE POLICY "Customers can view own load requests"
  ON public.load_requests FOR SELECT
  USING (auth.uid() = customer_id);

CREATE POLICY "Carriers can view open or related load requests"
  ON public.load_requests FOR SELECT
  USING (
    public.has_role(auth.uid(), 'tasiyici')
    AND (
      status = 'open'
      OR assigned_carrier_id = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.offers o
        WHERE o.request_id = load_requests.id AND o.carrier_id = auth.uid()
      )
    )
  );

-- 3) Security finding fix: carrier column-level write guard
CREATE OR REPLACE FUNCTION public.guard_load_request_carrier_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only constrain when actor is the assigned carrier and NOT the customer/admin
  IF auth.uid() IS NOT NULL
     AND auth.uid() = OLD.assigned_carrier_id
     AND auth.uid() <> COALESCE(OLD.customer_id, '00000000-0000-0000-0000-000000000000'::uuid)
     AND NOT public.has_role(auth.uid(), 'admin') THEN

    IF NEW.customer_id IS DISTINCT FROM OLD.customer_id
       OR NEW.assigned_carrier_id IS DISTINCT FROM OLD.assigned_carrier_id
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.description IS DISTINCT FROM OLD.description
       OR NEW.weight_kg IS DISTINCT FROM OLD.weight_kg
       OR NEW.width_cm IS DISTINCT FROM OLD.width_cm
       OR NEW.height_cm IS DISTINCT FROM OLD.height_cm
       OR NEW.length_cm IS DISTINCT FROM OLD.length_cm
       OR NEW.vehicle_type IS DISTINCT FROM OLD.vehicle_type
       OR NEW.pickup_address IS DISTINCT FROM OLD.pickup_address
       OR NEW.pickup_lat IS DISTINCT FROM OLD.pickup_lat
       OR NEW.pickup_lng IS DISTINCT FROM OLD.pickup_lng
       OR NEW.delivery_address IS DISTINCT FROM OLD.delivery_address
       OR NEW.delivery_lat IS DISTINCT FROM OLD.delivery_lat
       OR NEW.delivery_lng IS DISTINCT FROM OLD.delivery_lng THEN
      RAISE EXCEPTION 'Taşıyıcı yalnızca ilan durumunu güncelleyebilir';
    END IF;

    IF NEW.status NOT IN ('assigned','in_transit','completed') THEN
      RAISE EXCEPTION 'Taşıyıcı bu durum değerini ayarlayamaz: %', NEW.status;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_load_requests_carrier_guard ON public.load_requests;
CREATE TRIGGER trg_load_requests_carrier_guard
  BEFORE UPDATE ON public.load_requests
  FOR EACH ROW EXECUTE FUNCTION public.guard_load_request_carrier_update();

-- 4) Seed built-in departments so dropdown reflects them too (idempotent)
INSERT INTO public.custom_departments (key, label, sections) VALUES
  ('mudur', 'Müdür', ARRAY['overview','carriers','customers','invoices','ledger','audit','livemap']),
  ('yazilim', 'Yazılım', ARRAY['overview','carriers','customers','invoices','ledger','audit','livemap']),
  ('muhasebe', 'Muhasebe', ARRAY['invoices','ledger']),
  ('pazarlama', 'Pazarlama', ARRAY['overview','customers','carriers','livemap']),
  ('satis', 'Satış', ARRAY['overview','customers','carriers','livemap'])
ON CONFLICT (key) DO NOTHING;
