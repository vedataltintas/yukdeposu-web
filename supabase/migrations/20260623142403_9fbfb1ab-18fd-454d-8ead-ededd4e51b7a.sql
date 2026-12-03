
-- Carriers manage their own vehicles
CREATE POLICY "Carriers manage own vehicles"
  ON public.vehicles FOR ALL
  USING (auth.uid() = carrier_id)
  WITH CHECK (auth.uid() = carrier_id);

-- Carriers manage their own drivers
CREATE POLICY "Carriers manage own drivers"
  ON public.drivers FOR ALL
  USING (auth.uid() = carrier_id)
  WITH CHECK (auth.uid() = carrier_id);

-- Assignments table: vehicle + driver assigned to a load request (task)
CREATE TABLE public.assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.load_requests(id) ON DELETE CASCADE,
  carrier_id uuid NOT NULL,
  vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  driver_id uuid REFERENCES public.drivers(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (request_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.assignments TO authenticated;
GRANT ALL ON public.assignments TO service_role;

ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Carriers manage own assignments"
  ON public.assignments FOR ALL
  USING (auth.uid() = carrier_id)
  WITH CHECK (auth.uid() = carrier_id);

CREATE POLICY "Customers read assignments on their requests"
  ON public.assignments FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.load_requests lr WHERE lr.id = assignments.request_id AND lr.customer_id = auth.uid()));

CREATE POLICY "Admins manage all assignments"
  ON public.assignments FOR ALL
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER update_assignments_updated_at
  BEFORE UPDATE ON public.assignments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER PUBLICATION supabase_realtime ADD TABLE public.assignments;
ALTER TABLE public.assignments REPLICA IDENTITY FULL;
