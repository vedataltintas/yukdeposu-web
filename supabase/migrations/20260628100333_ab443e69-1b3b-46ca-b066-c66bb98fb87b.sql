
CREATE OR REPLACE FUNCTION public.carrier_has_offer_on_request(_request_id uuid, _carrier_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.offers o
    WHERE o.request_id = _request_id AND o.carrier_id = _carrier_id
  )
$$;
REVOKE EXECUTE ON FUNCTION public.carrier_has_offer_on_request(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.carrier_has_offer_on_request(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS "Carriers can view open or related load requests" ON public.load_requests;
CREATE POLICY "Carriers can view open or related load requests"
ON public.load_requests FOR SELECT TO authenticated
USING (
  has_role(auth.uid(), 'tasiyici'::app_role) AND (
    status = 'open'::load_status
    OR assigned_carrier_id = auth.uid()
    OR public.carrier_has_offer_on_request(id, auth.uid())
  )
);
