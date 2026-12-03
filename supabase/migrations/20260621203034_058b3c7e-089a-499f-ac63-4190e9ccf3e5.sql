
-- Profiles: department for admin sub-role
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS department text;

-- Invoices table
CREATE TABLE IF NOT EXISTS public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid REFERENCES public.load_requests(id) ON DELETE SET NULL,
  carrier_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('auto','manual')),
  notes text,
  issued_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS invoices_auto_per_request
  ON public.invoices(request_id) WHERE source = 'auto';
CREATE INDEX IF NOT EXISTS invoices_carrier_idx ON public.invoices(carrier_id);
CREATE INDEX IF NOT EXISTS invoices_customer_idx ON public.invoices(customer_id);
CREATE INDEX IF NOT EXISTS invoices_issued_idx ON public.invoices(issued_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoices TO authenticated;
GRANT ALL ON public.invoices TO service_role;

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage invoices" ON public.invoices
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Carrier reads own invoices" ON public.invoices
  FOR SELECT TO authenticated USING (carrier_id = auth.uid());

CREATE POLICY "Customer reads own invoices" ON public.invoices
  FOR SELECT TO authenticated USING (customer_id = auth.uid());

-- Admin ledger
CREATE TABLE IF NOT EXISTS public.admin_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid REFERENCES public.load_requests(id) ON DELETE SET NULL,
  invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  carrier_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  amount numeric(12,2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS admin_ledger_unique_request ON public.admin_ledger(request_id);
CREATE INDEX IF NOT EXISTS admin_ledger_created_idx ON public.admin_ledger(created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_ledger TO authenticated;
GRANT ALL ON public.admin_ledger TO service_role;

ALTER TABLE public.admin_ledger ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage ledger" ON public.admin_ledger
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Trigger: on load_requests.status -> completed, create auto invoice + 5% ledger
CREATE OR REPLACE FUNCTION public.on_request_completed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _price numeric;
  _carrier uuid;
  _invoice_id uuid;
BEGIN
  IF NEW.status = 'completed' AND (OLD.status IS DISTINCT FROM 'completed') THEN
    SELECT price, carrier_id INTO _price, _carrier
      FROM public.offers
     WHERE request_id = NEW.id AND status = 'accepted'
     ORDER BY updated_at DESC LIMIT 1;

    IF _price IS NULL THEN RETURN NEW; END IF;

    INSERT INTO public.invoices (request_id, carrier_id, customer_id, amount, source, notes)
    VALUES (NEW.id, _carrier, NEW.customer_id, _price, 'auto', 'Otomatik fatura - tamamlanan taşıma')
    ON CONFLICT (request_id) WHERE source='auto' DO NOTHING
    RETURNING id INTO _invoice_id;

    INSERT INTO public.admin_ledger (request_id, invoice_id, carrier_id, amount)
    VALUES (NEW.id, _invoice_id, _carrier, ROUND(_price * 0.05, 2))
    ON CONFLICT (request_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_on_request_completed ON public.load_requests;
CREATE TRIGGER trg_on_request_completed
AFTER UPDATE OF status ON public.load_requests
FOR EACH ROW EXECUTE FUNCTION public.on_request_completed();

-- Update handle_new_user to support admin role + department
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _role public.app_role;
  _dept text;
BEGIN
  _dept := NULLIF(NEW.raw_user_meta_data->>'department','');
  INSERT INTO public.profiles (id, full_name, phone, department)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'phone', ''),
    _dept
  );
  _role := COALESCE(NULLIF(NEW.raw_user_meta_data->>'role','')::public.app_role, 'musteri'::public.app_role);
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, _role);
  RETURN NEW;
END;
$$;

-- Allow admins to read all profiles & user_roles for admin panel listings
CREATE POLICY "Admins read all profiles" ON public.profiles
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins read all user_roles" ON public.user_roles
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Admins can read all load_requests and offers (for ledger detail)
CREATE POLICY "Admins read all load_requests" ON public.load_requests
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins read all offers" ON public.offers
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
