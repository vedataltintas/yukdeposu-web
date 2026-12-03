
-- =========================
-- ROL ENUM + USER_ROLES
-- =========================
CREATE TYPE public.app_role AS ENUM ('musteri', 'tasiyici', 'admin');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own roles"
ON public.user_roles FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

-- =========================
-- PROFILES
-- =========================
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text,
  phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Profiles are viewable by authenticated users"
ON public.profiles FOR SELECT TO authenticated USING (true);

CREATE POLICY "Users can update own profile"
ON public.profiles FOR UPDATE TO authenticated
USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
ON public.profiles FOR INSERT TO authenticated
WITH CHECK (auth.uid() = id);

-- updated_at trigger fn
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER update_profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- yeni kullanıcı tetikleyicisi (profil + rol)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _role public.app_role;
BEGIN
  INSERT INTO public.profiles (id, full_name, phone)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'phone', '')
  );

  _role := COALESCE(NULLIF(NEW.raw_user_meta_data->>'role','')::public.app_role, 'musteri'::public.app_role);
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, _role);

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- =========================
-- LOAD_REQUESTS
-- =========================
CREATE TYPE public.load_status AS ENUM ('open','assigned','in_transit','completed','cancelled');

CREATE TABLE public.load_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  assigned_carrier_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  weight_kg numeric,
  width_cm numeric,
  height_cm numeric,
  length_cm numeric,
  vehicle_type text NOT NULL,
  pickup_address text NOT NULL,
  pickup_lat numeric,
  pickup_lng numeric,
  delivery_address text NOT NULL,
  delivery_lat numeric,
  delivery_lng numeric,
  status public.load_status NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.load_requests TO authenticated;
GRANT ALL ON public.load_requests TO service_role;
ALTER TABLE public.load_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view all load requests"
ON public.load_requests FOR SELECT TO authenticated USING (true);

CREATE POLICY "Customers can create their own load requests"
ON public.load_requests FOR INSERT TO authenticated
WITH CHECK (auth.uid() = customer_id AND public.has_role(auth.uid(), 'musteri'));

CREATE POLICY "Customers can update their own load requests"
ON public.load_requests FOR UPDATE TO authenticated
USING (auth.uid() = customer_id)
WITH CHECK (auth.uid() = customer_id);

CREATE POLICY "Assigned carrier can update status"
ON public.load_requests FOR UPDATE TO authenticated
USING (auth.uid() = assigned_carrier_id)
WITH CHECK (auth.uid() = assigned_carrier_id);

CREATE POLICY "Customers can delete their own load requests"
ON public.load_requests FOR DELETE TO authenticated
USING (auth.uid() = customer_id);

CREATE TRIGGER update_load_requests_updated_at
BEFORE UPDATE ON public.load_requests
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_load_requests_status ON public.load_requests(status);
CREATE INDEX idx_load_requests_customer ON public.load_requests(customer_id);
CREATE INDEX idx_load_requests_carrier ON public.load_requests(assigned_carrier_id);

-- =========================
-- OFFERS
-- =========================
CREATE TYPE public.offer_status AS ENUM ('pending','accepted','rejected','withdrawn');

CREATE TABLE public.offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.load_requests(id) ON DELETE CASCADE,
  carrier_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  price numeric NOT NULL,
  message text,
  status public.offer_status NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.offers TO authenticated;
GRANT ALL ON public.offers TO service_role;
ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Customers see offers on their requests; carriers see own"
ON public.offers FOR SELECT TO authenticated
USING (
  auth.uid() = carrier_id
  OR EXISTS (
    SELECT 1 FROM public.load_requests lr
    WHERE lr.id = offers.request_id AND lr.customer_id = auth.uid()
  )
);

CREATE POLICY "Carriers can create offers"
ON public.offers FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = carrier_id AND public.has_role(auth.uid(), 'tasiyici')
);

CREATE POLICY "Carrier can update own offer (withdraw)"
ON public.offers FOR UPDATE TO authenticated
USING (auth.uid() = carrier_id)
WITH CHECK (auth.uid() = carrier_id);

CREATE POLICY "Customer can update offers on own request (accept/reject)"
ON public.offers FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.load_requests lr
  WHERE lr.id = offers.request_id AND lr.customer_id = auth.uid()
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.load_requests lr
  WHERE lr.id = offers.request_id AND lr.customer_id = auth.uid()
));

CREATE TRIGGER update_offers_updated_at
BEFORE UPDATE ON public.offers
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_offers_request ON public.offers(request_id);
CREATE INDEX idx_offers_carrier ON public.offers(carrier_id);

-- Otomatik atama: bir teklif kabul edilirse, load_request güncellenir, diğer teklifler reddedilir
CREATE OR REPLACE FUNCTION public.handle_offer_accepted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'accepted' AND (OLD.status IS DISTINCT FROM 'accepted') THEN
    UPDATE public.load_requests
       SET assigned_carrier_id = NEW.carrier_id,
           status = 'assigned'
     WHERE id = NEW.request_id;

    UPDATE public.offers
       SET status = 'rejected'
     WHERE request_id = NEW.request_id
       AND id <> NEW.id
       AND status = 'pending';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_offer_accepted
AFTER UPDATE ON public.offers
FOR EACH ROW EXECUTE FUNCTION public.handle_offer_accepted();

-- =========================
-- LIVE_LOCATIONS
-- =========================
CREATE TABLE public.live_locations (
  carrier_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  latitude numeric NOT NULL,
  longitude numeric NOT NULL,
  speed_kmh numeric,
  heading numeric,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.live_locations TO authenticated;
GRANT ALL ON public.live_locations TO service_role;
ALTER TABLE public.live_locations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Carrier can upsert own location"
ON public.live_locations FOR INSERT TO authenticated
WITH CHECK (auth.uid() = carrier_id);

CREATE POLICY "Carrier can update own location"
ON public.live_locations FOR UPDATE TO authenticated
USING (auth.uid() = carrier_id) WITH CHECK (auth.uid() = carrier_id);

CREATE POLICY "Parties of active job can view location"
ON public.live_locations FOR SELECT TO authenticated
USING (
  auth.uid() = carrier_id
  OR EXISTS (
    SELECT 1 FROM public.load_requests lr
    WHERE lr.assigned_carrier_id = live_locations.carrier_id
      AND lr.customer_id = auth.uid()
      AND lr.status IN ('assigned','in_transit')
  )
);

-- =========================
-- REALTIME
-- =========================
ALTER PUBLICATION supabase_realtime ADD TABLE public.load_requests;
ALTER PUBLICATION supabase_realtime ADD TABLE public.offers;
ALTER PUBLICATION supabase_realtime ADD TABLE public.live_locations;

ALTER TABLE public.load_requests REPLICA IDENTITY FULL;
ALTER TABLE public.offers REPLICA IDENTITY FULL;
ALTER TABLE public.live_locations REPLICA IDENTITY FULL;
