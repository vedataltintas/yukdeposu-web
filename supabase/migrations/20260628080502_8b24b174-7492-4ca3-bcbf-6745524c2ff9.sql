
DROP POLICY IF EXISTS "Profiles are viewable by authenticated users" ON public.profiles;

CREATE POLICY "Users can view own profile"
ON public.profiles FOR SELECT TO authenticated
USING (auth.uid() = id);

CREATE POLICY "Customer can view related carrier profile"
ON public.profiles FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.load_requests lr
    WHERE lr.customer_id = auth.uid()
      AND lr.assigned_carrier_id = profiles.id
  )
  OR EXISTS (
    SELECT 1 FROM public.offers o
    JOIN public.load_requests lr2 ON lr2.id = o.request_id
    WHERE lr2.customer_id = auth.uid()
      AND o.carrier_id = profiles.id
  )
);

CREATE POLICY "Carrier can view related customer profile"
ON public.profiles FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.load_requests lr
    WHERE lr.assigned_carrier_id = auth.uid()
      AND lr.customer_id = profiles.id
  )
  OR EXISTS (
    SELECT 1 FROM public.offers o
    JOIN public.load_requests lr2 ON lr2.id = o.request_id
    WHERE o.carrier_id = auth.uid()
      AND lr2.customer_id = profiles.id
  )
);
