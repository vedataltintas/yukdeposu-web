
-- 1) Tighten RLS policies to authenticated role only
DROP POLICY IF EXISTS "Carriers manage own drivers" ON public.drivers;
CREATE POLICY "Carriers manage own drivers" ON public.drivers
  FOR ALL TO authenticated
  USING (auth.uid() = carrier_id)
  WITH CHECK (auth.uid() = carrier_id);

DROP POLICY IF EXISTS "Carriers manage own vehicles" ON public.vehicles;
CREATE POLICY "Carriers manage own vehicles" ON public.vehicles
  FOR ALL TO authenticated
  USING (auth.uid() = carrier_id)
  WITH CHECK (auth.uid() = carrier_id);

-- 2) Storage: allow carriers to upload/update/delete their own driver license files
CREATE POLICY "Carriers upload own driver licenses" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'driver-licenses'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Carriers update own driver licenses" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'driver-licenses'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'driver-licenses'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Carriers delete own driver licenses" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'driver-licenses'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- 3) Revoke EXECUTE from anon/authenticated/PUBLIC on internal SECURITY DEFINER functions
--    (trigger functions and helpers not meant to be called via the Data API).
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_offer_accepted() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.log_role_change() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_offer_status_change() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.on_request_completed() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reopen_on_carrier_removed() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_load_request_carrier_update() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;

-- has_role is used inside RLS policies; keep it callable by authenticated.
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;

-- nearby_carriers is an RPC for signed-in customers.
REVOKE EXECUTE ON FUNCTION public.nearby_carriers(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nearby_carriers(uuid, numeric) TO authenticated;
