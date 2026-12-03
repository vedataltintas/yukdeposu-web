
CREATE POLICY "Admins read all live locations"
ON public.live_locations
FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));
