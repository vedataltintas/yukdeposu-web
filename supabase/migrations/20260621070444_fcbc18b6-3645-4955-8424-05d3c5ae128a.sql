
CREATE OR REPLACE FUNCTION public.nearby_carriers(_request_id uuid, _radius_km numeric DEFAULT 100)
RETURNS TABLE (
  carrier_id uuid,
  full_name text,
  latitude double precision,
  longitude double precision,
  distance_km numeric,
  updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _lat double precision;
  _lng double precision;
  _customer uuid;
BEGIN
  SELECT lr.customer_id, lr.pickup_lat, lr.pickup_lng
    INTO _customer, _lat, _lng
    FROM public.load_requests lr
   WHERE lr.id = _request_id;

  IF _customer IS NULL THEN RETURN; END IF;
  IF auth.uid() <> _customer THEN RETURN; END IF;
  IF _lat IS NULL OR _lng IS NULL THEN RETURN; END IF;

  RETURN QUERY
  SELECT
    ll.carrier_id,
    COALESCE(p.full_name, 'Taşıyıcı') AS full_name,
    ll.latitude,
    ll.longitude,
    ROUND(
      (6371 * acos(
        LEAST(1.0, GREATEST(-1.0,
          cos(radians(_lat)) * cos(radians(ll.latitude)) *
          cos(radians(ll.longitude) - radians(_lng)) +
          sin(radians(_lat)) * sin(radians(ll.latitude))
        ))
      ))::numeric, 2
    ) AS distance_km,
    ll.updated_at
  FROM public.live_locations ll
  LEFT JOIN public.profiles p ON p.id = ll.carrier_id
  JOIN public.user_roles ur ON ur.user_id = ll.carrier_id AND ur.role = 'tasiyici'
  WHERE (6371 * acos(
          LEAST(1.0, GREATEST(-1.0,
            cos(radians(_lat)) * cos(radians(ll.latitude)) *
            cos(radians(ll.longitude) - radians(_lng)) +
            sin(radians(_lat)) * sin(radians(ll.latitude))
          ))
        )) <= _radius_km
  ORDER BY distance_km ASC
  LIMIT 50;
END;
$$;

GRANT EXECUTE ON FUNCTION public.nearby_carriers(uuid, numeric) TO authenticated;
