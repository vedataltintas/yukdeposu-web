CREATE POLICY "Admins manage driver licenses" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'driver-licenses' AND public.has_role(auth.uid(),'admin'))
  WITH CHECK (bucket_id = 'driver-licenses' AND public.has_role(auth.uid(),'admin'));

CREATE POLICY "Carriers read own driver licenses" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'driver-licenses'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );