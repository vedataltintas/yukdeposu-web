-- Restrict custom_departments INSERT to authenticated admins only
REVOKE INSERT ON public.custom_departments FROM anon;

DROP POLICY IF EXISTS "Anyone can add a department definition" ON public.custom_departments;

CREATE POLICY "Only admins can add a department definition"
  ON public.custom_departments FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));